// System-audio capture for meetify (Milestone B1).
//
// Captures the macOS system audio mix (everything the user hears — i.e. the
// other side of a Zoom/Meet call) via ScreenCaptureKit's `SCStream` with
// `capturesAudio = true`, and writes it to a mono 16-bit PCM WAV file.
//
// ScreenCaptureKit's API is Swift-first and asynchronous (completion
// handlers). This file bridges it to three synchronous C entry points that
// the Rust side calls over a plain C ABI:
//
//   int32_t meetify_system_audio_start(const char *path);  // 0 = ok, <0 = err
//   int32_t meetify_system_audio_stop(void);               // 0 = ok, <0 = err
//   float   meetify_system_audio_level(void);              // 0..1 RMS
//
// The async SCK calls are bridged to the synchronous @_cdecl boundary with a
// DispatchSemaphore (with a timeout so a missing/denied Screen Recording
// permission can never hang the recorder).

import Foundation
import AVFoundation
import CoreMedia
import ScreenCaptureKit

// MARK: - Result codes (kept in sync with the Rust wrapper's error mapping)

private let kOK: Int32 = 0
private let kErrUnavailable: Int32 = -1   // SCK/OS unavailable (older than macOS 13)
private let kErrNoDisplay: Int32 = -2     // no shareable display (permission denied?)
private let kErrTimeout: Int32 = -3       // SCK never called us back
private let kErrStart: Int32 = -4         // startCapture reported an error
private let kErrFile: Int32 = -5          // could not open the output WAV file
private let kErrAlready: Int32 = -6       // a capture is already running

// MARK: - Recorder

