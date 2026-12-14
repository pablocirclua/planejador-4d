// Esconde a janela de console extra no Windows (versão final)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    planejador_4d_lib::run()
}
