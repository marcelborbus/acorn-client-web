use std::collections::HashMap;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use acorn_core::computer_command::{READ_LIMIT, WRITE_LIMIT};
use acorn_core::{
    ComputerAction, ComputerCapabilities, ComputerCommand, ComputerError, ComputerErrorCode,
    ComputerLogOutcome, ComputerSafety, ScreenGeometry,
};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use image::imageops::FilterType;
use image::ImageFormat;
use nix::sys::signal::{killpg, Signal};
use nix::unistd::Pid;
use serde_json::{json, Map, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;
use tokio::sync::{Mutex, RwLock};

const SHELL_OUTPUT_CAP: usize = 256 * 1024;

pub struct LinuxExecutor {
    safety: Arc<RwLock<ComputerSafety>>,
    active_pgids: Arc<Mutex<HashMap<String, i32>>>,
    session_type: String,
    has_grim: bool,
    has_xdotool: bool,
    has_ydotool: bool,
    has_wtype: bool,
}

impl LinuxExecutor {
    pub fn new(safety: Arc<RwLock<ComputerSafety>>) -> Self {
        let session_type = std::env::var("XDG_SESSION_TYPE")
            .unwrap_or_else(|_| {
                if std::env::var_os("WAYLAND_DISPLAY").is_some() {
                    "wayland".to_string()
                } else {
                    "x11".to_string()
                }
            })
            .to_lowercase();
        let has_grim = command_exists("grim");
        let has_xdotool = command_exists("xdotool");
        let has_ydotool = command_exists("ydotool");
        let has_wtype = command_exists("wtype");
        Self {
            safety,
            active_pgids: Arc::new(Mutex::new(HashMap::new())),
            session_type,
            has_grim,
            has_xdotool,
            has_ydotool,
            has_wtype,
        }
    }

    pub fn session_type(&self) -> &str {
        &self.session_type
    }

    pub fn capabilities(&self, safety: &ComputerSafety) -> ComputerCapabilities {
        let display_name = std::env::var("HOSTNAME")
            .or_else(|_| std::fs::read_to_string("/etc/hostname").map(|s| s.trim().to_string()))
            .unwrap_or_else(|_| "Linux Desktop".to_string());
        let has_input = if self.session_type == "wayland" {
            self.has_ydotool || self.has_wtype
        } else {
            self.has_xdotool
        };
        ComputerCapabilities {
            enabled: safety.is_enabled,
            screen: self.has_grim || command_exists("scrot"),
            accessibility: has_input,
            shell: safety.is_action_allowed(ComputerAction::Shell),
            apple_script: false,
            display_name,
        }
    }

    pub async fn cancel_all(&self) {
        let pgids: Vec<i32> = {
            let mut map = self.active_pgids.lock().await;
            map.drain().map(|(_, p)| p).collect()
        };
        for pgid in pgids {
            let _ = killpg(Pid::from_raw(pgid), Signal::SIGKILL);
        }
    }

    pub async fn cancel_request(&self, request_id: &str) {
        let pgid = {
            let mut map = self.active_pgids.lock().await;
            map.remove(request_id)
        };
        if let Some(p) = pgid {
            let _ = killpg(Pid::from_raw(p), Signal::SIGKILL);
        }
    }

    pub async fn perform(
        &self,
        request_id: &str,
        action_name: &str,
        params: &Map<String, Value>,
        bot_id: &str,
        bot_name: &str,
    ) -> Result<Value, ComputerError> {
        let action = ComputerAction::from_wire(action_name).ok_or_else(|| {
            ComputerError::new(
                ComputerErrorCode::UnknownAction,
                format!("Unknown computer action \"{action_name}\"."),
                None,
            )
        })?;
        let command = ComputerCommand::parse(action, params)?;
        let target_pid = extract_target_pid(&command);

        let now = crate::now_ms();
        let entry_id = {
            let mut safety = self.safety.write().await;
            safety.begin(&command, action, bot_id, bot_name, target_pid, now)?
        };

        let result = self.execute(request_id, command).await;
        let ended = crate::now_ms();
        let mut safety = self.safety.write().await;
        match &result {
            Ok(_) => safety.end(entry_id, ComputerLogOutcome::Succeeded, ended),
            Err(e) => safety.end(
                entry_id,
                ComputerLogOutcome::Failed {
                    message: e.message.clone(),
                },
                ended,
            ),
        }
        result
    }

    async fn execute(
        &self,
        request_id: &str,
        cmd: ComputerCommand,
    ) -> Result<Value, ComputerError> {
        match cmd {
            ComputerCommand::Screenshot => self.take_screenshot().await,
            ComputerCommand::Shell {
                command,
                timeout_secs,
            } => self.run_shell(request_id, &command, timeout_secs).await,
            ComputerCommand::ReadFile { path } => read_regular_file(&path).await,
            ComputerCommand::WriteFile { path, data } => write_file_atomic(&path, &data).await,
            ComputerCommand::Open { target, .. } => open_target(&target).await,
            ComputerCommand::Applescript { .. } => Err(ComputerError::new(
                ComputerErrorCode::ActionNotAllowed,
                "AppleScript is not available on Linux.",
                Some("Use the shell tool instead.".to_string()),
            )),
            ComputerCommand::Click {
                point,
                button,
                count,
            } => self.xdotool_click(point.x, point.y, button, count).await,
            ComputerCommand::Move { point } => self.xdotool_move(point.x, point.y).await,
            ComputerCommand::Drag { from, to } => {
                self.xdotool_drag(from.x, from.y, to.x, to.y).await
            }
            ComputerCommand::Scroll { point, dx, dy } => {
                self.xdotool_scroll(point.x, point.y, dx, dy).await
            }
            ComputerCommand::Type { text, .. } => self.xdotool_type(&text).await,
            ComputerCommand::Key { combos, .. } => self.xdotool_key(&combos).await,
            ComputerCommand::ListApps => list_linux_apps().await,
            ComputerCommand::Frontmost => self.get_frontmost().await,
            ComputerCommand::UiTree { .. }
            | ComputerCommand::UiPress { .. }
            | ComputerCommand::UiSetValue { .. }
            | ComputerCommand::WindowScreenshot { .. } => Err(ComputerError::new(
                ComputerErrorCode::AccessibilityDenied,
                "Background AT-SPI2 window automation is not yet enabled on this Linux agent.",
                Some("Install/enable AT-SPI2 integration (Phase 4) or use screenshot + shell.".to_string()),
            )),
        }
    }

    async fn take_screenshot(&self) -> Result<Value, ComputerError> {
        let png_bytes = if self.session_type == "wayland" && self.has_grim {
            let out = Command::new("grim")
                .arg("-")
                .output()
                .await
                .map_err(|e| {
                    ComputerError::new(
                        ComputerErrorCode::ScreenRecordingDenied,
                        format!("Failed to run grim: {e}"),
                        None,
                    )
                })?;
            if !out.status.success() {
                return Err(ComputerError::new(
                    ComputerErrorCode::ScreenRecordingDenied,
                    format!(
                        "grim failed: {}",
                        String::from_utf8_lossy(&out.stderr).trim()
                    ),
                    Some("Ensure a Wayland compositor supporting wlr-screencopy is running.".to_string()),
                ));
            }
            out.stdout
        } else {
            return Err(ComputerError::new(
                ComputerErrorCode::ScreenRecordingDenied,
                "Screenshot capture requires grim (Wayland) on this Linux host.",
                Some("Install grim or configure xdg-desktop-portal ScreenCast.".to_string()),
            ));
        };

        let img = image::load_from_memory(&png_bytes).map_err(|e| {
            ComputerError::new(
                ComputerErrorCode::Failed,
                format!("Failed to decode screenshot PNG: {e}"),
                None,
            )
        })?;
        let display_w = img.width();
        let display_h = img.height();
        let geom = ScreenGeometry::new(0.0, 0.0, display_w as f64, display_h as f64, 1.0);
        let (tw, th) = geom.image_size();
        let resized = if tw != display_w || th != display_h {
            img.resize_exact(tw, th, FilterType::Triangle)
        } else {
            img
        };

        let mut encoded = Cursor::new(Vec::new());
        resized
            .write_to(&mut encoded, ImageFormat::Png)
            .map_err(|e| {
                ComputerError::new(
                    ComputerErrorCode::Failed,
                    format!("Failed to encode resized screenshot: {e}"),
                    None,
                )
            })?;

        Ok(json!({
            "imageBase64": STANDARD.encode(encoded.into_inner()),
            "width": tw,
            "height": th,
            "scale": geom.image_pixels_per_point(),
            "displayWidth": display_w,
            "displayHeight": display_h,
        }))
    }

    pub async fn run_shell(
        &self,
        request_id: &str,
        command: &str,
        timeout_secs: f64,
    ) -> Result<Value, ComputerError> {
        let mut cmd = Command::new("/bin/sh");
        cmd.arg("-c")
            .arg(command)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .process_group(0);

        let mut child = cmd.spawn().map_err(|e| {
            ComputerError::new(
                ComputerErrorCode::Failed,
                format!("Failed to spawn shell command: {e}"),
                None,
            )
        })?;

        let pid = child.id().map(|p| p as i32);
        if let Some(p) = pid {
            self.active_pgids
                .lock()
                .await
                .insert(request_id.to_string(), p);
        }

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let out_buf = Arc::new(Mutex::new(Vec::new()));
        let err_buf = Arc::new(Mutex::new(Vec::new()));
        let out_buf_clone = out_buf.clone();
        let err_buf_clone = err_buf.clone();
        let out_task = tokio::spawn(async move {
            read_capped(stdout, SHELL_OUTPUT_CAP, out_buf_clone).await;
        });
        let err_task = tokio::spawn(async move {
            read_capped(stderr, SHELL_OUTPUT_CAP, err_buf_clone).await;
        });

        let timeout = Duration::from_secs_f64(timeout_secs.clamp(1.0, 600.0));
        let wait_res = tokio::time::timeout(timeout, child.wait()).await;

        if let Some(_) = pid {
            self.active_pgids.lock().await.remove(request_id);
        }

        let (exit_code, timed_out) = match wait_res {
            Ok(Ok(status)) => (status.code().unwrap_or(-1), false),
            Ok(Err(e)) => {
                out_task.abort();
                err_task.abort();
                return Err(ComputerError::new(
                    ComputerErrorCode::Failed,
                    format!("Failed waiting on shell process: {e}"),
                    None,
                ));
            }
            Err(_) => {
                if let Some(p) = pid {
                    let _ = killpg(Pid::from_raw(p), Signal::SIGKILL);
                }
                let _ = child.wait().await;
                (-1, true)
            }
        };

        // Detached background children (e.g. `sleep 6 & echo started`) may inherit pipe FDs.
        // Give readers a short grace window concurrently so the response returns promptly while keeping all bytes read so far.
        tokio::join!(
            drain_with_grace(out_task, Duration::from_millis(120)),
            drain_with_grace(err_task, Duration::from_millis(120))
        );
        let out_bytes = out_buf.lock().await.clone();
        let err_bytes = err_buf.lock().await.clone();

        Ok(json!({
            "exitCode": exit_code,
            "stdout": String::from_utf8_lossy(&out_bytes),
            "stderr": String::from_utf8_lossy(&err_bytes),
            "timedOut": timed_out,
        }))
    }

    fn require_x11_input(&self) -> Result<(), ComputerError> {
        if self.session_type == "wayland" {
            return Err(ComputerError::new(
                ComputerErrorCode::AccessibilityDenied,
                "Synthetic pointer/keyboard injection is restricted under Wayland.",
                Some("Install/enable ydotool or xdg-desktop-portal RemoteDesktop (Phase 4), or run under X11 with xdotool.".to_string()),
            ));
        }
        if !self.has_xdotool {
            return Err(ComputerError::new(
                ComputerErrorCode::AccessibilityDenied,
                "xdotool is not installed.",
                Some("Install xdotool to enable X11 input actions.".to_string()),
            ));
        }
        Ok(())
    }

    async fn xdotool_click(
        &self,
        x: f64,
        y: f64,
        button: acorn_core::MouseButton,
        count: i64,
    ) -> Result<Value, ComputerError> {
        self.require_x11_input()?;
        let btn = match button {
            acorn_core::MouseButton::Left => "1",
            acorn_core::MouseButton::Middle => "2",
            acorn_core::MouseButton::Right => "3",
        };
        let status = Command::new("xdotool")
            .args([
                "mousemove",
                &format!("{}", x.round() as i64),
                &format!("{}", y.round() as i64),
                "click",
                "--repeat",
                &count.clamp(1, 3).to_string(),
                btn,
            ])
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        if !status.success() {
            return Err(ComputerError::new(
                ComputerErrorCode::Failed,
                "xdotool click failed.",
                None,
            ));
        }
        Ok(json!({ "ok": true }))
    }

    async fn xdotool_move(&self, x: f64, y: f64) -> Result<Value, ComputerError> {
        self.require_x11_input()?;
        let _ = Command::new("xdotool")
            .args([
                "mousemove",
                &format!("{}", x.round() as i64),
                &format!("{}", y.round() as i64),
            ])
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        Ok(json!({ "ok": true }))
    }

    async fn xdotool_drag(&self, fx: f64, fy: f64, tx: f64, ty: f64) -> Result<Value, ComputerError> {
        self.require_x11_input()?;
        let _ = Command::new("xdotool")
            .args([
                "mousemove",
                &format!("{}", fx.round() as i64),
                &format!("{}", fy.round() as i64),
                "mousedown",
                "1",
                "mousemove",
                &format!("{}", tx.round() as i64),
                &format!("{}", ty.round() as i64),
                "mouseup",
                "1",
            ])
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        Ok(json!({ "ok": true }))
    }

    async fn xdotool_scroll(&self, x: f64, y: f64, dx: i32, dy: i32) -> Result<Value, ComputerError> {
        self.require_x11_input()?;
        let btn = if dy.unsigned_abs() >= dx.unsigned_abs() {
            if dy >= 0 { "5" } else { "4" }
        } else if dx >= 0 {
            "7"
        } else {
            "6"
        };
        let _ = Command::new("xdotool")
            .args([
                "mousemove",
                &format!("{}", x.round() as i64),
                &format!("{}", y.round() as i64),
                "click",
                btn,
            ])
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        Ok(json!({ "ok": true }))
    }

    async fn xdotool_type(&self, text: &str) -> Result<Value, ComputerError> {
        if self.session_type == "wayland" && self.has_wtype {
            let status = Command::new("wtype")
                .args(["--", text])
                .status()
                .await
                .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
            if status.success() {
                return Ok(json!({ "ok": true, "backend": "wtype" }));
            }
        }
        if self.session_type == "wayland" && self.has_ydotool {
            let status = Command::new("ydotool")
                .args(["type", "--", text])
                .status()
                .await
                .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
            if status.success() {
                return Ok(json!({ "ok": true, "backend": "ydotool" }));
            }
        }
        self.require_x11_input()?;
        let _ = Command::new("xdotool")
            .args(["type", "--clearmodifiers", "--", text])
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        Ok(json!({ "ok": true, "backend": "xdotool" }))
    }

    async fn get_frontmost(&self) -> Result<Value, ComputerError> {
        if self.session_type == "x11" && self.has_xdotool {
            let out = Command::new("xdotool")
                .args(["getactivewindow", "getwindowname"])
                .output()
                .await
                .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
            if out.status.success() {
                let title = String::from_utf8_lossy(&out.stdout).trim().to_string();
                return Ok(json!({ "app": title, "windowTitle": title }));
            }
        }
        Err(ComputerError::new(
            ComputerErrorCode::AccessibilityDenied,
            "Reading the frontmost window is restricted on this Wayland compositor.",
            Some("Use screenshot or list_apps to inspect running desktop apps.".to_string()),
        ))
    }

    async fn xdotool_key(&self, combos: &[acorn_core::KeyCombo]) -> Result<Value, ComputerError> {
        self.require_x11_input()?;
        let mut args = vec!["key".to_string()];
        for c in combos {
            args.push(c.to_xdotool());
        }
        let _ = Command::new("xdotool")
            .args(&args)
            .status()
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
        Ok(json!({ "ok": true }))
    }
}

pub fn resolve_user_path(raw: &str) -> PathBuf {
    if raw == "~" {
        return home_dir();
    }
    if let Some(rest) = raw.strip_prefix("~/") {
        return home_dir().join(rest);
    }
    let p = Path::new(raw);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        home_dir().join(p)
    }
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/tmp"))
}

