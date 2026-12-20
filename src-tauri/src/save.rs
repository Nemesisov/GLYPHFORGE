//! Native "Save as…" for exports (used by `src/platform/desktop.ts`).
//!
//! The webview gets no general file-system access: it hands over the bytes, the user picks the
//! location in the operating system's own dialog, and only that one file is written.

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

/// Reads a percent-encoded header (header values must be ASCII; file names may not be).
fn header(request: &Request<'_>, name: &str) -> Option<String> {
    let raw = request.headers().get(name)?.to_str().ok()?;
    Some(percent_decode_str(raw).decode_utf8_lossy().into_owned())
}

/// Body: the raw file bytes. Headers (percent-encoded): `x-file-name` (suggested name),
/// `x-filter-name` + `x-filter-ext` (comma-separated extensions without dots).
/// Returns the saved path, or `None` when the user cancelled the dialog.
///
/// `async` so it runs on the async runtime, not the main thread: the blocking dialog call would
/// otherwise wait for the main thread it is blocking.
#[tauri::command]
pub async fn save_file(
    app: tauri::AppHandle,
    request: Request<'_>,
) -> Result<Option<String>, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("save_file expects the file content as a binary body".into());
    };
    let name = header(&request, "x-file-name").unwrap_or_else(|| "glyphforge-export".into());

    let mut dialog = app.dialog().file().set_file_name(name);
    if let (Some(filter), Some(exts)) = (
        header(&request, "x-filter-name"),
        header(&request, "x-filter-ext"),
    ) {
        let exts: Vec<&str> = exts
            .split(',')
            .map(str::trim)
            .filter(|e| !e.is_empty())
            .collect();
        if !exts.is_empty() {
            dialog = dialog.add_filter(filter, &exts);
        }
    }

    let Some(picked) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(Some(path.display().to_string()))
}
