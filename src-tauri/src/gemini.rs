//! Gemini transcription + summarization (Bangla support alongside OpenAI).
//!
//! Mirrors the shapes in `transcribe.rs` (`SegmentDto`, `transcribe_audio`,
//! `summarize_transcript`) so the frontend's provider dispatch in
//! `src/lib/processing.ts` can treat the two providers uniformly. Audio
//! bytes and the API key never touch the webview: everything runs in the
//! Rust process.
//!
//! ## API details (verified against Google's official docs at
//! https://ai.google.dev/api/files and https://ai.google.dev/api/generate-content,
//! July 2026 — see phase2-gemini-report.md for the full trail):
//!
//! - Meeting-length audio is uploaded via the **Files API**'s resumable
//!   upload protocol (inline base64 in `generateContent` is capped at ~20MB
//!   per request, which is only a few minutes of 16-bit PCM WAV — nowhere
//!   near enough for a meeting recording):
//!   1. `POST {BASE}/upload/v1beta/files?key={key}` with
//!      `X-Goog-Upload-Protocol: resumable`, `X-Goog-Upload-Command: start`,
//!      `X-Goog-Upload-Header-Content-Length`, `X-Goog-Upload-Header-Content-Type`,
//!      and a JSON body of `{"file": {"display_name": "..."}}`. The upload
//!      session URL comes back in the `x-goog-upload-url` response header.
//!   2. `POST {upload_url}` with `X-Goog-Upload-Offset: 0`,
//!      `X-Goog-Upload-Command: upload, finalize`, and the raw file bytes as
//!      the body. Returns `{"file": {"name", "uri", "state", ...}}`.
//!   3. Poll `GET {BASE}/v1beta/{file.name}?key={key}` until
//!      `file.state == "ACTIVE"` (audio files typically transition out of
//!      `PROCESSING` within a few seconds, but we poll with a timeout since
//!      the docs don't guarantee a bound).
//! - `generateContent` is called at
//!   `POST {BASE}/v1beta/models/{model}:generateContent` with the API key in
//!   the `x-goog-api-key` header (the `?key=` query param also works; the
//!   header form is what Google's current docs lead with). The request body
//!   is `{"contents": [{"parts": [{"text": "..."}, {"file_data": {"mime_type": "...", "file_uri": "..."}}]}]}`
//!   for transcription, or just a single `{"text": "..."}` part for
//!   summarization (no audio). The reply text is at
//!   `candidates[0].content.parts[0].text`.

use serde::{Deserialize, Serialize};
use std::time::Duration;

const BASE_URL: &str = "https://generativelanguage.googleapis.com";

/// A single transcript segment as reported back to the frontend. Mirrors
/// `transcribe::SegmentDto` — Gemini returns plain transcript text with no
/// per-segment timestamps, so callers get exactly one segment spanning the
/// whole recording (start/end both `0.0`).
#[derive(Debug, Serialize, Clone)]
pub struct SegmentDto {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

// ---------------------------------------------------------------------
// Files API
// ---------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct UploadedFile {
    name: String,
    uri: String,
    #[serde(default)]
    state: String,
    #[serde(default)]
    error: Option<FileError>,
}

#[derive(Debug, Deserialize)]
struct FileError {
    #[serde(default)]
    message: String,
}

#[derive(Debug, Deserialize)]
struct FileEnvelope {
    file: UploadedFile,
}

/// Starts a resumable upload session and returns the session URL from the
/// `x-goog-upload-url` response header.
async fn start_upload_session(
    client: &reqwest::Client,
    api_key: &str,
    content_length: usize,
    mime_type: &str,
) -> Result<String, String> {
    let resp = client
        .post(format!("{BASE_URL}/upload/v1beta/files?key={api_key}"))
        .header("X-Goog-Upload-Protocol", "resumable")
        .header("X-Goog-Upload-Command", "start")
        .header("X-Goog-Upload-Header-Content-Length", content_length.to_string())
        .header("X-Goog-Upload-Header-Content-Type", mime_type)
        .header("Content-Type", "application/json")
        .body(r#"{"file": {"display_name": "meetify-audio"}}"#)
        .send()
        .await
        .map_err(|e| format!("failed to reach Gemini (starting upload): {e}"))?;

    let status = resp.status();
    let upload_url = resp
        .headers()
        .get("x-goog-upload-url")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Gemini upload session request failed ({status}): {body}"));
    }

    upload_url.ok_or_else(|| {
        "Gemini did not return an upload URL (missing x-goog-upload-url header)".to_string()
    })
}