/// Only reads regular files (rejects `/dev/null`, FIFOs, sockets, directories) up to `READ_LIMIT` (10 MB).
/// Opens the file first and checks metadata on the file descriptor to avoid TOCTOU races.
pub async fn read_regular_file(raw_path: &str) -> Result<Value, ComputerError> {
    let path = resolve_user_path(raw_path);
    let file = tokio::fs::File::open(&path).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            ComputerError::new(
                ComputerErrorCode::NotFound,
                format!("File not found: {}", path.display()),
                None,
            )
        } else {
            ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None)
        }
    })?;
    let meta = file
        .metadata()
        .await
        .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
    if !meta.is_file() {
        return Err(ComputerError::invalid(format!(
            "Only regular files can be read (refused special file: {}).",
            path.display()
        )));
    }
    if meta.len() > READ_LIMIT as u64 {
        return Err(ComputerError::new(
            ComputerErrorCode::TooLarge,
            format!("File exceeds the {} MB read limit.", READ_LIMIT / 1024 / 1024),
            None,
        ));
    }
    let mut bytes = Vec::new();
    file.take((READ_LIMIT as u64) + 1)
        .read_to_end(&mut bytes)
        .await
        .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
    if bytes.len() > READ_LIMIT {
        return Err(ComputerError::new(
            ComputerErrorCode::TooLarge,
            format!("File exceeds the {} MB read limit.", READ_LIMIT / 1024 / 1024),
            None,
        ));
    }
    Ok(json!({
        "contentBase64": STANDARD.encode(bytes),
        "path": path.display().to_string(),
    }))
}

