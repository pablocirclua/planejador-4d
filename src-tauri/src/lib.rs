use tauri::ipc::{InvokeBody, Request, Response};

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
        .invoke_handler(tauri::generate_handler![ler_arquivo, gravar_arquivo])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o FV Planner 4D");
}