/// Uploads `bytes` to the session URL obtained from `start_upload_session`,
/// finalizing the upload, and returns the resulting `File` resource.
async fn finalize_upload(
    client: &reqwest::Client,
    upload_url: &str,
    bytes: Vec<u8>,
) -> Result<UploadedFile, String> {
    let len = bytes.len();
    let resp = client
        .post(upload_url)
        .header("Content-Length", len.to_string())
        .header("X-Goog-Upload-Offset", "0")
        .header("X-Goog-Upload-Command", "upload, finalize")
        .body(bytes)
        .send()
        .await
        .map_err(|e| format!("failed to reach Gemini (uploading audio bytes): {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("failed to read Gemini upload response: {e}"))?;

    if !status.is_success() {
        return Err(format!("Gemini audio upload failed ({status}): {body}"));
    }

    let parsed: FileEnvelope = serde_json::from_str(&body)
        .map_err(|e| format!("failed to parse Gemini upload response: {e}"))?;
    Ok(parsed.file)
}

/// Polls `GET /v1beta/{name}` until the file's `state` is `ACTIVE`, erroring
/// out on `FAILED` or after ~60s of polling.
async fn wait_until_active(
    client: &reqwest::Client,
    api_key: &str,
    mut file: UploadedFile,
) -> Result<UploadedFile, String> {
    const MAX_ATTEMPTS: u32 = 30;
    const POLL_INTERVAL: Duration = Duration::from_secs(2);

    for _ in 0..MAX_ATTEMPTS {
        match file.state.as_str() {
            "ACTIVE" => return Ok(file),
            "FAILED" => {
                let msg = file
                    .error
                    .map(|e| e.message)
                    .filter(|m| !m.is_empty())
                    .unwrap_or_else(|| "unknown error".to_string());
                return Err(format!("Gemini failed to process the uploaded audio: {msg}"));
            }
            _ => {
                tokio::time::sleep(POLL_INTERVAL).await;
                let resp = client
                    .get(format!("{BASE_URL}/v1beta/{}?key={api_key}", file.name))
                    .send()
                    .await
                    .map_err(|e| format!("failed to reach Gemini (polling file status): {e}"))?;

                let status = resp.status();
                let body = resp
                    .text()
                    .await
                    .map_err(|e| format!("failed to read Gemini file-status response: {e}"))?;

                if !status.is_success() {
                    return Err(format!("Gemini file-status request failed ({status}): {body}"));
                }

                file = serde_json::from_str(&body)
                    .map_err(|e| format!("failed to parse Gemini file-status response: {e}"))?;
            }
        }
    }

    Err("Timed out waiting for Gemini to finish processing the uploaded audio".to_string())
}

// ---------------------------------------------------------------------
// generateContent
// ---------------------------------------------------------------------

#[derive(Debug, Serialize)]
struct FileData {
    mime_type: String,
    file_uri: String,
}

#[derive(Debug, Serialize)]
#[serde(untagged)]
enum Part {
    Text { text: String },
    File { file_data: FileData },
}

#[derive(Debug, Serialize)]
struct Content {
    parts: Vec<Part>,
}

#[derive(Debug, Serialize)]
struct GenerateContentRequest {
    contents: Vec<Content>,
}

#[derive(Debug, Deserialize)]
struct ResponsePart {
    #[serde(default)]
    text: String,
}

#[derive(Debug, Deserialize)]
struct ResponseContent {
    #[serde(default)]
    parts: Vec<ResponsePart>,
}

#[derive(Debug, Deserialize)]
struct Candidate {
    content: Option<ResponseContent>,
}

#[derive(Debug, Deserialize)]
struct GenerateContentResponse {
    #[serde(default)]
    candidates: Vec<Candidate>,
}

async fn generate_content(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    parts: Vec<Part>,
) -> Result<String, String> {
    let request = GenerateContentRequest {
        contents: vec![Content { parts }],
    };

    let resp = client
        .post(format!("{BASE_URL}/v1beta/models/{model}:generateContent"))
        .header("x-goog-api-key", api_key)
        .json(&request)
        .send()
        .await
        .map_err(|e| format!("failed to reach Gemini: {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("failed to read Gemini response: {e}"))?;

    if !status.is_success() {
        return Err(format!("Gemini request failed ({status}): {body}"));
    }

    let parsed: GenerateContentResponse = serde_json::from_str(&body)
        .map_err(|e| format!("failed to parse Gemini response: {e}"))?;

    let text = parsed
        .candidates
        .into_iter()
        .next()
        .and_then(|c| c.content)
        .map(|c| c.parts.into_iter().map(|p| p.text).collect::<String>())
        .unwrap_or_default();

    if text.trim().is_empty() {
        return Err("Gemini returned an empty response (it may have blocked the content)".to_string());
    }

    Ok(text)
}

// ---------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------

/// Transcribes the WAV file at `audio_path` via Gemini's Files API +
/// `generateContent`. Returns a single segment spanning the whole recording
/// (Gemini's plain-text transcript has no per-segment timestamps).
#[tauri::command]
pub async fn gemini_transcribe(
    audio_path: String,
    model: String,
    language_instruction: String,
    api_key: String,
) -> Result<Vec<SegmentDto>, String> {
    let bytes = std::fs::read(&audio_path)
        .map_err(|e| format!("failed to read audio file at {audio_path}: {e}"))?;
    let content_length = bytes.len();

    let client = reqwest::Client::new();

    let upload_url = start_upload_session(&client, &api_key, content_length, "audio/wav").await?;
    let uploaded = finalize_upload(&client, &upload_url, bytes).await?;
    let active = wait_until_active(&client, &api_key, uploaded).await?;

    let instruction = format!(
        "Transcribe this audio verbatim. {language_instruction} Output ONLY the transcript text with no commentary, labels, or timestamps."
    );

    let parts = vec![
        Part::Text { text: instruction },
        Part::File {
            file_data: FileData {
                mime_type: "audio/wav".to_string(),
                file_uri: active.uri,
            },
        },
    ];

    let text = generate_content(&client, &api_key, &model, parts).await?;

    Ok(vec![SegmentDto {
        start: 0.0,
        end: 0.0,
        text,
    }])
}

/// Summarizes `transcript` via Gemini's `generateContent`. Returns a short
/// fixed message without calling out to Gemini at all if the transcript is
/// empty (nothing useful to summarize, and nothing worth spending a request
/// on).
#[tauri::command]
pub async fn gemini_summarize(
    transcript: String,
    model: String,
    language: String,
    api_key: String,
) -> Result<String, String> {
    if transcript.trim().is_empty() {
        return Ok("No speech was transcribed.".to_string());
    }

    let prompt = format!(
        "You write concise, well-structured meeting summaries. Write the summary in {language}. \
Include a one-line overview, then Key points, Decisions, and Action items as short bullet lists. \
If the transcript is empty or trivial, say so briefly.\n\nTranscript:\n{transcript}"
    );

    let client = reqwest::Client::new();
    generate_content(&client, &api_key, &model, vec![Part::Text { text: prompt }]).await
}

/// Generates a short (~8 word) title for `transcript` via Gemini's
/// `generateContent`, mirroring `transcribe::openai_generate_title`. Used
/// to replace the placeholder "Meeting – <timestamp>" title once a
/// Meeting's transcript is available (see `generateMeetingTitle` in
/// `src/lib/processing.ts`). Deliberately kept separate from
/// `gemini_summarize` so that pipeline's proven behavior stays untouched.
#[tauri::command]
pub async fn gemini_generate_title(
    transcript: String,
    model: String,
    language: String,
    api_key: String,
) -> Result<String, String> {
    if transcript.trim().is_empty() {
        return Err("transcript is empty".to_string());
    }

    let prompt = format!(
        "Give a concise title (max 8 words, no quotes, no trailing punctuation) in {language} for a meeting with this transcript. Output ONLY the title.\n\nTranscript:\n{transcript}"
    );

    let client = reqwest::Client::new();
    let raw = generate_content(&client, &api_key, &model, vec![Part::Text { text: prompt }]).await?;
    Ok(clean_title(&raw))
}

/// Trims whitespace, strips a layer of surrounding quotes (straight or
/// curly) models sometimes wrap titles in, and drops a trailing period.
fn clean_title(raw: &str) -> String {
    raw.trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '“' | '”' | '‘' | '’'))
        .trim()
        .trim_end_matches('.')
        .trim()
        .to_string()
}
