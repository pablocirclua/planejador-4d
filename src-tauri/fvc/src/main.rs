// Linha de comando para testar o conversor: fvc MODELO.fbx [destino.fvc]
use std::path::PathBuf;
use std::time::Instant;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 2 {
        eprintln!("uso: fvc MODELO.fbx [destino.fvc]");
        std::process::exit(2);
    }
    let src = PathBuf::from(&a[1]);
    let dst = a.get(2).map(PathBuf::from).unwrap_or_else(|| fvc::cache_ao_lado(&src));
    let t = Instant::now();
    let r = fvc::converte(&src, &dst, &|fase, feito, total| {
        if fase != "geometria" || feito == total || feito % 5000 < 50 {
            eprintln!("{fase} {feito}/{total} ({:.1} s)", t.elapsed().as_secs_f64());
        }
    });
    match r {
        Ok(r) => println!(
            "{}: {} nós, {} malhas, {} geometrias, {} triângulos, {} blocos, {} áreas, {:.1} MB em {:.1} s",
            r.destino.display(), r.nos, r.malhas, r.geometrias, r.triangulos, r.blocos, r.areas, r.bytes as f64 / 1048576.0, t.elapsed().as_secs_f64()
        ),
        Err(e) => {
            eprintln!("erro: {e}");
            std::process::exit(1);
        }
    }
}
