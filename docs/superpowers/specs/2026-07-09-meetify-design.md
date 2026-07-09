# meetify — Design Spec

**Date:** 2026-07-09
**Status:** Approved (design), pending implementation plan

## 1. Summary

meetify is a native desktop app (macOS + Windows) that records meetings held in
third-party apps (Zoom, Google Meet, Teams). It runs alongside those apps — the
user opens meetify and hits **Record**, similar to Wispr Flow. It captures the
user's microphone and the system audio (the other participants) as **two
separate tracks**, then after the meeting ends transcribes and summarizes them
using a **configurable AI provider**.

**Audio only — no camera, no video capture.**

Priority: a distinctive, polished UI/UX, not a boilerplate look.

## 2. Goals / Non-goals

**Goals**
- One-click record of a meeting happening in any other app.
- Two-track capture: `mic` (you) + `system` (everyone else) kept separate.
- Post-meeting transcript with speakers separated (You vs Participants).
- Post-meeting summary (key points, decisions, action items).
- Configurable providers and models for transcription and summary, independently.
- Language selection: English · Bangla · Bangla + English (mixed) · Auto-detect.
- Per-user API keys stored securely in the OS keychain.
- Polished, intentional desktop UI.

**Non-goals (for now)**
- Meetify is NOT a meeting/calling platform. No WebRTC, no signaling server.
- No camera / webcam / screen-video recording (audio only).
- No live/real-time transcription in v1 (batch after the meeting). Deferred.
- No shared/company API key or backend proxy in v1 (each user brings own key).

## 3. Core decisions (locked)

| Decision | Choice |
|---|---|
| Platforms | macOS (13+) and Windows |
| App role | Background recorder alongside 3rd-party meeting apps |
| Capture | Audio only. Two tracks: mic + system loopback |
| Audio format | WAV, 16 kHz mono per track |
| Processing | Batch, after the user stops recording |
| Transcription providers | OpenAI, Gemini, ElevenLabs (Scribe) |
| Summary providers | OpenAI, Gemini (ElevenLabs cannot summarize) |
| Provider selection | Transcription provider and summary provider chosen independently |
| Language | English / Bangla / Bangla+English (mixed, transcribed as spoken) / Auto |
| API keys | Per-user, stored in OS keychain (Keychain / Credential Manager) |

### Provider capability matrix

| Provider | Transcription | Summarization |
|---|---|---|
| OpenAI | ✅ `whisper-1`, `gpt-4o-transcribe` | ✅ GPT models |
| Gemini | ✅ audio models | ✅ Gemini models |
| ElevenLabs | ✅ Scribe (`scribe_v1`, diarization) | ❌ |

"Bangla + English (mixed)" transcribes each word in its natural script (Bangla
in Bangla script, English in English) — no romanization.

## 4. Architecture

Two processes over Tauri's IPC bridge.

### Rust backend (`src-tauri`) — privileged & heavy work
- **Audio capture**: open mic + system-loopback streams, write two WAV files.
  - Windows: WASAPI loopback for system audio.
  - macOS: ScreenCaptureKit (macOS 13+) for system audio; requires
    screen-recording + microphone permissions.
- **File storage**: recordings, transcripts, summaries in the app data dir.
- **Keychain**: read/write provider API keys via OS keychain.
- **Provider calls**: HTTP calls to OpenAI/Gemini/ElevenLabs run in Rust so keys
  never enter the web layer.
- **Provider abstraction**: `Transcriber` and `Summarizer` traits, one
  implementation file per vendor. Adding a provider = one new file.

### React frontend (`src`) — UI & state
Four screens:
- **Record** — start/stop, elapsed timer, live mic + system level meters, current
  provider/language shown.
- **Library** — list of past meetings (title, date, duration, status).
- **Meeting detail** — audio playback, merged speaker-separated transcript,
  summary, export (copy / markdown).
- **Settings** — transcription provider+model, summary provider+model, default
  language, API keys per provider.

### Data flow (per meeting)
1. Record → `mic.wav` + `system.wav` (16 kHz mono).
2. On stop, transcribe `mic.wav` → segments labeled **You**.
3. Transcribe `system.wav` → segments labeled **Participants** (Scribe may split
   individual speakers).
4. Merge both segment lists by timestamp → one chronological transcript.
5. Summary provider consumes merged transcript → summary in the chosen language.
6. Persist a meeting record (audio paths, transcript, summary, metadata).

### Meeting record (stored)
```
id, title, created_at, duration
audio: { mic_path, system_path }
language
transcript: [ { speaker: "You"|"Participants"|..., start, end, text } ]
summary: { text, generated_with: { transcribe_provider, summary_provider } }
status: recording | processing | done | error
```

## 5. Error handling
- Missing OS permission (mic / screen recording) → clear pre-flight prompt with
  OS settings deep-link before recording can start.
- Missing / invalid API key → block processing with an actionable message; the
  recording is always kept regardless of AI failure.
- Provider/network failure → meeting saved with `status: error`; user can retry
  processing without re-recording.
- No system audio device / capture unsupported → warn, allow mic-only recording.

## 6. UI/UX direction
- Distinctive, intentional visual design (not the default template look).
- Calm, focused Record screen — the primary action is obvious and reassuring
  (clear recording state, real-time level feedback).
- Theme-aware (light/dark). Keyboard-friendly. Fast, native-feeling.
- Detailed aesthetic direction handled via the frontend-design skill during
  implementation.

## 7. Phased build plan
- **Phase 1 — Recording core (highest risk first):** mic + system capture on
  macOS *and* Windows, two WAV files, Record UI, Library, local storage. No AI.
  Also: build the polished UI shell for all four screens with mock data so the
  UX is real and clickable early.
- **Phase 2 — Transcription:** Settings + keychain, provider abstraction,
  transcribe both tracks → merged speaker-separated transcript, Meeting detail,
  language selection.
- **Phase 3 — Summarization:** summary provider + prompt, summary display,
  export.
- **Phase 4 — later:** live transcription, per-speaker diarization polish.

## 8. Key risks
- **macOS system-audio capture** is the one real technical risk
  (ScreenCaptureKit + screen-recording permission). Phase 1 tackles it first,
  deliberately, before anything is built on top of it.
- Everything else is well-trodden.
