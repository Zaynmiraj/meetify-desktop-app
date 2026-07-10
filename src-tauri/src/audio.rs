//! Real microphone capture (Milestone A of Phase 2).
//!
//! `cpal::Stream` is neither `Send` nor `Sync`, so it can never be stored in
//! Tauri-managed state directly. Instead, everything that touches the
//! stream — device/config lookup, the `hound::WavWriter`, and the stream
//! itself — lives entirely on one dedicated thread for the lifetime of the
//! recording. The only things that cross thread boundaries are:
//!   - an `Arc<AtomicBool>` stop flag (set by `stop()`, polled by the thread)
//!   - a `JoinHandle` we join from `stop()` to retrieve the final result
//!   - a one-shot `mpsc` channel used once, at startup, so `start()` can
//!     report device/permission errors synchronously instead of only at
//!     `stop()` time.
//! `RecorderState` therefore only ever holds `Send`-safe types, never the
//! `Stream` itself.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::SampleFormat;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// How often the capture thread reads the shared level and emits it to the
/// frontend. Emitting from this loop (not the audio callback) avoids
/// flooding the event bus at audio sample-buffer rates.
const LEVEL_EMIT_INTERVAL: Duration = Duration::from_millis(100);

/// How long `start()` waits for the capture thread to finish device/stream
/// setup before giving up and reporting a timeout error.
const INIT_TIMEOUT: Duration = Duration::from_secs(5);

const MIC_LEVEL_EVENT: &str = "recording://mic-level";
const SYSTEM_LEVEL_EVENT: &str = "recording://system-level";

#[derive(Debug, Serialize, Clone)]
pub struct RecordingResult {
    pub duration_sec: u32,
}

/// State for an in-flight recording. Everything here is `Send`; the actual
/// `cpal::Stream` lives only inside the spawned thread's stack, never here.
struct Session {
    stop_flag: Arc<AtomicBool>,
    handle: JoinHandle<Result<RecordingResult, String>>,
    mic_path: PathBuf,
    /// Path system audio is being written to; only meaningful when
    /// `system_active` is true.
    system_path: PathBuf,
    /// Whether ScreenCaptureKit system-audio capture actually started. When
    /// false the meeting records mic-only (graceful degradation).
    system_active: bool,
}

#[derive(Default)]
pub struct RecorderState(Mutex<Option<Session>>);

type SharedWriter = Arc<Mutex<Option<hound::WavWriter<std::io::BufWriter<std::fs::File>>>>>;
type SharedLevel = Arc<Mutex<f32>>;

/// Start a new microphone recording for `meeting_id`, writing to
/// `<out_dir>/recordings/<meeting_id>/mic.wav`. Blocks briefly (up to
/// `INIT_TIMEOUT`) while the capture thread opens the input device and
/// starts the stream, so device/permission errors surface here rather than
/// only at `stop()`.
pub fn start(
    app: AppHandle,
    state: &RecorderState,
    meeting_id: &str,
    out_dir: PathBuf,
    capture_system: bool,
) -> Result<PathBuf, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "recorder state lock poisoned".to_string())?;

    if guard.is_some() {
        return Err("a recording is already in progress".to_string());
    }

    let dir = out_dir.join("recordings").join(meeting_id);
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to create recording directory: {e}"))?;
    let mic_path = dir.join("mic.wav");
    let system_path = dir.join("system.wav");

    // Best-effort system-audio capture, only attempted when the caller asked
    // for it (Meeting mode). Transcript mode never starts it — no system
    // audio, no Screen Recording permission prompt. If it can't start
    // (Screen Recording permission denied, SCK unavailable, ...) we log a
    // warning and record mic-only — never fail the whole recording because
    // of system audio.
    let system_active = if capture_system {
        match crate::system_audio::start(&system_path) {
            Ok(()) => true,
            Err(e) => {
                eprintln!("meetify: system-audio capture unavailable, recording mic only: {e}");
                false
            }
        }
    } else {
        false
    };

    let stop_flag = Arc::new(AtomicBool::new(false));
    let (init_tx, init_rx) = mpsc::channel::<Result<(), String>>();

    let thread_app = app.clone();
    let thread_stop_flag = stop_flag.clone();
    let thread_mic_path = mic_path.clone();

    let handle = thread::spawn(move || -> Result<RecordingResult, String> {
        run_capture(thread_app, thread_stop_flag, thread_mic_path, system_active, init_tx)
    });

    match init_rx.recv_timeout(INIT_TIMEOUT) {
        Ok(Ok(())) => {}
        Ok(Err(e)) => {
            let _ = handle.join();
            if system_active {
                let _ = crate::system_audio::stop();
            }
            return Err(e);
        }
        Err(_) => {
            // The thread never reported back — ask it to stop and reclaim it
            // so we don't leak a hung thread, then report a clear error.
            stop_flag.store(true, Ordering::SeqCst);
            let _ = handle.join();
            if system_active {
                let _ = crate::system_audio::stop();
            }
            return Err("timed out waiting for the audio input device".to_string());
        }
    }

    *guard = Some(Session {
        stop_flag,
        handle,
        mic_path: mic_path.clone(),
        system_path,
        system_active,
    });

    Ok(mic_path)
}