/// Atomic file write via temp file in the same directory + fsync + rename. Enforces `WRITE_LIMIT` (25 MB).
pub async fn write_file_atomic(raw_path: &str, data: &[u8]) -> Result<Value, ComputerError> {
    if data.len() > WRITE_LIMIT {
        return Err(ComputerError::new(
            ComputerErrorCode::TooLarge,
            format!("The content is larger than the {} MB limit.", WRITE_LIMIT / 1024 / 1024),
            None,
        ));
    }
    let path = resolve_user_path(raw_path);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
    }
    let tmp_name = format!(
        ".{}.acorn-tmp-{}",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        uuid::Uuid::new_v4()
    );
    let tmp_path = path.with_file_name(tmp_name);
    let write_res: Result<(), std::io::Error> = async {
        let mut f = tokio::fs::File::create(&tmp_path).await?;
        f.write_all(data).await?;
        f.sync_all().await?;
        Ok(())
    }
    .await;
    if let Err(e) = write_res {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        return Err(ComputerError::new(
            ComputerErrorCode::Failed,
            e.to_string(),
            None,
        ));
    }
    if let Err(e) = tokio::fs::rename(&tmp_path, &path).await {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        return Err(ComputerError::new(
            ComputerErrorCode::Failed,
            e.to_string(),
            None,
        ));
    }
    Ok(json!({
        "ok": true,
        "path": path.display().to_string(),
        "bytes": data.len(),
    }))
}

