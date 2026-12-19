//! Conversor de FBX binário (Navisworks, Revit, 3ds Max...) para o cache compacto do FV Planner 4D (.fvc).
//!
//! Por que existe: o FBX de 1,5 GB não cabe na memória da janela (WebView2). Aqui o arquivo é mapeado
//! do disco (o sistema lê só as partes usadas) e cada geometria é lida, triangulada, soldada e
//! quantizada uma de cada vez, fora da janela. O resultado é gravado uma única vez ao lado do modelo
//! (MODELO.fbx.fvc); as próximas aberturas leem o cache, em blocos, sem tocar no FBX.
//!
//! Formato .fvc (versão 1):
//!   cabeçalho: "FVC1" | u32 versão | u64 posição do índice | u64 tamanho do índice (zlib)
//!   blocos: cada um é um trecho zlib com várias geometrias seguidas (ver `escreve_geo`)
//!   índice: JSON (zlib) com a árvore de nós e as propriedades, os materiais, as malhas,
//!           as áreas e a posição de cada bloco.
//!
//! Geometria no bloco: u32 vértices | u32 índices | u32 flags (1 = posições f32, 2 = índice u32)
//!   | f32 centro[3] | f32 passo[3] | posições (u16 x3 quantizadas em torno do centro, ou f32 x3)
//!   | normais i8 x3 | índices (u16 ou u32); cada trecho alinhado a 4 bytes.

use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use memmap2::Mmap;
use rayon::prelude::*;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

pub const FORMATO: u32 = 1;
/// muda quando o conversor passa a gerar um cache diferente (o cache antigo é refeito)
pub const CONVERSOR: u32 = 1;
const ALVO_BLOCO_CANTOS: u64 = 6_000_000; // ~2 mi triângulos por bloco
const MAX_AREAS: usize = 400;

// ---------------------------------------------------------------- leitura do FBX binário

#[derive(Clone, Copy)]
struct No {
    nome: (usize, usize),
    props: usize,
    nprops: usize,
    filhos: usize,
    fim: usize,
}

#[derive(Clone, Debug)]
enum P {
    S(String),
    I(i64),
    F(f64),
    Arr(usize),
    Outro,
}
impl P {
    fn num(&self) -> Option<f64> {
        match self {
            P::I(v) => Some(*v as f64),
            P::F(v) => Some(*v),
            _ => None,
        }
    }
    fn str(&self) -> &str {
        match self {
            P::S(s) => s,
            _ => "",
        }
    }
}

struct Fbx<'a> {
    d: &'a [u8],
    grande: bool,
}

fn u32le(d: &[u8], p: usize) -> u32 {
    u32::from_le_bytes(d[p..p + 4].try_into().unwrap())
}
fn u64le(d: &[u8], p: usize) -> u64 {
    u64::from_le_bytes(d[p..p + 8].try_into().unwrap())
}