/// Stop the in-flight recording started by `start()`, finalize both the mic
/// and (if active) system WAV files, and return the mic path, the optional
/// system path, and the measured duration.
pub fn stop(
    app: AppHandle,
    state: &RecorderState,
) -> Result<(PathBuf, Option<PathBuf>, RecordingResult), String> {
    let session = {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "recorder state lock poisoned".to_string())?;
        guard.take()
    };

    let session = session.ok_or_else(|| "no recording in progress".to_string())?;

    // Finalize system audio first so its file is closed independently of
    // whether the mic thread joins cleanly.
    let system_path = if session.system_active {
        match crate::system_audio::stop() {
            Ok(()) => Some(session.system_path.clone()),
            Err(e) => {
                eprintln!("meetify: failed to finalize system audio: {e}");
                None
            }
        }
    } else {
        None
    };

    session.stop_flag.store(true, Ordering::SeqCst);
    let result = session
        .handle
        .join()
        .map_err(|_| "recording thread panicked".to_string())??;

    // Best-effort: let the UI settle its meters back to zero immediately.
    let _ = app.emit(MIC_LEVEL_EVENT, 0.0f32);
    let _ = app.emit(SYSTEM_LEVEL_EVENT, 0.0f32);

    Ok((session.mic_path, system_path, result))
}

/// Runs entirely on the dedicated capture thread: opens the default input
/// device, opens the WAV writer, builds and plays the cpal stream, then
/// polls `stop_flag` until told to stop, emitting level updates as it goes.
fn run_capture(
    app: AppHandle,
    stop_flag: Arc<AtomicBool>,
    mic_path: PathBuf,
    system_active: bool,
    init_tx: mpsc::Sender<Result<(), String>>,
) -> Result<RecordingResult, String> {
    let started = Instant::now();

    let host = cpal::default_host();
    let device = match host.default_input_device() {
        Some(d) => d,
        None => {
            let msg = "no audio input device found".to_string();
            let _ = init_tx.send(Err(msg.clone()));
            return Err(msg);
        }
    };

    let config = match device.default_input_config() {
        Ok(c) => c,
        Err(e) => {
            let msg = format!("failed to read default input device config: {e}");
            let _ = init_tx.send(Err(msg.clone()));
            return Err(msg);
        }
    };

    let sample_format = config.sample_format();
    let channels = config.channels() as usize;
    let sample_rate = config.sample_rate().0;
    let stream_config: cpal::StreamConfig = config.into();

    let spec = hound::WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };

    let writer = match hound::WavWriter::create(&mic_path, spec) {
        Ok(w) => w,
        Err(e) => {
            let msg = format!("failed to create wav file at {}: {e}", mic_path.display());
            let _ = init_tx.send(Err(msg.clone()));
            return Err(msg);
        }
    };
    let writer: SharedWriter = Arc::new(Mutex::new(Some(writer)));
    let level: SharedLevel = Arc::new(Mutex::new(0.0));

    let stream = match build_stream(
        &device,
        &stream_config,
        sample_format,
        channels,
        writer.clone(),
        level.clone(),
    ) {
        Ok(s) => s,
        Err(e) => {
            let _ = init_tx.send(Err(e.clone()));
            return Err(e);
        }
    };

    if let Err(e) = stream.play() {
        let msg = format!("failed to start audio stream: {e}");
        let _ = init_tx.send(Err(msg.clone()));
        return Err(msg);
    }

    // Setup succeeded — unblock start().
    let _ = init_tx.send(Ok(()));

    while !stop_flag.load(Ordering::SeqCst) {
        thread::sleep(LEVEL_EMIT_INTERVAL);
        let lvl = *level.lock().unwrap_or_else(|p| p.into_inner());
        let _ = app.emit(MIC_LEVEL_EVENT, lvl);
        if system_active {
            let _ = app.emit(SYSTEM_LEVEL_EVENT, crate::system_audio::level());
        }
    }

    // Drop the stream first so the audio callback stops touching the
    // writer before we finalize it.
    drop(stream);

    {
        let mut w = writer
            .lock()
            .map_err(|_| "writer lock poisoned".to_string())?;
        if let Some(w) = w.take() {
            w.finalize()
                .map_err(|e| format!("failed to finalize wav file: {e}"))?;
        }
    }

    let duration_sec = started.elapsed().as_secs() as u32;
    Ok(RecordingResult { duration_sec })
}

