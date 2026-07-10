mod audio;
mod gemini;
mod system_audio;
mod transcribe;

use audio::RecorderState;
use gemini::{gemini_summarize, gemini_transcribe};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use transcribe::{summarize_transcript, transcribe_audio};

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
) -> Result<String, String> {
    let out_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data directory: {e}"))?;

    let mic_path = audio::start(app.clone(), &state, &meeting_id, out_dir)?;
    Ok(mic_path.to_string_lossy().into_owned())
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
            transcribe_audio,
            summarize_transcript,
            gemini_transcribe,
            gemini_summarize
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