impl<'a> Fbx<'a> {
    fn no(&self, p: usize) -> Result<Option<No>, String> {
        let d = self.d;
        let (fim, np, pl, hs) = if self.grande {
            if p + 25 > d.len() {
                return Ok(None);
            }
            (u64le(d, p) as usize, u64le(d, p + 8) as usize, u64le(d, p + 16) as usize, 24)
        } else {
            if p + 13 > d.len() {
                return Ok(None);
            }
            (u32le(d, p) as usize, u32le(d, p + 4) as usize, u32le(d, p + 8) as usize, 12)
        };
        if fim == 0 {
            return Ok(None);
        }
        if fim > d.len() || fim < p {
            return Err("arquivo FBX truncado ou corrompido".into());
        }
        let nl = d[p + hs] as usize;
        let nome = (p + hs + 1, nl);
        let props = p + hs + 1 + nl;
        Ok(Some(No { nome, props, nprops: np, filhos: props + pl, fim }))
    }
    fn nome(&self, n: &No) -> &'a [u8] {
        &self.d[n.nome.0..n.nome.0 + n.nome.1]
    }
    fn filhos(&self, n: &No) -> Result<Vec<No>, String> {
        let mut v = Vec::new();
        let mut p = n.filhos;
        while p < n.fim {
            match self.no(p)? {
                Some(c) => {
                    p = c.fim;
                    v.push(c)
                }
                None => break,
            }
        }
        Ok(v)
    }
    fn filho(&self, n: &No, nome: &[u8]) -> Result<Option<No>, String> {
        Ok(self.filhos(n)?.into_iter().find(|c| self.nome(c) == nome))
    }
    fn props(&self, n: &No) -> Vec<P> {
        let d = self.d;
        let mut v = Vec::with_capacity(n.nprops);
        let mut p = n.props;
        for _ in 0..n.nprops {
            if p >= d.len() {
                break;
            }
            let t = d[p];
            p += 1;
            match t {
                b'S' | b'R' => {
                    let l = u32le(d, p) as usize;
                    p += 4;
                    if t == b'S' {
                        let s = &d[p..p + l];
                        let s = match s.iter().position(|&b| b == 0) {
                            Some(z) => &s[..z],
                            None => s,
                        };
                        v.push(P::S(String::from_utf8_lossy(s).into_owned()));
                    } else {
                        v.push(P::Outro);
                    }
                    p += l;
                }
                b'Y' => {
                    v.push(P::I(i16::from_le_bytes([d[p], d[p + 1]]) as i64));
                    p += 2
                }
                b'C' => {
                    v.push(P::I(d[p] as i64));
                    p += 1
                }
                b'I' => {
                    v.push(P::I(i32::from_le_bytes(d[p..p + 4].try_into().unwrap()) as i64));
                    p += 4
                }
                b'F' => {
                    v.push(P::F(f32::from_le_bytes(d[p..p + 4].try_into().unwrap()) as f64));
                    p += 4
                }
                b'D' => {
                    v.push(P::F(f64::from_le_bytes(d[p..p + 8].try_into().unwrap())));
                    p += 8
                }
                b'L' => {
                    v.push(P::I(i64::from_le_bytes(d[p..p + 8].try_into().unwrap())));
                    p += 8
                }
                _ => {
                    v.push(P::Arr(p - 1));
                    let cl = u32le(d, p + 8) as usize;
                    p += 12 + cl;
                }
            }
        }
        v
    }
    /// tamanho declarado do array, sem descompactar
    fn arr_len(&self, at: usize) -> usize {
        u32le(self.d, at + 1) as usize
    }
    fn arr_bytes(&self, at: usize) -> Result<(u8, usize, Vec<u8>), String> {
        let d = self.d;
        let t = d[at];
        let (n, enc, cl) = (u32le(d, at + 1) as usize, u32le(d, at + 5), u32le(d, at + 9) as usize);
        let raw = &d[at + 13..at + 13 + cl];
        let el = match t {
            b'd' | b'l' => 8,
            b'f' | b'i' => 4,
            _ => 1,
        };
        let bytes = if enc == 1 {
            let mut out = Vec::with_capacity(n * el);
            ZlibDecoder::new(raw).read_to_end(&mut out).map_err(|e| format!("array compactado inválido: {e}"))?;
            out
        } else {
            raw.to_vec()
        };
        if bytes.len() < n * el {
            return Err("array do FBX menor que o declarado".into());
        }
        Ok((t, n, bytes))
    }
    fn arr_f64(&self, at: usize) -> Result<Vec<f64>, String> {
        let (t, n, b) = self.arr_bytes(at)?;
        Ok(match t {
            b'd' => (0..n).map(|i| f64::from_le_bytes(b[i * 8..i * 8 + 8].try_into().unwrap())).collect(),
            b'f' => (0..n).map(|i| f32::from_le_bytes(b[i * 4..i * 4 + 4].try_into().unwrap()) as f64).collect(),
            b'i' => (0..n).map(|i| i32::from_le_bytes(b[i * 4..i * 4 + 4].try_into().unwrap()) as f64).collect(),
            b'l' => (0..n).map(|i| i64::from_le_bytes(b[i * 8..i * 8 + 8].try_into().unwrap()) as f64).collect(),
            _ => (0..n).map(|i| b[i] as f64).collect(),
        })
    }
    fn arr_i32(&self, at: usize) -> Result<Vec<i32>, String> {
        let (t, n, b) = self.arr_bytes(at)?;
        Ok(match t {
            b'i' => (0..n).map(|i| i32::from_le_bytes(b[i * 4..i * 4 + 4].try_into().unwrap())).collect(),
            b'l' => (0..n).map(|i| i64::from_le_bytes(b[i * 8..i * 8 + 8].try_into().unwrap()) as i32).collect(),
            b'd' => (0..n).map(|i| f64::from_le_bytes(b[i * 8..i * 8 + 8].try_into().unwrap()) as i32).collect(),
            b'f' => (0..n).map(|i| f32::from_le_bytes(b[i * 4..i * 4 + 4].try_into().unwrap()) as i32).collect(),
            _ => (0..n).map(|i| b[i] as i32).collect(),
        })
    }
    /// Properties70: nome -> (tipo, flags, valores)
    fn p70(&self, n: &No) -> Result<Vec<(String, String, String, Vec<P>)>, String> {
        let mut out = Vec::new();
        if let Some(p) = self.filho(n, b"Properties70")? {
            for c in self.filhos(&p)? {
                let v = self.props(&c);
                if v.len() < 4 {
                    continue;
                }
                out.push((v[0].str().to_string(), v[1].str().to_string(), v[3].str().to_string(), v[4..].to_vec()));
            }
        }
        Ok(out)
    }
}

// ---------------------------------------------------------------- matrizes (coluna a coluna, como o three.js)

type M4 = [f64; 16];
const ID: M4 = [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.];
fn mul(a: &M4, b: &M4) -> M4 {
    let mut r = [0.0; 16];
    for c in 0..4 {
        for l in 0..4 {
            r[c * 4 + l] = (0..4).map(|k| a[k * 4 + l] * b[c * 4 + k]).sum();
        }
    }
    r
}
fn trans(v: [f64; 3]) -> M4 {
    let mut m = ID;
    m[12] = v[0];
    m[13] = v[1];
    m[14] = v[2];
    m
}
fn escala(v: [f64; 3]) -> M4 {
    let mut m = ID;
    m[0] = v[0];
    m[5] = v[1];
    m[10] = v[2];
    m
}
fn rot_eixo(eixo: usize, graus: f64) -> M4 {
    let (s, c) = graus.to_radians().sin_cos();
    let mut m = ID;
    let (a, b) = match eixo {
        0 => (1, 2),
        1 => (2, 0),
        _ => (0, 1),
    };
    m[a * 4 + a] = c;
    m[a * 4 + b] = s;
    m[b * 4 + a] = -s;
    m[b * 4 + b] = c;
    m
}
/// ordem do FBX (0 = XYZ: gira X, depois Y, depois Z)
fn rot(v: [f64; 3], ordem: i64) -> M4 {
    let seq: [usize; 3] = match ordem {
        1 => [0, 2, 1],
        2 => [1, 2, 0],
        3 => [1, 0, 2],
        4 => [2, 0, 1],
        5 => [2, 1, 0],
        _ => [0, 1, 2],
    };
    let mut m = ID;
    for e in seq {
        if v[e] != 0.0 {
            m = mul(&rot_eixo(e, v[e]), &m);
        }
    }
    m
}
fn inv_trans(v: [f64; 3]) -> M4 {
    trans([-v[0], -v[1], -v[2]])
}
fn eh_id(m: &M4) -> bool {
    m.iter().zip(ID.iter()).all(|(a, b)| (a - b).abs() < 1e-12)
}

