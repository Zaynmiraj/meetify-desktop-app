use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    // On macOS, compile the ScreenCaptureKit system-audio Swift shim into a
    // static library and link it (plus the frameworks and Swift runtime it
    // needs) into the Rust binary. On other platforms this is a no-op — the
    // `system_audio` Rust module compiles to graceful "unsupported" stubs.
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_swift_shim();
    }

    tauri_build::build();
}

fn build_swift_shim() {
    let swift_src = "swift/SystemAudioCapture.swift";
    println!("cargo:rerun-if-changed={swift_src}");
    println!("cargo:rerun-if-changed=build.rs");

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
    let obj_path = out_dir.join("SystemAudioCapture.o");
    let lib_path = out_dir.join("libmeetify_swift.a");

    // Resolve the macOS SDK path via xcrun.
    let sdk_path = run(
        Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-path"]),
        "xcrun --show-sdk-path",
    );
    let sdk_path = sdk_path.trim();

    // Map the Rust target arch to a Swift target triple. Deployment target is
    // macOS 13.0 — the floor for ScreenCaptureKit audio capture.
    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_else(|_| "x86_64".into());
    let swift_target = format!("{arch}-apple-macosx13.0");

    // 1. Compile the Swift source to an object file. The emitted object keeps
    //    autolink directives (LC_LINKER_OPTION) that name the Swift runtime
    //    and frameworks it needs, so the final linker resolves them
    //    automatically given the right search paths.
    let status = Command::new("swiftc")
        .args([
            "-emit-object",
            "-parse-as-library",
            "-O",
            "-target",
            &swift_target,
            "-sdk",
            sdk_path,
            "-o",
        ])
        .arg(&obj_path)
        .arg(swift_src)
        .status()
        .expect("failed to invoke swiftc");
    assert!(status.success(), "swiftc failed to compile {swift_src}");

    // 2. Archive the object into a static library.
    let status = Command::new("ar")
        .arg("crs")
        .arg(&lib_path)
        .arg(&obj_path)
        .status()
        .expect("failed to invoke ar");
    assert!(status.success(), "ar failed to archive the Swift object");

    // 3. Link the static Swift library into the Rust binary.
    println!("cargo:rustc-link-search=native={}", out_dir.display());
    println!("cargo:rustc-link-lib=static=meetify_swift");

    // 4. Provide the search paths the Swift autolink directives need:
    //    - the SDK's Swift overlay stubs (libswiftCore.tbd, libswiftFoundation.tbd,
    //      libswiftCoreMedia.tbd, libswiftAVFoundation.tbd, ...)
    //    - the ABI-stable OS Swift runtime dir (resolved at runtime from the
    //      dyld shared cache).
    println!("cargo:rustc-link-search=native={sdk_path}/usr/lib/swift");
    println!("cargo:rustc-link-search=native=/usr/lib/swift");
    println!("cargo:rustc-link-arg=-L{sdk_path}/usr/lib/swift");

    // Several Swift runtime dylibs are referenced as `@rpath/libswift*.dylib`,
    // so the binary needs an rpath pointing at the ABI-stable OS Swift runtime
    // dir or it fails to launch with "Library not loaded: @rpath/libswiftCore".
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");

    // 5. Explicitly link the frameworks the shim uses. (Autolinking usually
    //    covers these, but naming them is harmless and makes the link robust.)
    for framework in ["ScreenCaptureKit", "AVFoundation", "CoreMedia", "CoreAudio", "Foundation"] {
        println!("cargo:rustc-link-lib=framework={framework}");
    }
}

fn run(cmd: &mut Command, what: &str) -> String {
    let output = cmd
        .output()
        .unwrap_or_else(|e| panic!("failed to run {what}: {e}"));
    assert!(output.status.success(), "{what} failed");
    String::from_utf8(output.stdout).unwrap_or_else(|_| panic!("{what} produced invalid utf-8"))
}