/// Builds the cpal input stream for whichever sample format the device
/// reports, downmixing to mono `i16` PCM as samples arrive.
fn build_stream(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    sample_format: SampleFormat,
    channels: usize,
    writer: SharedWriter,
    level: SharedLevel,
) -> Result<cpal::Stream, String> {
    let err_fn = |err: cpal::StreamError| eprintln!("meetify: audio stream error: {err}");

    let stream = match sample_format {
        SampleFormat::F32 => device.build_input_stream(
            config,
            move |data: &[f32], _: &cpal::InputCallbackInfo| {
                write_frames(data, channels, &writer, &level, |s| s)
            },
            err_fn,
            None,
        ),
        SampleFormat::I16 => device.build_input_stream(
            config,
            move |data: &[i16], _: &cpal::InputCallbackInfo| {
                write_frames(data, channels, &writer, &level, |s| s as f32 / i16::MAX as f32)
            },
            err_fn,
            None,
        ),
        SampleFormat::U16 => device.build_input_stream(
            config,
            move |data: &[u16], _: &cpal::InputCallbackInfo| {
                write_frames(data, channels, &writer, &level, |s| {
                    (s as f32 - 32_768.0) / 32_768.0
                })
            },
            err_fn,
            None,
        ),
        other => return Err(format!("unsupported input sample format: {other:?}")),
    };

    stream.map_err(|e| format!("failed to build input stream: {e}"))
}

/// Downmixes an interleaved multi-channel buffer to mono, writes each mono
/// sample as 16-bit PCM to the WAV writer, and updates the shared RMS
/// level (0..1) for the meter. Runs on the audio callback thread — must
/// stay fast and allocation-free.
fn write_frames<T, F>(
    data: &[T],
    channels: usize,
    writer: &SharedWriter,
    level: &SharedLevel,
    to_f32: F,
) where
    T: Copy,
    F: Fn(T) -> f32,
{
    if channels == 0 || data.is_empty() {
        return;
    }

    let mut guard = match writer.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    let Some(w) = guard.as_mut() else {
        return;
    };

    let mut sum_sq = 0.0f64;
    let mut count = 0usize;

    for frame in data.chunks(channels) {
        let mut sum = 0.0f32;
        for &s in frame {
            sum += to_f32(s);
        }
        let mono = (sum / frame.len() as f32).clamp(-1.0, 1.0);

        sum_sq += (mono as f64) * (mono as f64);
        count += 1;

        let sample_i16 = (mono * i16::MAX as f32) as i16;
        let _ = w.write_sample(sample_i16);
    }

    drop(guard);

    if count > 0 {
        let rms = (sum_sq / count as f64).sqrt() as f32;
        // Typical speech RMS is well under 1.0 in a linear scale; scale up
        // so the meter reads in a usable range, still clamped to 0..1.
        let scaled = (rms * 4.0).clamp(0.0, 1.0);
        if let Ok(mut l) = level.lock() {
            *l = scaled;
        }
    }
}