// ---------------------------------------------------------------- objetos do FBX

struct Modelo {
    id: i64,
    nome: String,
    usuario: Vec<(String, Value)>,
    local: M4,
    geom: M4,
}
struct Geo {
    no: No,
    cantos: u64,
}

fn vec3(v: &[P]) -> Option<[f64; 3]> {
    if v.len() >= 3 {
        Some([v[0].num()?, v[1].num()?, v[2].num()?])
    } else {
        None
    }
}

fn le_modelo(f: &Fbx, n: &No) -> Result<Modelo, String> {
    let pr = f.props(n);
    let id = match pr.first() {
        Some(P::I(v)) => *v,
        _ => 0,
    };
    let nome = pr.get(1).map(|p| p.str().to_string()).unwrap_or_default();
    let mut t = HashMap::new();
    let mut usuario = Vec::new();
    for (k, _tp, flags, v) in f.p70(n)? {
        if flags.contains('U') {
            let val = match v.last() {
                Some(P::S(s)) => Value::String(s.clone()),
                Some(P::I(i)) => json!(*i),
                Some(P::F(x)) => {
                    if x.is_finite() {
                        json!(*x)
                    } else {
                        Value::Null
                    }
                }
                _ => Value::Null,
            };
            usuario.push((k, val));
        } else {
            t.insert(k, v);
        }
    }
    let g3 = |k: &str| t.get(k).and_then(|v| vec3(v));
    let ordem = t.get("RotationOrder").and_then(|v| v.first()).and_then(|p| p.num()).unwrap_or(0.0) as i64;
    let tl = g3("Lcl Translation").unwrap_or([0.0; 3]);
    let rl = g3("Lcl Rotation").unwrap_or([0.0; 3]);
    let sl = g3("Lcl Scaling").unwrap_or([1.0; 3]);
    let pre = g3("PreRotation").map(|r| rot(r, 0)).unwrap_or(ID);
    let post = g3("PostRotation").map(|r| inverse_rot(&rot(r, 0))).unwrap_or(ID);
    let roff = g3("RotationOffset").unwrap_or([0.0; 3]);
    let rp = g3("RotationPivot").unwrap_or([0.0; 3]);
    let soff = g3("ScalingOffset").unwrap_or([0.0; 3]);
    let sp = g3("ScalingPivot").unwrap_or([0.0; 3]);
    // T * Roff * Rp * Rpre * R * Rpost^-1 * Rp^-1 * Soff * Sp * S * Sp^-1
    let mut local = trans(tl);
    for m in [trans(roff), trans(rp), pre, rot(rl, ordem), post, inv_trans(rp), trans(soff), trans(sp), escala(sl), inv_trans(sp)] {
        local = mul(&local, &m);
    }
    let gt = g3("GeometricTranslation").unwrap_or([0.0; 3]);
    let gr = g3("GeometricRotation").unwrap_or([0.0; 3]);
    let gs = g3("GeometricScaling").unwrap_or([1.0; 3]);
    let geom = mul(&mul(&trans(gt), &rot(gr, ordem)), &escala(gs));
    Ok(Modelo { id, nome, usuario, local, geom })
}
fn inverse_rot(m: &M4) -> M4 {
    // rotação pura: inversa = transposta
    let mut r = ID;
    for c in 0..3 {
        for l in 0..3 {
            r[c * 4 + l] = m[l * 4 + c];
        }
    }
    r
}

fn le_material(f: &Fbx, n: &No) -> Result<Value, String> {
    let pr = f.props(n);
    let nome = pr.get(1).map(|p| p.str().to_string()).unwrap_or_default();
    let mut o = Map::new();
    o.insert("nome".into(), json!(nome));
    if let Some(s) = f.filho(n, b"ShadingModel")? {
        if let Some(P::S(v)) = f.props(&s).first() {
            o.insert("tipo".into(), json!(v));
        }
    }
    for (k, tp, _fl, v) in f.p70(n)? {
        let chave = match k.as_str() {
            "Diffuse" | "DiffuseColor" | "Emissive" | "EmissiveColor" | "Specular" | "SpecularColor" => k.clone(),
            "EmissiveFactor" | "TransparencyFactor" | "Opacity" | "ReflectionFactor" | "Shininess" => k.clone(),
            _ => continue,
        };
        if let Some(c) = vec3(&v) {
            o.insert(chave, json!([c[0], c[1], c[2], tp]));
        } else if let Some(x) = v.first().and_then(|p| p.num()) {
            o.insert(chave, json!(x));
        }
    }
    Ok(Value::Object(o))
}

// ---------------------------------------------------------------- geometria: triangula, solda, quantiza

struct Sub {
    slot: i32,
    pos: Vec<[f64; 3]>,
    nor: Vec<[i8; 3]>,
    idx: Vec<u32>,
}

