use std::path::{Path, PathBuf};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager};

/// Lê um arquivo do disco (modelo, cronograma ou projeto) e devolve os bytes direto, sem converter para JSON.
#[tauri::command]
fn ler_arquivo(caminho: String) -> Result<Response, String> {
    std::fs::read(&caminho)
        .map(Response::new)
        .map_err(|e| format!("não foi possível ler {caminho}: {e}"))
}

/// Grava bytes num arquivo. O caminho vem no cabeçalho "caminho" (codificado como URL) e os bytes no corpo.
#[tauri::command]
fn gravar_arquivo(request: Request<'_>) -> Result<(), String> {
    let caminho = request
        .headers()
        .get("caminho")
        .and_then(|v| v.to_str().ok())
        .ok_or("falta o caminho do arquivo")?;
    let caminho = urlencoding_decode(caminho);
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("conteúdo inválido".into());
    };
    std::fs::write(&caminho, bytes).map_err(|e| format!("não foi possível gravar {caminho}: {e}"))
}

/// Tamanho do arquivo, sem ler (a janela decide se lê inteiro ou em partes).
#[tauri::command]
fn info_arquivo(caminho: String) -> Result<serde_json::Value, String> {
    let md = std::fs::metadata(&caminho).map_err(|e| format!("não foi possível abrir {caminho}: {e}"))?;
    Ok(serde_json::json!({ "tamanho": md.len() }))
}

/// Lê só um trecho de um arquivo (bloco do cache de modelo pesado).
#[tauri::command]
fn ler_trecho(caminho: String, inicio: u64, tamanho: usize) -> Result<Response, String> {
    fvc::le_trecho(Path::new(&caminho), inicio, tamanho).map(Response::new)
}

/// Onde fica o cache de um FBX: ao lado dele (MODELO.fbx.fvc) ou, se a pasta não aceitar gravação,
/// na pasta de cache do programa (nome pelo caminho do FBX).
fn caches_de(app: &tauri::AppHandle, src: &Path) -> Vec<PathBuf> {
    let mut v = vec![fvc::cache_ao_lado(src)];
    if let Ok(dir) = app.path().app_cache_dir() {
        let mut h: u64 = 0xcbf29ce484222325;
        for b in src.to_string_lossy().to_lowercase().bytes() {
            h = (h ^ b as u64).wrapping_mul(0x100000001b3);
        }
        let nome = src.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        v.push(dir.join("modelos").join(format!("{nome}-{h:016x}.fvc")));
    }
    v
}

/// Já existe cache válido para este FBX?
#[tauri::command]
fn estado_cache(app: tauri::AppHandle, caminho: String) -> serde_json::Value {
    let src = PathBuf::from(&caminho);
    for c in caches_de(&app, &src) {
        if c.exists() && fvc::cache_valido(&src, &c) {
            return serde_json::json!({ "valido": true, "cache": c.to_string_lossy() });
        }
    }
    serde_json::json!({ "valido": false, "cache": null })
}

/// Converte o FBX grande para o cache, fora da memória da janela, avisando o progresso.
#[tauri::command]
async fn converter_fbx(app: tauri::AppHandle, caminho: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let src = PathBuf::from(&caminho);
        let mut erro = String::new();
        for destino in caches_de(&app, &src) {
            if let Some(dir) = destino.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            let ap = app.clone();
            let cam = caminho.clone();
            let r = fvc::converte(&src, &destino, &move |fase, feito, total| {
                let _ = ap.emit("fvc-progresso", serde_json::json!({ "caminho": cam, "fase": fase, "feito": feito, "total": total }));
            });
            match r {
                Ok(r) => return Ok(r.destino.to_string_lossy().into_owned()),
                Err(e) => {
                    // FBX inválido não melhora em outra pasta; erro de gravação tenta a pasta de cache
                    if !e.contains("gravar") {
                        return Err(e);
                    }
                    erro = e;
                }
            }
        }
        Err(erro)
    })
    .await
    .map_err(|e| format!("a conversão parou: {e}"))?
}

fn urlencoding_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![ler_arquivo, gravar_arquivo, info_arquivo, ler_trecho, estado_cache, converter_fbx])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o FV Planner 4D");
}