@available(macOS 13.0, *)
final class SystemAudioRecorder: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    static let shared = SystemAudioRecorder()

    // Serializes file writes; also used as the sample-handler queue so audio
    // buffers are processed one at a time in order.
    private let ioQueue = DispatchQueue(label: "com.macbook.meetify.systemaudio.io")

    private var stream: SCStream?
    private var fileHandle: FileHandle?
    private var dataBytes: UInt64 = 0
    private var sampleRate: Double = 48_000
    private var running = false

    // Latest RMS level (0..1) for the meter, guarded by its own tiny lock so
    // the Rust polling thread never contends with the audio queue's writes.
    private let levelLock = NSLock()
    private var level: Float = 0

    // MARK: Start

    func start(path: String) -> Int32 {
        if running { return kErrAlready }

        // Open the output file with a placeholder 44-byte WAV header; the real
        // header (sizes + sample rate) is written at stop() time.
        FileManager.default.createFile(atPath: path, contents: nil)
        guard let handle = FileHandle(forWritingAtPath: path) else {
            return kErrFile
        }
        handle.write(Data(count: 44))
        self.fileHandle = handle
        self.dataBytes = 0
        self.setLevel(0)

        let semaphore = DispatchSemaphore(value: 0)
        var result: Int32 = kErrTimeout

        SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { content, error in
            if error != nil {
                result = kErrNoDisplay
                semaphore.signal()
                return
            }
            guard let content = content, let display = content.displays.first else {
                result = kErrNoDisplay
                semaphore.signal()
                return
            }

            let filter = SCContentFilter(display: display,
                                         excludingApplications: [],
                                         exceptingWindows: [])

            let config = SCStreamConfiguration()
            config.capturesAudio = true
            config.excludesCurrentProcessAudio = true
            config.sampleRate = 48_000
            config.channelCount = 2
            // We do not consume video; keep the (still-required) video plane
            // tiny and slow so it costs almost nothing.
            config.width = 2
            config.height = 2
            config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
            config.queueDepth = 6

            let scStream = SCStream(filter: filter, configuration: config, delegate: self)
            do {
                try scStream.addStreamOutput(self, type: .audio, sampleHandlerQueue: self.ioQueue)
            } catch {
                result = kErrStart
                semaphore.signal()
                return
            }

            self.stream = scStream
            scStream.startCapture { startError in
                if startError != nil {
                    result = kErrStart
                } else {
                    result = kOK
                }
                semaphore.signal()
            }
        }

        // Never hang the recorder: bail out if SCK doesn't answer in time.
        if semaphore.wait(timeout: .now() + 8) == .timedOut {
            cleanupAfterFailedStart()
            return kErrTimeout
        }

        if result == kOK {
            running = true
        } else {
            cleanupAfterFailedStart()
        }
        return result
    }

    private func cleanupAfterFailedStart() {
        if let s = stream {
            s.stopCapture { _ in }
        }
        stream = nil
        ioQueue.sync {
            self.fileHandle?.closeFile()
            self.fileHandle = nil
        }
    }

    // MARK: Stop

    func stop() -> Int32 {
        guard running else { return kOK }
        running = false

        let semaphore = DispatchSemaphore(value: 0)
        if let s = stream {
            s.stopCapture { _ in semaphore.signal() }
            _ = semaphore.wait(timeout: .now() + 5)
        }
        stream = nil

        // Finalize the WAV header now that no more buffers can arrive.
        ioQueue.sync {
            guard let handle = self.fileHandle else { return }
            self.writeWavHeader(handle)
            handle.closeFile()
            self.fileHandle = nil
        }
        setLevel(0)
        return kOK
    }

    // MARK: Level

    func currentLevel() -> Float {
        levelLock.lock()
        defer { levelLock.unlock() }
        return level
    }

    private func setLevel(_ value: Float) {
        levelLock.lock()
        level = value
        levelLock.unlock()
    }

    // MARK: SCStreamDelegate

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        // The stream died on its own (e.g. permission revoked mid-capture).
        // Leave whatever we've written so far intact; stop() still finalizes.
        running = false
    }

    // MARK: SCStreamOutput — audio sample buffers

    func stream(_ stream: SCStream,
                didOutputSampleBuffer sampleBuffer: CMSampleBuffer,
                of outputType: SCStreamOutputType) {
        guard outputType == .audio, sampleBuffer.isValid else { return }
        guard let handle = self.fileHandle else { return }

        guard let formatDesc = CMSampleBufferGetFormatDescription(sampleBuffer),
              let asbdPtr = CMAudioFormatDescriptionGetStreamBasicDescription(formatDesc) else {
            return
        }
        let asbd = asbdPtr.pointee
        if asbd.mSampleRate > 0 {
            self.sampleRate = asbd.mSampleRate
        }
        let isFloat = (asbd.mFormatFlags & kAudioFormatFlagIsFloat) != 0
        let isNonInterleaved = (asbd.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0
        let bytesPerChannelSample = Int(asbd.mBitsPerChannel) / 8

        do {
            try sampleBuffer.withAudioBufferList { audioBufferList, _ in
                let buffers = audioBufferList
                let bufferCount = buffers.count
                if bufferCount == 0 { return }

                // Only Float32 PCM is handled (what SCK delivers by default).
                guard isFloat, bytesPerChannelSample == 4 else { return }

                var mono: [Int16]
                var sumSquares: Double = 0

                if isNonInterleaved || bufferCount > 1 {
                    // Planar: one buffer per channel, each mono Float32.
                    let frameCount = Int(buffers[0].mDataByteSize) / 4
                    var channelPtrs: [UnsafePointer<Float32>] = []
                    for i in 0..<bufferCount {
                        if let base = buffers[i].mData {
                            channelPtrs.append(base.assumingMemoryBound(to: Float32.self))
                        }
                    }
                    if channelPtrs.isEmpty { return }
                    mono = [Int16](); mono.reserveCapacity(frameCount)
                    for f in 0..<frameCount {
                        var acc: Float = 0
                        for p in channelPtrs { acc += p[f] }
                        let m = acc / Float(channelPtrs.count)
                        sumSquares += Double(m) * Double(m)
                        mono.append(Self.floatToInt16(m))
                    }
                } else {
                    // Interleaved in a single buffer.
                    let buf = buffers[0]
                    guard let base = buf.mData else { return }
                    let channels = max(Int(buf.mNumberChannels), 1)
                    let totalSamples = Int(buf.mDataByteSize) / 4
                    let frameCount = totalSamples / channels
                    let p = base.assumingMemoryBound(to: Float32.self)
                    mono = [Int16](); mono.reserveCapacity(frameCount)
                    for f in 0..<frameCount {
                        var acc: Float = 0
                        for c in 0..<channels { acc += p[f * channels + c] }
                        let m = acc / Float(channels)
                        sumSquares += Double(m) * Double(m)
                        mono.append(Self.floatToInt16(m))
                    }
                }

                if mono.isEmpty { return }

                mono.withUnsafeBytes { raw in
                    handle.write(Data(bytes: raw.baseAddress!, count: raw.count))
                }
                self.dataBytes += UInt64(mono.count * 2)

                let rms = sqrt(sumSquares / Double(mono.count))
                // Scale to a usable meter range (same convention as the mic).
                let scaled = Float(min(rms * 4.0, 1.0))
                self.setLevel(scaled)
            }
        } catch {
            return
        }
    }

    // MARK: WAV helpers

    private static func floatToInt16(_ value: Float) -> Int16 {
        let clamped = max(-1.0, min(1.0, value))
        return Int16(clamped * Float(Int16.max))
    }

    /// Seeks to the start and writes a canonical 44-byte mono/16-bit PCM WAV
    /// header now that `dataBytes` and `sampleRate` are known.
    private func writeWavHeader(_ handle: FileHandle) {
        let channels: UInt16 = 1
        let bitsPerSample: UInt16 = 16
        let rate = UInt32(self.sampleRate > 0 ? self.sampleRate : 48_000)
        let byteRate = rate * UInt32(channels) * UInt32(bitsPerSample / 8)
        let blockAlign = channels * (bitsPerSample / 8)
        let dataLen = UInt32(truncatingIfNeeded: self.dataBytes)
        let riffLen = 36 + dataLen

        var header = Data()
        func appendString(_ s: String) { header.append(contentsOf: Array(s.utf8)) }
        func appendU32(_ v: UInt32) { var x = v.littleEndian; withUnsafeBytes(of: &x) { header.append(contentsOf: $0) } }
        func appendU16(_ v: UInt16) { var x = v.littleEndian; withUnsafeBytes(of: &x) { header.append(contentsOf: $0) } }

        appendString("RIFF")
        appendU32(riffLen)
        appendString("WAVE")
        appendString("fmt ")
        appendU32(16)            // PCM fmt chunk size
        appendU16(1)             // PCM format
        appendU16(channels)
        appendU32(rate)
        appendU32(byteRate)
        appendU16(blockAlign)
        appendU16(bitsPerSample)
        appendString("data")
        appendU32(dataLen)

        do {
            try handle.seek(toOffset: 0)
            handle.write(header)
        } catch {
            // Best effort; a slightly wrong header still leaves recoverable PCM.
        }
    }
}

// MARK: - C entry points

@_cdecl("meetify_system_audio_start")
public func meetify_system_audio_start(_ pathC: UnsafePointer<CChar>) -> Int32 {
    if #available(macOS 13.0, *) {
        let path = String(cString: pathC)
        return SystemAudioRecorder.shared.start(path: path)
    } else {
        return kErrUnavailable
    }
}

@_cdecl("meetify_system_audio_stop")
public func meetify_system_audio_stop() -> Int32 {
    if #available(macOS 13.0, *) {
        return SystemAudioRecorder.shared.stop()
    } else {
        return kErrUnavailable
    }
}

@_cdecl("meetify_system_audio_level")
public func meetify_system_audio_level() -> Float {
    if #available(macOS 13.0, *) {
        return SystemAudioRecorder.shared.currentLevel()
    } else {
        return 0
    }
}