fn le_camada(f: &Fbx, g: &No, camada: &[u8], dados: &[u8], indices: &[u8]) -> Result<Option<(String, String, usize, Option<usize>)>, String> {
    let Some(l) = f.filho(g, camada)? else { return Ok(None) };
    let mut map = String::new();
    let mut refe = String::new();
    let mut d = None;
    let mut ix = None;
    for c in f.filhos(&l)? {
        let nm = f.nome(&c);
        let pr = f.props(&c);
        if nm == b"MappingInformationType" {
            map = pr.first().map(|p| p.str().to_string()).unwrap_or_default();
        } else if nm == b"ReferenceInformationType" {
            refe = pr.first().map(|p| p.str().to_string()).unwrap_or_default();
        } else if nm == dados {
            if let Some(P::Arr(a)) = pr.first() {
                d = Some(*a)
            }
        } else if nm == indices {
            if let Some(P::Arr(a)) = pr.first() {
                ix = Some(*a)
            }
        }
    }
    Ok(d.map(|d| (map, refe, d, ix)))
}

fn processa_geo(f: &Fbx, g: &No) -> Result<Vec<Sub>, String> {
    let mut vert = None;
    let mut pvi = None;
    for c in f.filhos(g)? {
        let nm = f.nome(&c);
        if nm == b"Vertices" {
            if let Some(P::Arr(a)) = f.props(&c).first() {
                vert = Some(*a)
            }
        } else if nm == b"PolygonVertexIndex" {
            if let Some(P::Arr(a)) = f.props(&c).first() {
                pvi = Some(*a)
            }
        }
    }
    let (Some(vert), Some(pvi)) = (vert, pvi) else { return Ok(vec![]) };
    let v = f.arr_f64(vert)?;
    let pi = f.arr_i32(pvi)?;
    let nv = v.len() / 3;
    // normais
    let nor = le_camada(f, g, b"LayerElementNormal", b"Normals", b"NormalsIndex")?;
    let (nmap, nref, ndat, nix) = match &nor {
        Some((m, r, d, i)) => (m.as_str(), r.as_str(), Some(f.arr_f64(*d)?), match i {
            Some(i) => Some(f.arr_i32(*i)?),
            None => None,
        }),
        None => ("", "", None, None),
    };
    let mat = le_camada(f, g, b"LayerElementMaterial", b"Materials", b"__")?;
    let (mmap, mdat) = match &mat {
        Some((m, _r, d, _)) => (m.as_str(), Some(f.arr_i32(*d)?)),
        None => ("", None),
    };
    let normal_de = |canto: usize, poli: usize, vi: usize| -> Option<[f64; 3]> {
        let nd = ndat.as_ref()?;
        let base = match nmap {
            "ByPolygonVertex" => canto,
            "ByVertice" | "ByVertex" => vi,
            "ByPolygon" => poli,
            "AllSame" => 0,
            _ => canto,
        };
        let k = if nref == "IndexToDirect" || nref == "Index" {
            *nix.as_ref()?.get(base)? as usize
        } else {
            base
        };
        if k * 3 + 2 < nd.len() {
            Some([nd[k * 3], nd[k * 3 + 1], nd[k * 3 + 2]])
        } else {
            None
        }
    };
    let slot_de = |poli: usize| -> i32 {
        match &mdat {
            Some(m) if !m.is_empty() => {
                if mmap == "AllSame" {
                    m[0]
                } else {
                    *m.get(poli).unwrap_or(&m[0])
                }
            }
            _ => 0,
        }
    };
    let mut subs: Vec<Sub> = Vec::new();
    let mut slot_sub: HashMap<i32, usize> = HashMap::new();
    let mut solda: Vec<HashMap<(u32, [i16; 3]), u32>> = Vec::new();
    let mut ini = 0usize;
    let mut poli = 0usize;
    let mut cantos: Vec<(usize, usize)> = Vec::with_capacity(16); // (vértice, canto)
    let pos_de = |vi: usize| [v[vi * 3], v[vi * 3 + 1], v[vi * 3 + 2]];
    for (i, &x) in pi.iter().enumerate() {
        let fimp = x < 0;
        let vi = if fimp { (!x) as usize } else { x as usize };
        cantos.push((vi, i));
        if !fimp {
            continue;
        }
        if cantos.len() >= 3 && cantos.iter().all(|c| c.0 < nv) {
            let slot = slot_de(poli);
            let si = *slot_sub.entry(slot).or_insert_with(|| {
                subs.push(Sub { slot, pos: vec![], nor: vec![], idx: vec![] });
                solda.push(HashMap::new());
                subs.len() - 1
            });
            // normal da face (quando o FBX não traz normais)
            let p0 = pos_de(cantos[0].0);
            let p1 = pos_de(cantos[1].0);
            let p2 = pos_de(cantos[2].0);
            let (a, b) = ([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]);
            let fnor = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
            let mut ids = Vec::with_capacity(cantos.len());
            for &(vi, ci) in &cantos {
                let n = normal_de(ci, poli, vi).unwrap_or(fnor);
                let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt();
                let n = if l > 1e-20 { [n[0] / l, n[1] / l, n[2] / l] } else { [0.0, 0.0, 1.0] };
                let q16 = [(n[0] * 32767.0).round() as i16, (n[1] * 32767.0).round() as i16, (n[2] * 32767.0).round() as i16];
                let s = &mut subs[si];
                let id = *solda[si].entry((vi as u32, q16)).or_insert_with(|| {
                    s.pos.push(pos_de(vi));
                    s.nor.push([(n[0] * 127.0).round() as i8, (n[1] * 127.0).round() as i8, (n[2] * 127.0).round() as i8]);
                    (s.pos.len() - 1) as u32
                });
                ids.push(id);
            }
            let s = &mut subs[si];
            for k in 1..ids.len() - 1 {
                s.idx.extend_from_slice(&[ids[0], ids[k], ids[k + 1]]);
            }
        }
        cantos.clear();
        poli += 1;
        ini = i + 1;
    }
    let _ = ini;
    subs.retain(|s| !s.idx.is_empty());
    Ok(subs)
}

