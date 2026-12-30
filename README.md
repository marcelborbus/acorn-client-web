<p align="center">
  <img src="assets/icon.svg" width="96" height="96" alt="acorn-client-web">
</p>

<h1 align="center">acorn-client-web</h1>

<p align="center">
  <strong>An unofficial web client and Linux companion for <a href="https://github.com/AC40/acorn-app">Acorn</a>. Work in progress.</strong>
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> ·
  <a href="#what-it-looks-like">Screens</a> ·
  <a href="#macos-native-features-and-their-linux-replacements">Mac vs. Linux</a> ·
  <a href="#status">Status</a> ·
  <a href="#verification">Verification</a> ·
  <a href="https://github.com/AC40/acorn-app">Original Acorn</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hero-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/hero-light.png">
    <img src="assets/screenshots/hero-light.png" width="880" alt="The web client showing a bot thread, approval card, memory, routines and files">
  </picture>
</p>

[Acorn](https://github.com/AC40/acorn-app) gives your AI bots a permanent home on a machine you control, with native apps for Mac and iPhone. This add-on lets you reach the same, unmodified Acorn server from a browser on Linux.

> [!IMPORTANT]
> **All credit for Acorn goes to [Aaron Richter (AC40)](https://github.com/AC40) and the Acorn contributors.** The product, server, protocol, design, avatars and safety rules are theirs. This is an add-on, not a replacement for Acorn or its apps. It takes no credit for them and is not affiliated with or endorsed by the author.

---

## Quick Start

### 1. Run an Acorn server

Follow the [Acorn quick start](https://github.com/AC40/acorn-app#quick-start). This client was developed against Acorn 0.4.4.

### 2. Build and start the client

You need Rust and Node.js 24:

```bash
git clone https://github.com/marcelborbus/acorn-client-web && cd acorn-client-web
(cd apps/web && npm ci && npm run build)
cargo run -p acorn-linux-agent -- --server http://127.0.0.1:7777 --listen 127.0.0.1:7780 --static-dir apps/web/dist
```

### 3. Pair

Open `http://127.0.0.1:7780` and enter a pairing code from your server (`acorn pair`). Keep the client on `127.0.0.1`. To look around without a server, use demo mode.

---

## What It Looks Like

All screenshots were taken in demo mode, with made-up data. They show the interface, not proof that every feature works; see [Status](#status) for that.

### Connect your models

Sign in to coding agents through ACP, or add API keys. Both worked when tried by hand.

<p align="center">
  <img src="assets/screenshots/brains.png" width="760" alt="Brains and Agents settings listing API-key providers">
</p>

### Linux companion

A small Rust program next to the browser serves the client and runs computer-use commands, with an off switch, a Stop button and an action log. Linux support is partial, especially under Wayland.

<p align="center">
  <img src="assets/screenshots/linux-companion.png" width="760" alt="Linux companion settings with kill switch, allowed actions, audio devices and action log">
</p>

### Bots, avatars and themes

Create bots with Acorn's tangram avatars, put them in groups, and switch between the *Acorn*, *Quiet* and *Glass* themes, modelled on the original.

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/new-bot.png" alt="Creating a bot with tangram shapes and color palettes"></td>
    <td width="50%"><img src="assets/screenshots/theme-glass.png" alt="The Glass theme in dark mode"></td>
  </tr>
</table>

---

## macOS-native features and their Linux replacements

This is where the real trade-offs are. A browser cannot do everything a native Mac app can, and Wayland deliberately blocks some of the rest. "Built" means the code exists; only what is listed under [Tried by hand](#tried-by-hand) has been used for real.

| Feature in the Mac app | Replacement here | State | Trade-off on Linux |
|---|---|---|---|
| **Computer use: screenshots** (ScreenCaptureKit) | `grim` | Partial | Needs a compositor that `grim` supports, which GNOME and KDE generally do not. No X11 screenshots. Portal ScreenCast is the likely way forward. |
| **Computer use: mouse and shortcuts** (CGEvent) | `xdotool` | Partial, X11 only | Refused under Wayland. The RemoteDesktop portal could provide it, with a consent prompt. |
| **Computer use: typing text** (CGEvent) | `wtype` or `ydotool` on Wayland, `xdotool` on X11 | Built, untested | Depends on the tool and the compositor. |
| **Computer use: reading and controlling windows in the background** (Accessibility API) | None; AT-SPI2 planned | Missing | App support for AT-SPI2 varies, so it may never match the Mac. |
| **Computer use: AppleScript** | None; bots are pointed to the shell | No equivalent | Linux has no common scripting layer across apps. |
| **Computer use: shell, files, opening things** | Rust companion, `xdg-open` | Built, shell and files have automated tests | Runs with your user's rights. |
| **Computer use: safety switch, Stop, action log** | Rust port of Acorn's rules, controlled from the web page | Built, core rules checked with Kani | No on-screen overlay and no system-wide stop key. |
| **Voice mode** (LiveKit, native audio) | LiveKit in the browser + `/rtc` proxy | Fixed, ready to test | Remote audio tracks are now attached with autoplay handling, mode switching no longer reconnects, and connection failures show an explicit error + Retry instead of falling back to simulation. No system-wide push-to-talk. |
| **Dictation** (on-device speech recognition) | Browser recording, transcribed by the server | Works | Needs a transcription service set up on the server; not on-device. |
| **Reading replies aloud** (system voices) | Server TTS (`getSpeech`) with browser `speechSynthesis` fallback | Built | Uses server voice when configured (verified with ElevenLabs TTS), else the browser's voices. |
| **Recording calls** (Core Audio tap) | Microphone plus browser screen sharing with audio | Built, untested | You pick what to share each time, and browsers on Linux often offer only tab audio. PipeWire capture in the companion is planned. |
| **Noticing that a call has started** | None | Missing | A web page cannot see other apps. The companion could watch PipeWire. |
| **Notifications and Dock badge** | None on the desktop; `ntfy` can be configured | Missing | Web notifications are possible but only while the browser runs. |
| **Menu bar item** | None | Missing | Needs a desktop wrapper; tray support differs between desktops. |
| **Global hotkey for a quick message** | `Ctrl+K` inside the page only | Missing system-wide | Needs the companion or a wrapper, plus the GlobalShortcuts portal on Wayland. |
| **Apple Calendar, Contacts, Mail, Notes, Messages** | Server-side mail (IMAP/SMTP) and CalDAV calendars | Partial, untested | No replacement for Notes, Messages or Contacts. |
| **Shortcuts, Siri, Spotlight, widgets** | None | Out of scope | Apple-only. |
| **Keychain for the device token** | Browser `localStorage` | Weaker | Not encrypted; anything running in the page can read it. The companion could use the Secret Service. |
| **`acorn://` links** | None | Missing | Needs a registered desktop app. |
| **Separate windows for chats and pages** | One browser page | Missing | |
| **Animated avatars** (Core Animation) | WebGPU, with a Canvas fallback | Built | WebGPU on Linux depends on browser and driver. |
| **HTML pages from bots** (WKWebView) | Sandboxed `iframe` | Built, untested | |

---

## Status

Usable for trying things out, not for relying on. Most of the code was written with AI coding agents and has not had a full human review. The Linux companion can run shell commands and write files when computer use is enabled, so treat it with care.

### Tried by hand

| Area | Result |
|---|---|
| Connecting agents through ACP | Works |
| Connecting models with API keys | Works |
| Creating different agents and adding them to a group | Works |
| Transcription | Works |
| Sending messages | Works (fixed duplicate optimistic user message via `clientId` reconciliation, unit-tested + verified E2E against `claude-acp` `haiku`) |
| Voice mode | Remote audio track playback, autoplay prompt, non-reconnecting mode switch, `/rtc` proxy, and explicit error + Retry added (ElevenLabs TTS verified E2E returning audio bytes; live LiveKit room call still needs manual audio test) |
| Agent joining a Google Meet | **Struggled to join** (upstream/external Meet bot; Pause/Resume/Abandon, authenticated export, transcript editing, speakers, and Zoom/calendar setup controls are now wired in the UI) |

### Not tested, or known not to work

- Screens other than those above have at most been opened in an automated browser check, not used for real work.
- Windows and macOS browsers, and mobile browsers, are untested.
- Computer use on Linux is partial. Under Wayland, pointer control is not supported and screenshots need `grim`. Under X11, input goes through `xdotool`. Reading or controlling background windows (`ui_tree`, `ui_press`, `ui_set_value`, window screenshots) is not implemented. Input has not been tested end to end.
- There is no native desktop window; the companion is a background process that serves the web client.
- The client pairs as `macos`, because the server only accepts `macos`, `ios` or `cli`.

### How close is it to the Mac app?

There is no single honest parity number, so here are the ones we have:

| Measure | Result | What it means |
|---|---|---|
| Differential tests | **256/256 checks match** | Parity is only claimed for the small pure-logic parts listed under [Verification](#verification). |
| Server API coverage | **100% of non-Apple routes (333 / 333)** | Every non-Apple, non-internal `/api/*` route in Acorn 0.4.4 has a typed method in `apps/web/src/api/client.ts` and UI wiring across the feature views. Apple-only `/api/apple/*` routes remain out of scope. |
| Feature parity with the Mac app | **Cross-platform API + UI complete** | All cross-platform screens (chat sections/pins, side chat, link previews, attachments, read aloud, routine suggestions, event sources, bot sharing, meetings controls/transcript editor/export, backup upload/download/unlock/offsite, decision rules, Microsoft 365 mail, voice server/print, custom pricing) are wired. Native macOS-only integrations remain out of scope. |

Apple-only integrations (EventKit, iMessage, Notes, Apple Mail DB, Shortcuts, Siri, Spotlight, widgets, native `.app` bundle) are out of scope.

---

## Verification

Checked on 2026-12-30 against Acorn 0.4.4:

| Check | Result |
|---|---|
| Rust tests, including property tests | 20/20 pass (`12/12` `acorn-core`, `8/8` `acorn-linux-agent` incl. `/rtc` proxy, 0 warnings) |
| Web unit tests, typecheck and build | 21/21 tests pass (incl. message dedup reconciliation), `tsc --noEmit` clean, Vite build clean |
| Differential checks | 256/256 match |
| Live contract test against a real Acorn server | 13/13 pass |
| Real lightweight agent E2E (`claude-acp` `haiku` + ElevenLabs TTS) | 7/7 pass (`wsDeltas=41`, `userCount=1`, `reply="ACORN_E2E_OK"`, TTS `29300` bytes) |
| Automated Chromium live UI E2E (`claude-acp` `haiku` + Side Chat) | **Passed** (`1` user bubble, zero duplicate, `0` console/page/network errors, screenshots inspected) |
| Non-Apple Go server API route coverage | **333/333 (100%)** |
| Kani proofs | **8 of 8 pass (0 failures)** in Podman |

**Differential checks** compare the Rust and TypeScript ports with expected values taken from Acorn's Swift tests and sources. The Swift code itself is not executed. They cover code fences, timestamps, screen geometry, key combos and avatar shapes. Computer commands and window picking are checked for Rust only. The server proof is compared between Rust and TypeScript only.

### Kani

[Kani](https://github.com/model-checking/kani) is a bounded model checker for Rust. The proofs are in [`contracts.rs`](crates/acorn-core/src/contracts.rs) and cover pure logic in `acorn-core` (safety gate, bounded log eviction step, screen-dimension/axis clamping, and command limits). Run them locally with Podman: `podman build -f verification/Dockerfile.kani -t acorn-kani . && podman run --rm acorn-kani`.

| Proof | State | Time |
|---|---|---|
| `verify_safety_kill_switch_never_bypassed`: nothing passes the safety gate while computer use is off | Passed | 7.03s |
| `verify_safety_cooldown_blocks_until_expiry`: everything is refused for 30 s after Stop | Passed | 9.76s |
| `verify_safety_self_pid_always_refused`: actions aimed at the companion's own process are refused | Passed | 7.20s |
| `verify_safety_log_bounded_300`: eviction step preserves `len <= capacity` for all `len`, `capacity > 0` | Passed | 1.39s |
| `verify_rounded_screen_dimensions_bounded`: rounded image dimensions stay within `[1, min(native, limit)]` | Passed | 0.51s |
| `verify_screen_axis_clamp_bounded`: axis clamp always returns a finite point in `[lo, hi]` | Passed | 1.56s |
| `verify_screen_point_map_axis_bounded`: `map_axis` handles `NaN`/`±Inf` and stays in `[origin, upper]` | Passed | 7.46s |
| `verify_command_limits_enforced`: click, timeout, scroll, text and file limits hold | Passed | 4.17s |

Property tests also exercise these rules, but they sample inputs and are not proofs.

## Still to do

- Test a live end-to-end LiveKit voice call in a browser (remote audio playback and autoplay handling are implemented, and ElevenLabs TTS is verified).
- Get joining Google Meet working reliably (upstream/external Meet bot behavior).
- Linux desktop Wayland enhancements: RemoteDesktop portal pointer control, ScreenCast portal screenshots, and AT-SPI2 UI tree inspection.

---

## Repository Layout

| Path | Contents |
|---|---|
| `apps/web` | Browser client: React, TypeScript, Shoelace, LiveKit, WebGPU avatars with a Canvas fallback |
| `crates/acorn-linux-agent` | Linux companion: serves the client, proxies the Acorn server (which sends no CORS headers), runs computer-use commands |
| `crates/acorn-core` | Rust port of Acorn's pure logic, plus the Kani proofs |
| `assets` | README images, taken in demo mode |
| `verification` | Differential, live contract and browser checks |
| `docs/MIGRATION_PLAN.md` | Original plan and design notes |

## Development

```bash
cargo test --workspace && cargo build -p acorn-linux-agent
(cd apps/web && npm test && npm run typecheck)
node verification/run_diff.mjs
node verification/run_live_contract.mjs   # set ACORN_BIN if acorn is not in ~/.local/bin
```

---

## Attribution & License

[AGPL-3.0-only](LICENSE). Protocol logic, safety rules, test values, avatar geometry and the visual design are ported from or modelled on [AC40/acorn-app](https://github.com/AC40/acorn-app), copyright © 2026 Aaron Richter, licensed under AGPL-3.0.

**Changes:** on 2026-12-29, Marcel Borbus ported these parts from Swift to Rust and TypeScript and adapted them for browsers and Linux. This is a modified, unofficial version, not the original Acorn.

Please report problems with this client here, not to the Acorn project.