async fn open_target(target: &str) -> Result<Value, ComputerError> {
    Command::new("xdg-open")
        .arg(target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| ComputerError::new(ComputerErrorCode::Failed, e.to_string(), None))?;
    Ok(json!({ "ok": true }))
}

fn extract_target_pid(cmd: &ComputerCommand) -> Option<u32> {
    let app = match cmd {
        ComputerCommand::UiTree { app, .. }
        | ComputerCommand::UiPress { app, .. }
        | ComputerCommand::UiSetValue { app, .. }
        | ComputerCommand::WindowScreenshot { app, .. } => Some(app.as_str()),
        ComputerCommand::Type { app, .. } | ComputerCommand::Key { app, .. } => app.as_deref(),
        _ => None,
    }?;
    app.trim().parse::<u32>().ok()
}

pub async fn list_linux_apps() -> Result<Value, ComputerError> {
    let mut apps = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    if let Ok(mut rd) = tokio::fs::read_dir("/proc").await {
        while let Ok(Some(entry)) = rd.next_entry().await {
            let name = entry.file_name();
            let Some(pid_str) = name.to_str() else { continue };
            let Ok(pid) = pid_str.parse::<u32>() else { continue };
            let comm_path = entry.path().join("comm");
            if let Ok(comm) = tokio::fs::read_to_string(&comm_path).await {
                let app_name = comm.trim().to_string();
                if !app_name.is_empty() && seen.insert(app_name.clone()) {
                    apps.push(json!({
                        "name": app_name,
                        "pid": pid,
                    }));
                }
            }
            if apps.len() >= 100 {
                break;
            }
        }
    }
    Ok(json!({ "apps": apps }))
}

fn command_exists(bin: &str) -> bool {
    std::process::Command::new("which")
        .arg(bin)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

async fn read_capped<R: tokio::io::AsyncRead + Unpin>(
    stream: Option<R>,
    cap: usize,
    out: Arc<Mutex<Vec<u8>>>,
) {
    let Some(mut r) = stream else {
        return;
    };
    let mut buf = [0u8; 8192];
    loop {
        match r.read(&mut buf).await {
            Ok(0) => break,
            Ok(n) => {
                let mut guard = out.lock().await;
                if guard.len() < cap {
                    let take = (cap - guard.len()).min(n);
                    guard.extend_from_slice(&buf[..take]);
                }
            }
            Err(_) => break,
        }
    }
}

async fn drain_with_grace(task: tokio::task::JoinHandle<()>, grace: Duration) {
    tokio::pin!(task);
    if tokio::time::timeout(grace, &mut task).await.is_err() {
        task.abort();
    }
}

