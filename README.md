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
| **Voice mode** (LiveKit, native audio) | LiveKit in the browser | Not really usable yet | Echo cancellation is the browser's. No system-wide push-to-talk. |
| **Dictation** (on-device speech recognition) | Browser recording, transcribed by the server | Works | Needs a transcription service set up on the server; not on-device. |
| **Reading replies aloud** (system voices) | None in the UI | Missing | Server speech or the browser's voices could do it. |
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
| Sending messages | Works, but messages sometimes **look as if they were sent twice**. Cause not yet known. |
| Voice mode | **Not really usable yet.** From reading the code: the bot's audio track is never attached for playback, and a failed connection silently switches to a simulation instead of showing it clearly. |
| Agent joining a Google Meet | **Struggled to join** |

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
| Server API coverage | **about 75%** (253 of 335 routes) | Client-facing routes in the 0.4.4 server whose path appears in the web client. Counted by a text match on paths, so it is approximate, and it does not show that a feature works. |
| Feature parity with the Mac app | **not measured** | An early estimate was 20-25%, before most screens were added. It has not been redone. The UI has not been differentially tested against the Mac app. |

Not wired up, among others: chat list sections and pins, link previews, event sources, sharing bots, parts of meetings (pause/resume, transcript editing, export), and uploading or fetching offsite backups. Apple-only integrations are out of scope.

---

## Verification

Checked on 2026-12-29 against Acorn 0.4.4:

| Check | Result |
|---|---|
| Rust tests, including property tests | 20/20 pass |
| Web unit tests, typecheck and build | 20/20 tests pass, typecheck and build clean |
| Differential checks | 256/256 match |
| Live contract test against a real Acorn server | 13/13 pass |
| Automated Chromium click-through | 18/18 passed during development, not rerun for this release |
| Kani proofs | **4 of 6 pass** in CI on the published code, 2 open |

**Differential checks** compare the Rust and TypeScript ports with expected values taken from Acorn's Swift tests and sources. The Swift code itself is not executed. They cover code fences, timestamps, screen geometry, key combos and avatar shapes. Computer commands and window picking are checked for Rust only. The server proof is compared between Rust and TypeScript only.

### Kani

[Kani](https://github.com/model-checking/kani) is a bounded model checker for Rust. The proofs are in [`contracts.rs`](crates/acorn-core/src/contracts.rs) and cover only small functions in `acorn-core`. They say nothing about the web client, the proxy, or the code that carries out computer commands.

| Proof | State |
|---|---|
| `verify_safety_kill_switch_never_bypassed`: nothing passes the safety gate while computer use is off | Passed |
| `verify_safety_cooldown_blocks_until_expiry`: everything is refused for 30 s after Stop | Passed |
| `verify_safety_self_pid_always_refused`: actions aimed at the companion's own process are refused | Passed |
| `verify_command_limits_enforced`: click, timeout, scroll, text and file limits hold | Passed |
| `verify_safety_log_bounded_300`: the safety log stays bounded | **Open.** Has not finished. It also only tries capacities of 1 to 4, not the real 300. |
| `verify_screen_geometry_clamped_in_bounds`: mapped points stay on the screen | **Open.** The solver reported a possible counterexample that has not been analysed, so this may be a real bug. |

CI runs each proof separately, and the two open ones are allowed to fail. Property tests also exercise these rules, but they sample inputs and are not proofs.

## Still to do

- Finish `verify_safety_log_bounded_300`. The last local run was stopped after an hour without a result.
- Analyse the possible counterexample in `verify_screen_geometry_clamped_in_bounds`, then fix the code or the proof.
- Run the two open proofs overnight, watched, since they need hours and several GB of memory.
- Find out why messages sometimes appear twice.
- Voice mode: play the bot's audio, and stop falling back to the simulation when a connection fails.
- Get joining Google Meet working.
- Redo the feature comparison with the Mac app screen by screen.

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