/// grava a geometria no formato do bloco; tol = maior erro aceito na quantização (unidade do arquivo)
fn escreve_geo(s: &Sub, tol: f64, out: &mut Vec<u8>) -> u64 {
    let mut mn = [f64::MAX; 3];
    let mut mx = [f64::MIN; 3];
    for p in &s.pos {
        for k in 0..3 {
            mn[k] = mn[k].min(p[k]);
            mx[k] = mx[k].max(p[k]);
        }
    }
    let c = [(mn[0] + mx[0]) / 2.0, (mn[1] + mx[1]) / 2.0, (mn[2] + mx[2]) / 2.0];
    let ext = (0..3).map(|k| mx[k] - mn[k]).fold(0.0, f64::max);
    let f32pos = ext / 65534.0 > tol;
    let u32idx = s.pos.len() > 65535;
    let passo: [f64; 3] = std::array::from_fn(|k| ((mx[k] - mn[k]) / 65534.0).max(1e-30));
    let flags = (f32pos as u32) | ((u32idx as u32) << 1);
    out.extend_from_slice(&(s.pos.len() as u32).to_le_bytes());
    out.extend_from_slice(&(s.idx.len() as u32).to_le_bytes());
    out.extend_from_slice(&flags.to_le_bytes());
    for k in 0..3 {
        out.extend_from_slice(&(c[k] as f32).to_le_bytes());
    }
    // o centro gravado em f32 pode diferir do real: as posições são relativas ao centro arredondado
    let cf: [f64; 3] = std::array::from_fn(|k| (c[k] as f32) as f64);
    for k in 0..3 {
        out.extend_from_slice(&(passo[k] as f32).to_le_bytes());
    }
    let pf: [f64; 3] = std::array::from_fn(|k| (passo[k] as f32) as f64);
    for p in &s.pos {
        for k in 0..3 {
            let r = p[k] - cf[k];
            if f32pos {
                out.extend_from_slice(&(r as f32).to_le_bytes());
            } else {
                let q = (r / pf[k]).round().clamp(-32767.0, 32767.0) as i16;
                out.extend_from_slice(&q.to_le_bytes());
            }
        }
    }
    while out.len() % 4 != 0 {
        out.push(0)
    }
    for n in &s.nor {
        out.extend_from_slice(&[n[0] as u8, n[1] as u8, n[2] as u8]);
    }
    while out.len() % 4 != 0 {
        out.push(0)
    }
    for &i in &s.idx {
        if u32idx {
            out.extend_from_slice(&i.to_le_bytes());
        } else {
            out.extend_from_slice(&(i as u16).to_le_bytes());
        }
    }
    while out.len() % 4 != 0 {
        out.push(0)
    }
    (s.idx.len() / 3) as u64
}

// ---------------------------------------------------------------- conversão

pub struct Resumo {
    pub destino: PathBuf,
    pub nos: usize,
    pub malhas: usize,
    pub geometrias: usize,
    pub triangulos: u64,
    pub blocos: usize,
    pub areas: usize,
    pub bytes: u64,
}

fn fonte_info(src: &Path) -> Result<Value, String> {
    let md = std::fs::metadata(src).map_err(|e| format!("não foi possível abrir {}: {e}", src.display()))?;
    let mt = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    Ok(json!({ "nome": src.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(), "tamanho": md.len(), "modificado": mt }))
}

/// caminho do cache ao lado do modelo: MODELO.fbx.fvc
pub fn cache_ao_lado(src: &Path) -> PathBuf {
    let mut s = src.as_os_str().to_owned();
    s.push(".fvc");
    PathBuf::from(s)
}

/// lê o índice (JSON) de um cache; None se não for um .fvc válido
pub fn le_indice(cache: &Path) -> Result<Value, String> {
    let mut f = File::open(cache).map_err(|e| format!("não foi possível abrir o cache: {e}"))?;
    let mut h = [0u8; 24];
    f.read_exact(&mut h).map_err(|_| "cache vazio ou truncado".to_string())?;
    if &h[0..4] != b"FVC1" {
        return Err("não é um cache do FV Planner 4D".into());
    }
    let pos = u64le(&h, 8);
    let len = u64le(&h, 16) as usize;
    f.seek(SeekFrom::Start(pos)).map_err(|e| e.to_string())?;
    let mut z = vec![0u8; len];
    f.read_exact(&mut z).map_err(|_| "índice do cache truncado".to_string())?;
    let mut s = Vec::new();
    ZlibDecoder::new(&z[..]).read_to_end(&mut s).map_err(|e| format!("índice do cache inválido: {e}"))?;
    serde_json::from_slice(&s).map_err(|e| format!("índice do cache inválido: {e}"))
}

/// o cache serve para este FBX? (mesmo tamanho e data, mesmo formato e conversor)
pub fn cache_valido(src: &Path, cache: &Path) -> bool {
    let (Ok(fi), Ok(ix)) = (fonte_info(src), le_indice(cache)) else { return false };
    ix["formato"] == json!(FORMATO) && ix["conversor"] == json!(CONVERSOR) && ix["fonte"]["tamanho"] == fi["tamanho"] && ix["fonte"]["modificado"] == fi["modificado"]
}

