// No extra console window next to the app on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod save;

fn main() {
    #[cfg(target_os = "linux")]
    linux_webview_workarounds();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save::save_file])
        .run(tauri::generate_context!())
        .expect("error while running GLYPHFORGE");
}

/// WebKitGTK's DMA-BUF renderer shows a blank (white or black) window with the NVIDIA proprietary
/// driver. Falling back to its older compositing path fixes that; WebGL2 stays GPU-accelerated.
/// A value set by the user always wins.
#[cfg(target_os = "linux")]
fn linux_webview_workarounds() {
    let nvidia = std::path::Path::new("/proc/driver/nvidia/version").exists();
    if nvidia && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // Safe here: called first thing in main, before any other thread exists.
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}
