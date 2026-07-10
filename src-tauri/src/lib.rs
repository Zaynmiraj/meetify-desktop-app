mod audio;
mod gemini;
mod system_audio;
mod transcribe;

use audio::RecorderState;
use gemini::{gemini_generate_title, gemini_summarize, gemini_transcribe};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use transcribe::{openai_generate_title, summarize_transcript, transcribe_audio};

/// What the frontend receives from `stop_recording`: the finished mic WAV's
/// path, the optional system-audio WAV's path (empty string when system
/// capture was unavailable), plus the measured duration.
#[derive(Debug, Serialize, Clone)]
pub struct RecordingResultDto {
    pub mic_path: String,
    pub system_path: String,
    pub duration_sec: u32,
}

#[tauri::command]
async fn start_recording(
    app: AppHandle,
    state: State<'_, RecorderState>,
    meeting_id: String,
    capture_system: bool,
) -> Result<String, String> {
    let out_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data directory: {e}"))?;

    let mic_path = audio::start(app.clone(), &state, &meeting_id, out_dir, capture_system)?;
    Ok(mic_path.to_string_lossy().into_owned())
}

/// Deletes `<app_data_dir>/recordings/<meeting_id>/` and everything in it.
/// Used to discard the temp mic recording made in Transcript mode, which
/// never becomes a saved Meeting. Missing directories are not an error —
/// callers may call this defensively (e.g. on both "Done" and "start a new
/// recording").
#[tauri::command]
async fn delete_recording(meeting_id: String, app: AppHandle) -> Result<(), String> {
    let out_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data directory: {e}"))?;
    let dir = out_dir.join("recordings").join(&meeting_id);

    match std::fs::remove_dir_all(&dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!(
            "failed to delete recording directory {}: {e}",
            dir.display()
        )),
    }
}

#[tauri::command]
async fn stop_recording(
    app: AppHandle,
    state: State<'_, RecorderState>,
) -> Result<RecordingResultDto, String> {
    let (mic_path, system_path, result) = audio::stop(app, &state)?;
    Ok(RecordingResultDto {
        mic_path: mic_path.to_string_lossy().into_owned(),
        system_path: system_path
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
        duration_sec: result.duration_sec,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(RecorderState::default())
        .invoke_handler(tauri::generate_handler![
            start_recording,
            stop_recording,
            delete_recording,
            transcribe_audio,
            summarize_transcript,
            openai_generate_title,
            gemini_transcribe,
            gemini_summarize,
            gemini_generate_title
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