/// Converte o FBX em cache. progresso(fase, feito, total) é chamado de tempos em tempos.
pub fn converte(src: &Path, destino: &Path, progresso: &(dyn Fn(&str, u64, u64) + Sync)) -> Result<Resumo, String> {
    let arq = File::open(src).map_err(|e| format!("não foi possível abrir {}: {e}", src.display()))?;
    let mm = unsafe { Mmap::map(&arq) }.map_err(|e| format!("não foi possível mapear o arquivo: {e}"))?;
    let d = &mm[..];
    if d.len() < 27 || &d[0..18] != b"Kaydara FBX Binary" {
        return Err("o arquivo não é FBX binário (exporte do Navisworks/Revit como FBX binário)".into());
    }
    let versao = u32le(d, 23);
    let f = Fbx { d, grande: versao >= 7500 };
    progresso("lendo", 0, d.len() as u64);

    // 1) nós de primeiro nível
    let mut objetos = None;
    let mut conexoes = None;
    let mut unit = 1.0f64;
    let mut up = 1i64;
    let mut p = 27usize;
    while p < d.len() {
        let Some(n) = f.no(p)? else { break };
        match f.nome(&n) {
            b"Objects" => objetos = Some(n),
            b"Connections" => conexoes = Some(n),
            b"GlobalSettings" => {
                for (k, _t, _fl, v) in f.p70(&n)? {
                    if k == "UnitScaleFactor" {
                        if let Some(x) = v.first().and_then(|p| p.num()) {
                            unit = x
                        }
                    }
                    if k == "UpAxis" {
                        if let Some(x) = v.first().and_then(|p| p.num()) {
                            up = x as i64
                        }
                    }
                }
            }
            _ => {}
        }
        p = n.fim;
    }
    let objetos = objetos.ok_or("FBX sem a seção Objects")?;

    // 2) objetos
    let mut modelos: Vec<Modelo> = Vec::new();
    let mut idx_mod: HashMap<i64, usize> = HashMap::new();
    let mut geos: HashMap<i64, Geo> = HashMap::new();
    let mut mats: HashMap<i64, Value> = HashMap::new();
    let lista = f.filhos(&objetos)?;
    let total = lista.len() as u64;
    for (i, o) in lista.iter().enumerate() {
        match f.nome(o) {
            b"Model" => {
                let m = le_modelo(&f, o)?;
                idx_mod.insert(m.id, modelos.len());
                modelos.push(m);
            }
            b"Geometry" => {
                let pr = f.props(o);
                if pr.get(2).map(|p| p.str()) != Some("Mesh") {
                    continue; // linhas e curvas não entram (o programa já as esconde)
                }
                let id = match pr.first() {
                    Some(P::I(v)) => *v,
                    _ => continue,
                };
                let mut cantos = 0u64;
                if let Some(c) = f.filho(o, b"PolygonVertexIndex")? {
                    if let Some(P::Arr(a)) = f.props(&c).first() {
                        cantos = f.arr_len(*a) as u64
                    }
                }
                geos.insert(id, Geo { no: *o, cantos });
            }
            b"Material" => {
                if let Some(P::I(id)) = f.props(o).first() {
                    mats.insert(*id, le_material(&f, o)?);
                }
            }
            _ => {}
        }
        if i % 20000 == 0 {
            progresso("lendo", i as u64, total);
        }
    }

    // 3) ligações (filho -> pai), na ordem do arquivo
    let n_mod = modelos.len();
    let mut pai: Vec<Option<usize>> = vec![None; n_mod];
    let mut filhos: Vec<Vec<usize>> = vec![vec![]; n_mod];
    let mut geo_de: Vec<Option<i64>> = vec![None; n_mod];
    let mut mats_de: Vec<Vec<i64>> = vec![vec![]; n_mod];
    if let Some(c) = conexoes {
        for cn in f.filhos(&c)? {
            let pr = f.props(&cn);
            if pr.first().map(|p| p.str()) != Some("OO") || pr.len() < 3 {
                continue;
            }
            let (P::I(a), P::I(b)) = (&pr[1], &pr[2]) else { continue };
            let Some(&mi) = idx_mod.get(b) else { continue };
            if let Some(&ci) = idx_mod.get(a) {
                if pai[ci].is_none() && ci != mi {
                    pai[ci] = Some(mi);
                    filhos[mi].push(ci);
                }
            } else if geos.contains_key(a) {
                if geo_de[mi].is_none() {
                    geo_de[mi] = Some(*a)
                }
            } else if mats.contains_key(a) {
                mats_de[mi].push(*a);
            }
        }
    }
    // laços (arquivo estranho): quebra para não travar
    for i in 0..n_mod {
        let mut n = pai[i];
        let mut k = 0;
        while let Some(x) = n {
            k += 1;
            if x == i || k > 100_000 {
                pai[i] = None;
                break;
            }
            n = pai[x];
        }
    }
    let raizes: Vec<usize> = (0..n_mod).filter(|&i| pai[i].is_none()).collect();
    // como o carregador do three.js: um único nó de grupo na raiz vira o próprio modelo
    let raiz_colapsada = if raizes.len() == 1 && geo_de[raizes[0]].is_none() { Some(raizes[0]) } else { None };

    // 4) ordem (pais antes dos filhos), mundo e profundidade
    let mut ordem = Vec::with_capacity(n_mod);
    let mut pilha: Vec<usize> = raizes.iter().rev().cloned().collect();
    while let Some(i) = pilha.pop() {
        ordem.push(i);
        for &c in filhos[i].iter().rev() {
            pilha.push(c)
        }
    }
    let mut mundo: Vec<M4> = vec![ID; n_mod];
    let mut nivel: Vec<usize> = vec![0; n_mod];
    for &i in &ordem {
        if Some(i) == raiz_colapsada {
            continue;
        }
        match pai[i] {
            Some(pp) if Some(pp) != raiz_colapsada => {
                mundo[i] = mul(&mundo[pp], &modelos[i].local);
                nivel[i] = nivel[pp] + 1;
            }
            _ => {
                mundo[i] = modelos[i].local;
                nivel[i] = 0;
            }
        }
    }

    // 5) áreas: primeiro nível da árvore com mais de um nó (até MAX_AREAS)
    let base: Vec<usize> = match raiz_colapsada {
        Some(r) => filhos[r].clone(),
        None => raizes.clone(),
    };
    // quantas malhas há embaixo de cada nó (nós vazios, como câmeras e luzes, não viram área)
    let mut sob: Vec<u64> = (0..n_mod).map(|i| geo_de[i].is_some() as u64).collect();
    for &i in ordem.iter().rev() {
        if let Some(pp) = pai[i] {
            sob[pp] += sob[i];
        }
    }
    let mut nivel_area: Vec<usize> = base.iter().cloned().filter(|&i| sob[i] > 0).collect();
    let mut prof = 0usize;
    while nivel_area.len() == 1 && prof < 8 {
        let prox: Vec<usize> = filhos[nivel_area[0]].iter().cloned().filter(|&i| sob[i] > 0).collect();
        if prox.is_empty() {
            break;
        }
        nivel_area = prox;
        prof += 1;
    }
    let mut area_de: Vec<usize> = vec![usize::MAX; n_mod];
    let mut areas: Vec<(String, usize)> = Vec::new(); // (nome, nó)
    if nivel_area.len() > 1 && nivel_area.len() <= MAX_AREAS {
        for &a in &nivel_area {
            area_de[a] = areas.len();
            let nm = if modelos[a].nome.is_empty() { format!("Área {}", areas.len() + 1) } else { modelos[a].nome.clone() };
            areas.push((nm, a));
        }
    }
    let n_areas_arvore = areas.len();
    let outros = areas.len();
    areas.push((if n_areas_arvore == 0 { "Modelo inteiro".into() } else { "Outros".into() }, usize::MAX));
    for &i in &ordem {
        if area_de[i] == usize::MAX {
            area_de[i] = match pai[i] {
                Some(pp) if area_de[pp] != usize::MAX => area_de[pp],
                _ => outros,
            };
        }
    }

    // 6) malhas por área, blocos de ~2 mi triângulos
    let mut malhas_area: Vec<Vec<usize>> = vec![vec![]; areas.len()];
    for &i in &ordem {
        if Some(i) == raiz_colapsada {
            continue;
        }
        if geo_de[i].is_some() {
            malhas_area[area_de[i]].push(i);
        }
    }
    struct Bloco {
        area: usize,
        geos: Vec<i64>,
    }
    let mut blocos: Vec<Bloco> = Vec::new();
    let mut geo_bloco: HashMap<i64, usize> = HashMap::new();
    for (a, ms) in malhas_area.iter().enumerate() {
        let mut acc = 0u64;
        let mut atual: Option<usize> = None;
        for &m in ms {
            let g = geo_de[m].unwrap();
            if geo_bloco.contains_key(&g) {
                continue;
            }
            let c = geos[&g].cantos;
            if atual.is_none() || acc + c > ALVO_BLOCO_CANTOS && acc > 0 {
                blocos.push(Bloco { area: a, geos: vec![] });
                atual = Some(blocos.len() - 1);
                acc = 0;
            }
            let b = atual.unwrap();
            blocos[b].geos.push(g);
            geo_bloco.insert(g, b);
            acc += c;
        }
    }

    // 7) grava blocos (geometrias processadas em paralelo, um bloco por vez na memória)
    let tmp = {
        let mut s = destino.as_os_str().to_owned();
        s.push(".tmp");
        PathBuf::from(s)
    };
    let saida = File::create(&tmp).map_err(|e| format!("não foi possível gravar o cache em {}: {e}", tmp.display()))?;
    let mut w = BufWriter::with_capacity(1 << 20, saida);
    let falha = |e: std::io::Error| format!("erro ao gravar o cache: {e}");
    w.write_all(&[0u8; 24]).map_err(falha)?;
    let mut pos: u64 = 24;
    let tol = 0.05 / unit.max(1e-9); // 0,5 mm (o FBX guarda centímetros por unidade)
    let mut sub_de: HashMap<i64, Vec<(i32, usize)>> = HashMap::new(); // geometria do FBX -> [(slot, geometria do cache)]
    let mut n_geo = 0usize;
    let mut tri_total = 0u64;
    let mut info_blocos = Vec::new();
    let total_g: u64 = geos.len() as u64;
    let mut feitas = 0u64;
    let mut tri_bloco_area: Vec<u64> = vec![0; areas.len()];
    for b in &blocos {
        let res: Vec<Result<Vec<Sub>, String>> = b.geos.par_iter().map(|g| processa_geo(&f, &geos[g].no)).collect();
        let mut raw = Vec::new();
        let g0 = n_geo;
        let mut tri_b = 0u64;
        for (g, r) in b.geos.iter().zip(res) {
            let subs = r?;
            let mut v = Vec::new();
            for s in &subs {
                tri_b += escreve_geo(s, tol, &mut raw);
                v.push((s.slot, n_geo));
                n_geo += 1;
            }
            sub_de.insert(*g, v);
        }
        let mut z = ZlibEncoder::new(Vec::with_capacity(raw.len() / 3), Compression::new(5));
        z.write_all(&raw).map_err(falha)?;
        let z = z.finish().map_err(falha)?;
        w.write_all(&z).map_err(falha)?;
        info_blocos.push(json!({ "o": pos, "c": z.len(), "u": raw.len(), "g0": g0, "n": n_geo - g0, "area": b.area, "tri": tri_b }));
        pos += z.len() as u64;
        tri_total += tri_b;
        tri_bloco_area[b.area] += tri_b;
        feitas += b.geos.len() as u64;
        progresso("geometria", feitas, total_g);
    }

    // 8) índice: nós (com as propriedades do usuário), materiais, malhas e áreas
    progresso("gravando", 0, 1);
    let mut chaves: Vec<String> = Vec::new();
    let mut idx_chave: HashMap<String, usize> = HashMap::new();
    let mut num_no: Vec<usize> = vec![usize::MAX; n_mod];
    let mut nos = Vec::with_capacity(n_mod);
    for &i in &ordem {
        if Some(i) == raiz_colapsada {
            continue;
        }
        num_no[i] = nos.len();
        let pp = match pai[i] {
            Some(x) if num_no[x] != usize::MAX => json!(num_no[x]),
            _ => json!(-1),
        };
        let m = &modelos[i];
        let mut kv = Vec::with_capacity(m.usuario.len() * 2);
        for (k, v) in &m.usuario {
            let ki = *idx_chave.entry(k.clone()).or_insert_with(|| {
                chaves.push(k.clone());
                chaves.len() - 1
            });
            kv.push(json!(ki));
            kv.push(v.clone());
        }
        nos.push(json!([pp, m.nome, m.id.to_string(), kv]));
    }
    let mut lista_mat: Vec<Value> = Vec::new();
    let mut idx_mat: HashMap<String, usize> = HashMap::new();
    let mut mat_num = |id: i64| -> i64 {
        let Some(v) = mats.get(&id) else { return -1 };
        let k = v.to_string();
        *idx_mat.entry(k).or_insert_with(|| {
            lista_mat.push(v.clone());
            lista_mat.len() - 1
        }) as i64
    };
    let mut malhas = Vec::new();
    let mut malhas_por_area: Vec<u64> = vec![0; areas.len()];
    for &i in &ordem {
        if Some(i) == raiz_colapsada {
            continue;
        }
        let Some(g) = geo_de[i] else { continue };
        let Some(subs) = sub_de.get(&g) else { continue };
        let mm = mul(&mundo[i], &modelos[i].geom);
        let mat_m: Value = if eh_id(&mm) { Value::Null } else { json!([mm[0], mm[1], mm[2], mm[4], mm[5], mm[6], mm[8], mm[9], mm[10], mm[12], mm[13], mm[14]]) };
        for &(slot, gid) in subs {
            let ms = &mats_de[i];
            let mid = if ms.is_empty() { -1 } else { mat_num(*ms.get(slot.max(0) as usize).unwrap_or(&ms[0])) };
            malhas.push(json!([num_no[i], gid, mid, mat_m]));
            malhas_por_area[area_de[i]] += 1;
        }
    }
    let lista_areas: Vec<Value> = areas
        .iter()
        .enumerate()
        .map(|(a, (nm, no))| json!({ "nome": nm, "no": if *no == usize::MAX { json!(-1) } else { json!(num_no[*no]) }, "malhas": malhas_por_area[a], "tri": tri_bloco_area[a] }))
        .collect();
    let raiz = raiz_colapsada.map(|r| (modelos[r].nome.clone(), modelos[r].local));
    let indice = json!({
        "formato": FORMATO, "conversor": CONVERSOR, "fonte": fonte_info(src)?, "versaoFbx": versao,
        "unidade": unit, "eixoVertical": up,
        "raiz": raiz.as_ref().map(|r| json!({ "nome": r.0, "local": if eh_id(&r.1) { Value::Null } else { json!(r.1.to_vec()) } })),
        "chaves": chaves, "nos": nos, "materiais": lista_mat, "malhas": malhas, "geometrias": n_geo,
        "triangulos": tri_total, "areas": lista_areas, "blocos": info_blocos
    });
    let js = serde_json::to_vec(&indice).map_err(|e| e.to_string())?;
    let mut z = ZlibEncoder::new(Vec::new(), Compression::new(6));
    z.write_all(&js).map_err(falha)?;
    let z = z.finish().map_err(falha)?;
    w.write_all(&z).map_err(falha)?;
    let mut saida = w.into_inner().map_err(|e| format!("erro ao gravar o cache: {e}"))?;
    let mut h = Vec::with_capacity(24);
    h.extend_from_slice(b"FVC1");
    h.extend_from_slice(&FORMATO.to_le_bytes());
    h.extend_from_slice(&pos.to_le_bytes());
    h.extend_from_slice(&(z.len() as u64).to_le_bytes());
    saida.seek(SeekFrom::Start(0)).map_err(falha)?;
    saida.write_all(&h).map_err(falha)?;
    saida.sync_all().ok();
    drop(saida);
    let _ = std::fs::remove_file(destino);
    std::fs::rename(&tmp, destino).map_err(|e| format!("não foi possível gravar o cache: {e}"))?;
    progresso("pronto", 1, 1);
    Ok(Resumo {
        destino: destino.to_path_buf(),
        nos: nos.len(),
        malhas: malhas.len(),
        geometrias: n_geo,
        triangulos: tri_total,
        blocos: blocos.len(),
        areas: lista_areas.len(),
        bytes: pos + z.len() as u64,
    })
}

/// lê um trecho de um arquivo (bloco do cache), sem carregar o resto
pub fn le_trecho(caminho: &Path, inicio: u64, tamanho: usize) -> Result<Vec<u8>, String> {
    let mut f = File::open(caminho).map_err(|e| format!("não foi possível abrir {}: {e}", caminho.display()))?;
    f.seek(SeekFrom::Start(inicio)).map_err(|e| e.to_string())?;
    let mut b = vec![0u8; tamanho];
    f.read_exact(&mut b).map_err(|e| format!("trecho fora do arquivo: {e}"))?;
    Ok(b)
}
