# meetify

A native **macOS** desktop app that records your meetings and dictation and turns them into **transcripts and summaries** using the AI provider of your choice. It runs alongside Zoom, Google Meet, Teams, or anything else — you just open meetify and hit record.

Built with **Tauri v2** (Rust backend) + **React 19 / TypeScript** (Vite).

---

## Features

- **Two recording modes**, chosen with one switch:
  - **🎙️ Transcript** — records only your microphone (like dictation). On stop it transcribes and **auto-copies the text to your clipboard**. Nothing is saved — quick and disposable.
  - **👥 Meeting** — records your microphone **and** the system audio (the other participants, via ScreenCaptureKit). It transcribes, summarizes, and **saves** the meeting, giving it an **AI-generated name based on what was discussed**.
- **Configurable AI providers** — pick your transcription and summary providers independently in Settings:
  - **OpenAI** (`gpt-4o-transcribe`, `whisper-1` / `gpt-4o`)
  - **Google Gemini** (`gemini-2.5-flash`, `gemini-2.5-pro`) — recommended for **Bangla**
  - _(ElevenLabs is planned.)_
- **Language support** — English, **Bangla (বাংলা)**, mixed **Bangla + English**, or Auto-detect. Bangla is transcribed in Bangla script.
- **Bring your own API key** — stored locally on your machine (never bundled, never sent anywhere but your chosen provider).
- **Meeting library** — browse past meetings with status, duration, and language.
- **Playback** of the recorded audio (mic / system tracks).
- **Transcript + summary view** with speaker separation, and **export** to Markdown or plain text.
- **Light / dark theme**, responsive layout, keyboard-friendly.

---

## Requirements

- **macOS 13 (Ventura) or newer** — ScreenCaptureKit (system-audio capture) requires it.
- An **OpenAI** or **Google Gemini** API key (Gemini has a free tier at [Google AI Studio](https://aistudio.google.com/apikey)).

To **build from source** you also need:

- [Node.js](https://nodejs.org) **≥ 22** and [Yarn](https://yarnpkg.com) (classic)
- [Rust](https://rustup.rs) (stable)
- **Xcode Command Line Tools** (provides `swiftc` / `clang` — the system-audio capture is a Swift shim compiled at build time): `xcode-select --install`

---

## Install & run (development)

```bash
yarn install          # install frontend dependencies
yarn tauri dev        # build the Rust backend and launch the desktop app
```

The first `yarn tauri dev` compiles the Rust backend and can take a few minutes.

> `yarn dev` runs only the web frontend in a browser at http://localhost:1420 — useful for UI work, but **recording/transcription only work inside the desktop app** (they need the Tauri backend).

### Permissions

On first use macOS will ask for:

- **Microphone** — required for any recording.
- **Screen Recording** — required only for **Meeting mode** (system audio). After granting it, quit and reopen the app so macOS applies it.

If system audio can't be captured (permission denied, etc.), recording still works — it just captures your microphone only.

---

## Usage

1. **Settings** → choose your transcription and summary provider + model, set the default language, and paste your API key.
2. **Record** → pick **Transcript** or **Meeting**, press the button, speak, press stop.
   - Transcript mode shows the text and copies it to your clipboard.
   - Meeting mode saves to the **Library**; the transcript, summary, and an AI-written title appear once processing finishes.
3. **Library / meeting detail** → play back the audio, read the transcript and summary, export, or delete.

Recordings are stored under `~/Library/Application Support/com.macbook.meetify/recordings/`.

---

## Building for distribution

```bash
yarn tauri build --bundles dmg                              # build for your Mac's architecture
yarn tauri build --target aarch64-apple-darwin --bundles dmg  # Apple Silicon (arm64)
yarn tauri build --target x86_64-apple-darwin  --bundles dmg  # Intel (x86_64)
```

The `.dmg` is written to `src-tauri/target/<target>/release/bundle/dmg/`.

> **Unsigned builds:** without an Apple Developer ID, macOS Gatekeeper blocks the app on other machines. After dragging it to Applications, the recipient runs once:
> ```bash
> xattr -cr /Applications/meetify.app
> ```
> then opens it normally. (An x86_64 build also runs on Apple Silicon via Rosetta.)

---

## Scripts

| Command | What it does |
|---|---|
| `yarn tauri dev` | Run the full desktop app |
| `yarn dev` | Run the frontend only in a browser (no recording) |
| `yarn build` | Type-check (`tsc`) + build the frontend |
| `yarn test` | Run the unit test suite (Vitest) |
| `yarn tauri build` | Build the native app + installer |

---

## How it works

- **Rust backend** (`src-tauri/`) does the privileged work: microphone capture (`cpal`), system-audio capture (ScreenCaptureKit via a Swift shim in `src-tauri/swift/`), writing WAV files, and calling the AI provider HTTP APIs (so your key and audio never pass through the web layer). Key modules: `audio.rs` (mic), `system_audio.rs` + `swift/` (system audio), `transcribe.rs` (OpenAI), `gemini.rs` (Gemini).
- **React frontend** (`src/`) is the UI — the Record, Library, Meeting detail, and Settings screens — and orchestrates the transcription/summarization/titling pipeline (`src/lib/processing.ts`). State lives in a small Zustand store; meetings persist to `localStorage` for now.

---

## Status

Working today: recording (mic), Transcript & Meeting modes, transcription + summarization (OpenAI & Gemini), AI meeting naming, playback, export, and delete.

In progress: verifying system-audio capture on real hardware and transcribing the **other side** of a call (merging it into the transcript as "Participants"). Planned: ElevenLabs provider, moving API keys to the OS keychain, and Windows support.

---

## Privacy

Your API key is stored locally (in the app's `localStorage`) and is used only to call the provider you selected. Audio and transcripts are sent to that provider for processing; nothing is sent anywhere else. Transcript-mode recordings are deleted after transcription.
