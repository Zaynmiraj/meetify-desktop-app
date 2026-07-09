# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

`meetify` is a Tauri v2 desktop application: a React 19 + TypeScript frontend (built with Vite) bundled with a Rust backend. The current source is the default Tauri scaffold — real application code has not been written yet.

## Commands

The package manager is **yarn** (referenced by `beforeDevCommand`/`beforeBuildCommand` in `src-tauri/tauri.conf.json`); there is no lockfile committed yet.

- `yarn tauri dev` — run the full desktop app (spawns Vite on port 1420, then launches the Rust/Tauri shell around it). This is the primary dev command.
- `yarn dev` — run only the frontend in a browser at http://localhost:1420 (no Tauri APIs available).
- `yarn build` — type-check (`tsc`) then produce the production frontend bundle in `dist/`.
- `yarn tauri build` — build the distributable native app.
- `tsc --noEmit` — type-check without building (the project sets `noEmit`; `tsc` here validates types only).

There is no test runner or linter configured. TypeScript is the only static check, and it is strict (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`).

## Architecture

Two processes communicate over Tauri's IPC bridge:

- **Frontend** (`src/`, `index.html`): React app. `main.tsx` mounts `App` into `#root`. The frontend calls into Rust with `invoke("command_name", { args })` from `@tauri-apps/api/core` (see `greet` in `src/App.tsx`).
- **Backend** (`src-tauri/src/`): Rust. `main.rs` is a thin entry point delegating to `run()` in `lib.rs`. `lib.rs` is where the Tauri `Builder` is configured — plugins are registered and Rust commands are exposed via `invoke_handler(tauri::generate_handler![...])`.

To add a Rust command callable from the frontend: write a `#[tauri::command]` fn in `lib.rs`, add it to the `generate_handler!` list, then `invoke` it by name from React. Commands use `serde` for (de)serializing arguments and return values.

The Vite port (1420) is fixed and must match `devUrl` in `tauri.conf.json`; Vite is configured (`vite.config.ts`) to leave `src-tauri/` unwatched and to not clear the screen so Rust errors stay visible. Window size, app identifier, and bundle settings live in `src-tauri/tauri.conf.json`.
