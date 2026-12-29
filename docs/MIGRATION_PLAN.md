# Acorn Web & Linux Migration Plan

> Original planning notes, kept for context. "Done" below means a first version was written, not that it is complete or verified. See the [README](../README.md) for the current state.

## 1. Briefing: Anthropic **Rattle** (`anthropics/rattle`) vs. Rust vs. React

Anthropic's language (spelled **Rattle**, `github.com/anthropics/rattle`) is a Rust-inspired systems language paired with the **AnTT** dependent-type proof assistant (`requires`/`ensures` contracts) and a formal `x86-model` proving correctness down to executable bytes.

| Capability | Rattle (`anthropics/rattle`) | Rust (+ Wasm / Tauri / Kani) | React / TS + Web Components |
|---|---|---|---|
| Browser / Wasm target | **No** (x86-64 Linux ELF only) | Yes | **Native** |
| Web Components reuse | **No** | Partial | **First-class** (Shoelace + Custom Elements) |
| WebGPU acceleration | **No** (CPU x86 model only) | Yes (`wgpu`) | **Yes** (`navigator.gpu` + WGSL) |
| Formal contracts | Built-in AnTT proofs (FFI breaks proof) | **Kani** / **Verus** (`#[kani::proof]`) | Runtime validation + property tests |
| Production readiness | Unmaintained research preview; Bazel bootstrap needs 16–32 GiB+ RAM | Mature; `rustc`/`cargo` preinstalled | Mature; `node`/`npm` preinstalled |

**Decision:** Combine **React 19 + TypeScript + Web Components + WebGPU** (`apps/web`) with a **Rust formally contracted core** (`crates/acorn-core`) and a **Linux-first Rust companion & CORS reverse proxy** (`crates/acorn-linux-agent`).

## 2. Unmodified Go Server Constraints

1. **No HTTP CORS middleware** in `acorn-app/server/internal/api/server.go` (though `/api/ws` sets `InsecureSkipVerify: true` in `hub.go`).
   - Solution: `acorn-linux-agent` reverse-proxies `/api/*`, `/connect`, `/hooks/*`, and `/api/ws` on the same origin as the web client (and Vite proxies in dev).
2. **Pairing platform enum** in `acorn-app/server/internal/api/devices.go` accepts only `"macos"`, `"ios"`, or `"cli"`.
   - Solution: Pair as `"macos"` so desktop presence and `computer.request` routing work without forking the server.

## 3. macOS Native Feature → Cross-Platform & Linux Map

| macOS Module | Web Client (Linux / Windows / macOS) | Linux Companion (`acorn-linux-agent`) |
|---|---|---|
| `AcornVoice` (LiveKit) | `livekit-client` + Web Audio echo cancellation + RPCs (`acorn.mode`, `acorn.ptt.*`, `acorn.interrupt`) | Same (or PipeWire device list via `/agent/audio/devices`) |
| `AcornSpeech` (Dictation / TTS) | `MediaRecorder` → `POST /api/voice/transcribe`, `POST /api/voice/speech`, `enumerateDevices()` | PipeWire source/sink inspection via `pactl` |
| `AcornRecorder` (Meetings) | `getUserMedia` + `getDisplayMedia({ audio: true })` → chunked `PUT /api/meetings/{id}/audio/{part}` | Future: `pipewire-rs` monitor capture + crash-safe ADTS/M4A |
| `AcornComputer` (Computer Use) | Live status panel + global Stop button via `/agent/*` | Wayland `grim` screenshots (≤1568 px), `xdotool`/portal input adapter, bounded `shell`/`read_file`/`write_file`, `xdg-open`, self-PID guard, 30 s cooldown |
| `AcornTangram` (Avatars) | `<acorn-tangram>` Web Component powered by **WebGPU + WGSL** (Canvas2D fallback) | N/A |
| `Pages` (HTML sandbox) | `<iframe sandbox="allow-scripts">` + strict CSP + `postMessage` bridge (`acorn.data.*`, `acorn.action()`) | N/A |
| `AcornApple` (EventKit/Notes/Mail) | Use server-side IMAP/SMTP Mail & CalDAV Calendar APIs | N/A |

