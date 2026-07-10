//! System-audio (loopback) capture via ScreenCaptureKit (Milestone B1).
//!
//! The heavy lifting lives in a Swift shim (`swift/SystemAudioCapture.swift`)
//! compiled and linked by `build.rs`. This module is a thin, safe Rust facade
//! over its three C entry points. Everything here is best-effort: a failure to
//! start system capture (Screen Recording permission denied, SCK unavailable,
//! etc.) must never take down the microphone recording, so callers treat any
//! `Err` as "record mic only".

use std::path::Path;

#[cfg(target_os = "macos")]
mod ffi {
    use std::os::raw::c_char;
    extern "C" {
        pub fn meetify_system_audio_start(path: *const c_char) -> i32;
        pub fn meetify_system_audio_stop() -> i32;
        pub fn meetify_system_audio_level() -> f32;
    }
}

/// Maps the Swift shim's negative error codes to a human-readable reason.
#[cfg(target_os = "macos")]
fn describe_code(code: i32) -> String {
    match code {
        -1 => "ScreenCaptureKit unavailable (requires macOS 13+)".to_string(),
        -2 => "no shareable display — Screen Recording permission is likely not granted".to_string(),
        -3 => "ScreenCaptureKit did not respond (timed out)".to_string(),
        -4 => "ScreenCaptureKit failed to start the capture stream".to_string(),
        -5 => "could not open the system.wav output file".to_string(),
        -6 => "a system-audio capture is already running".to_string(),
        other => format!("system-audio capture failed (code {other})"),
    }
}

/// Attempt to start system-audio capture, writing 16-bit PCM WAV to `path`.
/// Returns `Ok(())` on success. On any failure the caller should degrade
/// gracefully to microphone-only recording.
#[cfg(target_os = "macos")]
pub fn start(path: &Path) -> Result<(), String> {
    use std::ffi::CString;

    let c_path = CString::new(path.as_os_str().to_string_lossy().as_bytes())
        .map_err(|_| "system audio path contained an interior NUL byte".to_string())?;

    // SAFETY: `c_path` outlives the call; the Swift side copies the string.
    let code = unsafe { ffi::meetify_system_audio_start(c_path.as_ptr()) };
    if code == 0 {
        Ok(())
    } else {
        Err(describe_code(code))
    }
}

/// Stop system-audio capture and finalize `system.wav`. Best-effort.
#[cfg(target_os = "macos")]
pub fn stop() -> Result<(), String> {
    // SAFETY: no arguments; the Swift side guards against not-running.
    let code = unsafe { ffi::meetify_system_audio_stop() };
    if code == 0 {
        Ok(())
    } else {
        Err(describe_code(code))
    }
}

/// Current system-audio RMS level in 0..1 for the meter. Returns 0 when not
/// capturing.
#[cfg(target_os = "macos")]
pub fn level() -> f32 {
    // SAFETY: no arguments; returns a plain float.
    unsafe { ffi::meetify_system_audio_level() }
}

// ---- Non-macOS stubs: system audio is a macOS-only feature. ----

#[cfg(not(target_os = "macos"))]
pub fn start(_path: &Path) -> Result<(), String> {
    Err("system-audio capture is only supported on macOS".to_string())
}

#[cfg(not(target_os = "macos"))]
pub fn stop() -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn level() -> f32 {
    0.0
}
