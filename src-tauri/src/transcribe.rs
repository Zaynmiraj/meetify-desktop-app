//! OpenAI transcription + summarization (Milestone B of Phase 2).
//!
//! Only OpenAI is wired up so far — the frontend enforces that before ever
//! invoking these commands (see `src/lib/processing.ts`) — but the DTOs and
//! command shapes here are intentionally provider-agnostic so Gemini and
//! ElevenLabs can be slotted in later without reshaping the frontend.
//!
//! Audio bytes and the API key never touch the webview: both commands run
//! entirely in the Rust process, which also sidesteps CORS.

use serde::{Deserialize, Serialize};

const TRANSCRIPTIONS_URL: &str = "https://api.openai.com/v1/audio/transcriptions";
const CHAT_COMPLETIONS_URL: &str = "https://api.openai.com/v1/chat/completions";

/// A single transcript segment as reported back to the frontend.
#[derive(Debug, Serialize, Clone)]
pub struct SegmentDto {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

/// Shape of the `verbose_json` response (only supported by `whisper-1`):
/// https://platform.openai.com/docs/api-reference/audio/createTranscription
#[derive(Debug, Deserialize)]
struct VerboseJsonSegment {
    start: f64,
    end: f64,
    text: String,
}

#[derive(Debug, Deserialize)]
struct VerboseJsonResponse {
    #[serde(default)]
    segments: Vec<VerboseJsonSegment>,
}

/// Shape of the plain `json` response — the only format `gpt-4o-transcribe`
/// and `gpt-4o-mini-transcribe` support; it has no segment timestamps.
#[derive(Debug, Deserialize)]
struct JsonResponse {
    text: String,
}

/// Transcribes the WAV file at `audio_path` via the OpenAI
/// `/v1/audio/transcriptions` endpoint.
///
/// `whisper-1` is the only model that supports `response_format=verbose_json`
/// (which returns per-segment timestamps); `gpt-4o-transcribe` and
/// `gpt-4o-mini-transcribe` only support `response_format=json` (a single
/// block of text, no timestamps), so for those we synthesize one segment
/// spanning the whole recording.
#[tauri::command]
pub async fn transcribe_audio(
    audio_path: String,
    model: String,
    language: Option<String>,
    prompt: Option<String>,
    api_key: String,
) -> Result<Vec<SegmentDto>, String> {
    let bytes = std::fs::read(&audio_path)
        .map_err(|e| format!("failed to read audio file at {audio_path}: {e}"))?;

    let verbose = model == "whisper-1";
    let response_format = if verbose { "verbose_json" } else { "json" };

    let file_part = reqwest::multipart::Part::bytes(bytes)
        .file_name("mic.wav")
        .mime_str("audio/wav")
        .map_err(|e| format!("failed to attach audio file: {e}"))?;

    let mut form = reqwest::multipart::Form::new()
        .part("file", file_part)
        .text("model", model.clone())
        .text("response_format", response_format);

    if let Some(lang) = language {
        form = form.text("language", lang);
    }

    // A free-text `prompt` biases the model's output (e.g. toward Bangla
    // script) without the strict validation the `language` param applies —
    // OpenAI's hosted API rejects unsupported language codes like "bn", but
    // accepts any prompt. Used to steer Bangla transcription away from being
    // mis-detected as a similar Indic script.
    if let Some(p) = prompt {
        form = form.text("prompt", p);
    }

    let client = reqwest::Client::new();
    let resp = client
        .post(TRANSCRIPTIONS_URL)
        .bearer_auth(&api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("failed to reach OpenAI: {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("failed to read OpenAI response: {e}"))?;

    if !status.is_success() {
        return Err(format!("OpenAI transcription request failed ({status}): {body}"));
    }

    if verbose {
        let parsed: VerboseJsonResponse = serde_json::from_str(&body)
            .map_err(|e| format!("failed to parse OpenAI transcription response: {e}"))?;
        Ok(parsed
            .segments
            .into_iter()
            .map(|s| SegmentDto {
                start: s.start,
                end: s.end,
                text: s.text,
            })
            .collect())
    } else {
        let parsed: JsonResponse = serde_json::from_str(&body)
            .map_err(|e| format!("failed to parse OpenAI transcription response: {e}"))?;
        Ok(vec![SegmentDto {
            start: 0.0,
            end: 0.0,
            text: parsed.text,
        }])
    }
}

#[derive(Debug, Serialize)]
struct ChatMessage {
    role: &'static str,
    content: String,
}

#[derive(Debug, Serialize)]
struct ChatRequest {
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
}

#[derive(Debug, Deserialize)]
struct ChatResponseMessage {
    content: String,
}

#[derive(Debug, Deserialize)]
struct ChatChoice {
    message: ChatResponseMessage,
}

#[derive(Debug, Deserialize)]
struct ChatResponse {
    choices: Vec<ChatChoice>,
}

/// Summarizes `transcript` via the OpenAI `/v1/chat/completions` endpoint.
/// Returns a short fixed message without calling out to OpenAI at all if the
/// transcript is empty (nothing useful to summarize, and nothing worth
/// spending a request on).
#[tauri::command]
pub async fn summarize_transcript(
    transcript: String,
    model: String,
    language: String,
    api_key: String,
) -> Result<String, String> {
    if transcript.trim().is_empty() {
        return Ok("No speech was transcribed.".to_string());
    }

    let system_prompt = format!(
        "You write concise, well-structured meeting summaries. Write the summary in {language}. \
Include a one-line overview, then Key points, Decisions, and Action items as short bullet lists. \
If the transcript is empty or trivial, say so briefly."
    );

    let request = ChatRequest {
        model,
        messages: vec![
            ChatMessage {
                role: "system",
                content: system_prompt,
            },
            ChatMessage {
                role: "user",
                content: transcript,
            },
        ],
        temperature: 0.3,
    };

    let client = reqwest::Client::new();
    let resp = client
        .post(CHAT_COMPLETIONS_URL)
        .bearer_auth(&api_key)
        .json(&request)
        .send()
        .await
        .map_err(|e| format!("failed to reach OpenAI: {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("failed to read OpenAI response: {e}"))?;

    if !status.is_success() {
        return Err(format!("OpenAI summarization request failed ({status}): {body}"));
    }

    let parsed: ChatResponse = serde_json::from_str(&body)
        .map_err(|e| format!("failed to parse OpenAI summarization response: {e}"))?;

    parsed
        .choices
        .into_iter()
        .next()
        .map(|c| c.message.content)
        .ok_or_else(|| "OpenAI returned no summary choices".to_string())
}

/// Generates a short (~8 word) title for `transcript` via the OpenAI
/// `/v1/chat/completions` endpoint. Used to replace the placeholder
/// "Meeting – <timestamp>" title once a Meeting's transcript is available
/// (see `generateMeetingTitle` in `src/lib/processing.ts`). Deliberately
/// kept separate from `summarize_transcript` so that pipeline's proven
/// behavior stays untouched.
#[tauri::command]
pub async fn openai_generate_title(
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

    let request = ChatRequest {
        model,
        messages: vec![ChatMessage {
            role: "user",
            content: prompt,
        }],
        temperature: 0.3,
    };

    let client = reqwest::Client::new();
    let resp = client
        .post(CHAT_COMPLETIONS_URL)
        .bearer_auth(&api_key)
        .json(&request)
        .send()
        .await
        .map_err(|e| format!("failed to reach OpenAI: {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("failed to read OpenAI response: {e}"))?;

    if !status.is_success() {
        return Err(format!("OpenAI title request failed ({status}): {body}"));
    }

    let parsed: ChatResponse = serde_json::from_str(&body)
        .map_err(|e| format!("failed to parse OpenAI title response: {e}"))?;

    let raw = parsed
        .choices
        .into_iter()
        .next()
        .map(|c| c.message.content)
        .ok_or_else(|| "OpenAI returned no title choices".to_string())?;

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