## 4. Formal Verification & Contracts (`crates/acorn-core`)

Critical invariants written as `#[cfg(kani)]` harnesses in `crates/acorn-core/src/contracts.rs` AND tested with `proptest`:

1. **`verify_safety_kill_switch_never_bypassed`**: If `is_enabled == false`, `begin()` always returns `Err(ComputerError::disabled)`.
2. **`verify_safety_cooldown_blocks_until_expiry`**: After `stop_all(t)`, any `begin(..., now)` with `now < t + 30_000` returns `Err(ComputerError::stopped)`.
3. **`verify_safety_self_pid_always_refused`**: If `target_pid == Some(own_pid)`, `begin()` always returns `Err(ComputerError::action_not_allowed)`.
4. **`verify_safety_log_bounded_300`**: Log length never exceeds 300 entries, and `type`/`ui_set_value` summaries never contain typed text.
5. **`verify_screen_geometry_clamped_in_bounds`**: `image_size()` is always `>= (1, 1)` with long edge `<= max_long_edge` (never upscaling smaller displays), and `screen_point()` always lies within `[origin_x, origin_x + width - 1] × [origin_y, origin_y + height - 1]`.
6. **`verify_command_limits_enforced`**: `count ∈ [1, 3]`, `timeout ∈ [1, 600]`, `scroll ∈ [-20_000, 20_000]`, `type.len() <= 20_000`, `write_file <= 25 MiB`, `maxDepth ∈ [1, 60]`, `maxNodes ∈ [10, 3000]`.

### Running Kani (Optional — requires `rustup` or container)

This Fedora host ships system `rustc 1.100.1` without `rustup`. On a machine with `rustup`:

```bash
cargo install --locked kani-verifier
cargo kani setup
cargo kani -p acorn-core
```

Or run the containerized proof suite (or GitHub Actions workflow `.github/workflows/verify.yml`):

```bash
docker build -f verification/Dockerfile.kani -t acorn-kani .
docker run --rm acorn-kani
```

The invariants are also sampled, not proven, by `proptest` (`cargo test -p acorn-core`) and differential tests (`node verification/run_diff.mjs`).

## 5. Differential Testing Strategy (No macOS VM)

Instead of cloning a macOS VM, pure logic functions from `acorn-app/apple/` are encoded as golden test vectors in `verification/vectors/swift_golden.json` (extracted verbatim from `ProtocolAndParsingTests.swift`, `SafetyTests.swift`, `CodeFence.swift`, `Coding.swift`, and `TangramShapes.swift`). `verification/run_diff.mjs` executes both `crates/acorn-core` (`diff_cli`) and `apps/web/scripts/diff-cli.ts` against the same vectors and requires 100% agreement.

## 6. Phases & Next Enhancements

- **Phase 0 (Done):** VS Code project, Cargo workspace, docs.
- **Phase 1 (Done):** Verified `acorn-core`, Kani harnesses, `proptest`, golden vectors.
- **Phase 2 (Done):** `acorn-linux-agent` reverse proxy + `/agent/*` control API + Wayland/X11 executor.
- **Phase 3 (Done):** Web client MVP (Pairing, Demo Mode, Themes, WebGPU `<acorn-tangram>`, Thread/Streaming/Approvals/Queue, LiveKit Voice Mode, Meetings recorder, Pages iframe sandbox, Settings/Linux Safety).
- **Phase 4 (Next):** `xdg-desktop-portal` `ashpd` RemoteDesktop session persistence for native Wayland pointer/keyboard injection without XWayland, `atspi` AT-SPI2 implementation for `ui_tree`/`ui_press`/`ui_set_value`, and `pipewire-rs` dual-track crash-safe meeting recorder; optional Tauri v2 desktop wrapper for Windows/Linux native tray & global Escape-hold hotkey.
