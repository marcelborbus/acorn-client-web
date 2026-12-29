use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use thiserror::Error;

use crate::key_combo::KeyCombo;

pub const TYPE_LIMIT: usize = 20_000;
pub const WRITE_LIMIT: usize = 25 * 1024 * 1024;
pub const READ_LIMIT: usize = 10 * 1024 * 1024;
pub const SCROLL_LIMIT: i32 = 20_000;
pub const TIMEOUT_DEFAULT_SECS: f64 = 60.0;
pub const TIMEOUT_MIN_SECS: f64 = 1.0;
pub const TIMEOUT_MAX_SECS: f64 = 600.0;
pub const MAX_DEPTH_MIN: i64 = 1;
pub const MAX_DEPTH_MAX: i64 = 60;
pub const MAX_DEPTH_DEFAULT: i64 = 25;
pub const MAX_NODES_MIN: i64 = 10;
pub const MAX_NODES_MAX: i64 = 3000;
pub const MAX_NODES_DEFAULT: i64 = 400;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ComputerAction {
    Screenshot,
    Click,
    Move,
    Drag,
    Type,
    Key,
    Scroll,
    Open,
    Shell,
    Applescript,
    ReadFile,
    WriteFile,
    ListApps,
    Frontmost,
    UiTree,
    UiPress,
    UiSetValue,
    WindowScreenshot,
}

impl ComputerAction {
    pub const ALL: &'static [Self] = &[
        Self::Screenshot,
        Self::Click,
        Self::Move,
        Self::Drag,
        Self::Type,
        Self::Key,
        Self::Scroll,
        Self::Open,
        Self::Shell,
        Self::Applescript,
        Self::ReadFile,
        Self::WriteFile,
        Self::ListApps,
        Self::Frontmost,
        Self::UiTree,
        Self::UiPress,
        Self::UiSetValue,
        Self::WindowScreenshot,
    ];

    pub fn from_wire(s: &str) -> Option<Self> {
        Some(match s {
            "screenshot" => Self::Screenshot,
            "click" => Self::Click,
            "move" => Self::Move,
            "drag" => Self::Drag,
            "type" => Self::Type,
            "key" => Self::Key,
            "scroll" => Self::Scroll,
            "open" => Self::Open,
            "shell" => Self::Shell,
            "applescript" => Self::Applescript,
            "read_file" => Self::ReadFile,
            "write_file" => Self::WriteFile,
            "list_apps" => Self::ListApps,
            "frontmost" => Self::Frontmost,
            "ui_tree" => Self::UiTree,
            "ui_press" => Self::UiPress,
            "ui_set_value" => Self::UiSetValue,
            "window_screenshot" => Self::WindowScreenshot,
            _ => return None,
        })
    }

    pub fn as_wire(self) -> &'static str {
        match self {
            Self::Screenshot => "screenshot",
            Self::Click => "click",
            Self::Move => "move",
            Self::Drag => "drag",
            Self::Type => "type",
            Self::Key => "key",
            Self::Scroll => "scroll",
            Self::Open => "open",
            Self::Shell => "shell",
            Self::Applescript => "applescript",
            Self::ReadFile => "read_file",
            Self::WriteFile => "write_file",
            Self::ListApps => "list_apps",
            Self::Frontmost => "frontmost",
            Self::UiTree => "ui_tree",
            Self::UiPress => "ui_press",
            Self::UiSetValue => "ui_set_value",
            Self::WindowScreenshot => "window_screenshot",
        }
    }

    pub const fn index(self) -> usize {
        match self {
            Self::Screenshot => 0,
            Self::Click => 1,
            Self::Move => 2,
            Self::Drag => 3,
            Self::Type => 4,
            Self::Key => 5,
            Self::Scroll => 6,
            Self::Open => 7,
            Self::Shell => 8,
            Self::Applescript => 9,
            Self::ReadFile => 10,
            Self::WriteFile => 11,
            Self::ListApps => 12,
            Self::Frontmost => 13,
            Self::UiTree => 14,
            Self::UiPress => 15,
            Self::UiSetValue => 16,
            Self::WindowScreenshot => 17,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ComputerErrorCode {
    #[serde(rename = "computer_disabled")]
    Disabled,
    #[serde(rename = "stopped_by_user")]
    Stopped,
    ScreenRecordingDenied,
    AccessibilityDenied,
    AutomationDenied,
    UnknownAction,
    InvalidParams,
    NotFound,
    TooLarge,
    Timeout,
    Failed,
    ActionNotAllowed,
}

#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[error("{message}")]
pub struct ComputerError {
    pub code: ComputerErrorCode,
    pub message: String,
    pub hint: Option<String>,
}

impl ComputerError {
    pub fn new(code: ComputerErrorCode, message: impl Into<String>, hint: Option<String>) -> Self {
        Self {
            code,
            message: message.into(),
            hint,
        }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(ComputerErrorCode::InvalidParams, message, None)
    }

    pub fn response_text(&self) -> String {
        match &self.hint {
            Some(h) if !h.is_empty() => format!("{} {}", self.message, h),
            _ => self.message.clone(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ImagePoint {
    pub x: f64,
    pub y: f64,
}

impl ImagePoint {
    pub fn format_coord(v: f64) -> String {
        if v.is_finite() {
            let r = v.round();
            if r >= (i64::MIN as f64) && r < (i64::MAX as f64) {
                return (r as i64).to_string();
            }
        }
        format_swift_double(v)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MouseButton {
    Left,
    Right,
    Middle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScriptLanguage {
    AppleScript,
    JavaScript,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ElementRef {
    Id(String),
    Query {
        query: String,
        role: Option<String>,
        window: Option<i64>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum WindowRef {
    Title(String),
    Index(i64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UIAction {
    Press,
    Confirm,
    Pick,
    Open,
    Menu,
    Increment,
    Decrement,
}

impl UIAction {
    pub const ALL: &'static [Self] = &[
        Self::Press,
        Self::Confirm,
        Self::Pick,
        Self::Open,
        Self::Menu,
        Self::Increment,
        Self::Decrement,
    ];

    pub fn raw_value(self) -> &'static str {
        match self {
            Self::Press => "press",
            Self::Confirm => "confirm",
            Self::Pick => "pick",
            Self::Open => "open",
            Self::Menu => "menu",
            Self::Increment => "increment",
            Self::Decrement => "decrement",
        }
    }

    pub fn ax_name(self) -> &'static str {
        match self {
            Self::Press => "AXPress",
            Self::Confirm => "AXConfirm",
            Self::Pick => "AXPick",
            Self::Open => "AXOpen",
            Self::Menu => "AXShowMenu",
            Self::Increment => "AXIncrement",
            Self::Decrement => "AXDecrement",
        }
    }

    pub fn from_word(word: &str) -> Option<Self> {
        let w = word.to_lowercase();
        Self::ALL.iter().copied().find(|a| {
            a.raw_value() == w
                || a.ax_name().to_lowercase() == w
                || a.ax_name()[2..].to_lowercase() == w
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppWindow {
    pub title: String,
    pub is_on_screen: bool,
    pub area: i64,
}

impl AppWindow {
    /// Exact port of `AppWindow.pick` verified by `SafetyTests.swift`.
    pub fn pick(
        window_ref: Option<&WindowRef>,
        windows: &[AppWindow],
        app_name: &str,
    ) -> Result<usize, ComputerError> {
        if windows.is_empty() {
            return Err(ComputerError::new(
                ComputerErrorCode::NotFound,
                format!("No window found for \"{app_name}\"."),
                None,
            ));
        }
        let hint_list = || {
            let names: Vec<String> = windows
                .iter()
                .enumerate()
                .map(|(i, w)| format!("{i}: {}", w.title))
                .collect();
            format!("Available windows: {}", names.join(", "))
        };
        match window_ref {
            None => {
                let best = windows
                    .iter()
                    .enumerate()
                    .filter(|(_, w)| w.is_on_screen)
                    .max_by_key(|(_, w)| w.area)
                    .or_else(|| windows.iter().enumerate().max_by_key(|(_, w)| w.area))
                    .map(|(i, _)| i)
                    .unwrap_or(0);
                Ok(best)
            }
            Some(WindowRef::Index(i)) => {
                if *i >= 0 && (*i as usize) < windows.len() {
                    Ok(*i as usize)
                } else {
                    Err(ComputerError::new(
                        ComputerErrorCode::NotFound,
                        format!("Window index {i} does not exist for \"{app_name}\"."),
                        Some(hint_list()),
                    ))
                }
            }
            Some(WindowRef::Title(needle)) => {
                let n = needle.to_lowercase();
                if let Some((i, _)) = windows
                    .iter()
                    .enumerate()
                    .find(|(_, w)| w.title.to_lowercase().contains(&n))
                {
                    Ok(i)
                } else {
                    Err(ComputerError::new(
                        ComputerErrorCode::NotFound,
                        format!("No window matching \"{needle}\" found for \"{app_name}\"."),
                        Some(hint_list()),
                    ))
                }
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum ComputerCommand {
    Screenshot,
    Click {
        point: ImagePoint,
        button: MouseButton,
        count: i64,
    },
    Move {
        point: ImagePoint,
    },
    Drag {
        from: ImagePoint,
        to: ImagePoint,
    },
    Scroll {
        point: ImagePoint,
        dx: i32,
        dy: i32,
    },
    Type {
        text: String,
        app: Option<String>,
    },
    Key {
        combos: Vec<KeyCombo>,
        app: Option<String>,
    },
    Open {
        target: String,
        background: bool,
    },
    Shell {
        command: String,
        timeout_secs: f64,
    },
    Applescript {
        script: String,
        language: ScriptLanguage,
        timeout_secs: f64,
    },
    ReadFile {
        path: String,
    },
    WriteFile {
        path: String,
        data: Vec<u8>,
    },
    ListApps,
    Frontmost,
    UiTree {
        app: String,
        window: Option<i64>,
        max_depth: i64,
        max_nodes: i64,
    },
    UiPress {
        app: String,
        element: ElementRef,
        action: Option<UIAction>,
    },
    UiSetValue {
        app: String,
        element: ElementRef,
        text: String,
    },
    WindowScreenshot {
        app: String,
        window: Option<WindowRef>,
    },
}

impl ComputerCommand {
    pub fn parse(action: ComputerAction, params: &Map<String, Value>) -> Result<Self, ComputerError> {
        let p = Params { action, values: params };
        Ok(match action {
            ComputerAction::Screenshot => Self::Screenshot,
            ComputerAction::Click => {
                let word = p.word("button").unwrap_or_else(|| "left".to_string());
                let button = match word.to_lowercase().as_str() {
                    "left" => MouseButton::Left,
                    "right" => MouseButton::Right,
                    "middle" => MouseButton::Middle,
                    _ => {
                        return Err(ComputerError::invalid(format!(
                            "Unknown button \"{word}\". Use left, right or middle."
                        )));
                    }
                };
                let count = clamp_click_count(p.int("count").unwrap_or(1));
                Self::Click {
                    point: p.point("x", "y")?,
                    button,
                    count,
                }
            }
            ComputerAction::Move => Self::Move {
                point: p.point("x", "y")?,
            },
            ComputerAction::Drag => Self::Drag {
                from: p.point("fromX", "fromY")?,
                to: p.point("toX", "toY")?,
            },
            ComputerAction::Scroll => {
                let point = p.point("x", "y")?;
                let dx = p.distance("dx");
                let dy = p.distance("dy");
                if dx == 0 && dy == 0 {
                    return Err(ComputerError::invalid(
                        "scroll needs dx or dy (pixels; dy > 0 scrolls down).",
                    ));
                }
                Self::Scroll { point, dx, dy }
            }
            ComputerAction::Type => {
                let text = p.text("text").ok_or_else(|| ComputerError::invalid("type needs text."))?;
                Self::Type {
                    text: check_text_limit(text)?,
                    app: p.word("app"),
                }
            }
            ComputerAction::Key => {
                let keys = p
                    .text("keys")
                    .ok_or_else(|| ComputerError::invalid("key needs keys, for example \"cmd+shift+t\"."))?;
                let combos = KeyCombo::parse_sequence(&keys)
                    .map_err(|e| ComputerError::invalid(e.to_string()))?;
                Self::Key {
                    combos,
                    app: p.word("app"),
                }
            }
            ComputerAction::Open => Self::Open {
                target: p.needed("target", "a target: an app name, a URL or a path")?,
                background: p.bool("background").unwrap_or(false),
            },
            ComputerAction::Shell => Self::Shell {
                command: p.needed("command", "a command")?,
                timeout_secs: p.timeout(),
            },
            ComputerAction::Applescript => {
                let lang = match p.word("language").map(|s| s.to_lowercase()).as_deref() {
                    Some("javascript") => ScriptLanguage::JavaScript,
                    _ => ScriptLanguage::AppleScript,
                };
                Self::Applescript {
                    script: p.needed("script", "a script")?,
                    language: lang,
                    timeout_secs: p.timeout(),
                }
            }
            ComputerAction::ReadFile => Self::ReadFile {
                path: p.needed("path", "a path")?,
            },
            ComputerAction::WriteFile => {
                let path = p.needed("path", "a path")?;
                let b64 = p
                    .text("contentBase64")
                    .ok_or_else(|| ComputerError::invalid("write_file needs contentBase64."))?;
                if b64.len() / 4 * 3 > WRITE_LIMIT + 3 {
                    return Err(ComputerError::new(
                        ComputerErrorCode::TooLarge,
                        format!("The content is larger than the {} MB limit.", WRITE_LIMIT / 1024 / 1024),
                        None,
                    ));
                }
                let cleaned: String = b64.chars().filter(|c| !c.is_whitespace()).collect();
                let data = STANDARD
                    .decode(cleaned)
                    .map_err(|_| ComputerError::invalid("contentBase64 is not valid base64."))?;
                if data.len() > WRITE_LIMIT {
                    return Err(check_write_len(data.len()).unwrap_err());
                }
                Self::WriteFile { path, data }
            }
            ComputerAction::ListApps => Self::ListApps,
            ComputerAction::Frontmost => Self::Frontmost,
            ComputerAction::UiTree => {
                let (max_depth, max_nodes) = clamp_ui_tree_bounds(
                    p.int("maxDepth").unwrap_or(MAX_DEPTH_DEFAULT),
                    p.int("maxNodes").unwrap_or(MAX_NODES_DEFAULT),
                );
                Self::UiTree {
                    app: p.app()?,
                    window: p.int("window"),
                    max_depth,
                    max_nodes,
                }
            }
            ComputerAction::UiPress => {
                let action = match p.word("action") {
                    Some(w) => Some(UIAction::from_word(&w).ok_or_else(|| {
                        let valid: Vec<&str> = UIAction::ALL.iter().map(|a| a.raw_value()).collect();
                        ComputerError::invalid(format!(
                            "Unknown action \"{w}\". Use one of: {}.",
                            valid.join(", ")
                        ))
                    })?),
                    None => None,
                };
                Self::UiPress {
                    app: p.app()?,
                    element: p.element()?,
                    action,
                }
            }
            ComputerAction::UiSetValue => {
                let text = p
                    .text("text")
                    .or_else(|| p.text("value"))
                    .ok_or_else(|| ComputerError::invalid("ui_set_value needs text (the new value)."))?;
                Self::UiSetValue {
                    app: p.app()?,
                    element: p.element()?,
                    text: check_text_limit(text)?,
                }
            }
            ComputerAction::WindowScreenshot => {
                let window = p
                    .word("title")
                    .map(WindowRef::Title)
                    .or_else(|| p.int("window").map(WindowRef::Index));
                Self::WindowScreenshot { app: p.app()?, window }
            }
        })
    }

    /// Human-readable summary. SECURITY INVARIANT: Typed/set text is NEVER included, only its length.
    pub fn summary(&self) -> String {
        fn short(s: &str, max: usize) -> String {
            let one = s.replace('\n', " ⏎ ");
            let count = one.chars().count();
            if count > max {
                let prefix: String = one.chars().take(max.saturating_sub(1)).collect();
                format!("{prefix}…")
            } else {
                one
            }
        }
        match self {
            Self::Screenshot => "Took a screenshot".to_string(),
            Self::Click { point, button, count } => {
                let place = format!("{}, {}", ImagePoint::format_coord(point.x), ImagePoint::format_coord(point.y));
                match (button, count) {
                    (MouseButton::Right, _) => format!("Right-clicked at {place}"),
                    (_, 2) => format!("Double-clicked at {place}"),
                    (_, c) if *c >= 3 => format!("Triple-clicked at {place}"),
                    _ => format!("Clicked at {place}"),
                }
            }
            Self::Move { point } => format!(
                "Moved the pointer to {}, {}",
                ImagePoint::format_coord(point.x),
                ImagePoint::format_coord(point.y)
            ),
            Self::Drag { from, to } => format!(
                "Dragged from {}, {} to {}, {}",
                ImagePoint::format_coord(from.x),
                ImagePoint::format_coord(from.y),
                ImagePoint::format_coord(to.x),
                ImagePoint::format_coord(to.y)
            ),
            Self::Scroll { point, dx, dy } => {
                let place = format!("{}, {}", ImagePoint::format_coord(point.x), ImagePoint::format_coord(point.y));
                if dy.unsigned_abs() >= dx.unsigned_abs() {
                    if *dy >= 0 {
                        format!("Scrolled down at {place}")
                    } else {
                        format!("Scrolled up at {place}")
                    }
                } else if *dx >= 0 {
                    format!("Scrolled right at {place}")
                } else {
                    format!("Scrolled left at {place}")
                }
            }
            Self::Type { text, .. } => {
                let n = text.chars().count();
                if n == 1 {
                    "Typed 1 character".to_string()
                } else {
                    format!("Typed {n} characters")
                }
            }
            Self::Key { combos, .. } => {
                let joined = combos
                    .iter()
                    .map(KeyCombo::description)
                    .collect::<Vec<_>>()
                    .join(" ");
                format!("Pressed {joined}")
            }
            Self::Open { target, .. } => format!("Opened {}", short(target, 50)),
            Self::Shell { command, .. } => format!("Ran {}", short(command, 60)),
            Self::Applescript { .. } => "Ran an AppleScript".to_string(),
            Self::ReadFile { path } => format!("Read {path}"),
            Self::WriteFile { path, data } => format!("Wrote {path} ({} bytes)", data.len()),
            Self::ListApps => "Listed the open apps".to_string(),
            Self::Frontmost => "Checked the front app".to_string(),
            Self::UiTree { app, .. } => format!("Read the window of {}", short(app, 40)),
            Self::UiPress { app, element, .. } => {
                let what = match element {
                    ElementRef::Id(id) => id.clone(),
                    ElementRef::Query { query, .. } => format!("\"{}\"", short(query, 40)),
                };
                format!("Pressed {what} in {}", short(app, 30))
            }
            Self::UiSetValue { app, text, .. } => {
                let n = text.chars().count();
                let a = short(app, 30);
                if n == 1 {
                    format!("Filled in 1 character in {a}")
                } else {
                    format!("Filled in {n} characters in {a}")
                }
            }
            Self::WindowScreenshot { app, .. } => format!("Took a screenshot of {}", short(app, 40)),
        }
    }
}

pub fn clamp_click_count(v: i64) -> i64 {
    v.clamp(1, 3)
}

pub fn clamp_timeout_secs(v: f64) -> f64 {
    if v.is_nan() {
        TIMEOUT_DEFAULT_SECS
    } else {
        v.clamp(TIMEOUT_MIN_SECS, TIMEOUT_MAX_SECS)
    }
}

pub fn clamp_scroll_delta(v: i64) -> i32 {
    v.clamp(-(SCROLL_LIMIT as i64), SCROLL_LIMIT as i64) as i32
}

pub(crate) fn push_u64_dec(out: &mut String, mut n: u64) {
    if n == 0 {
        out.push('0');
        return;
    }
    let mut buf = [0u8; 20];
    let mut len = 0usize;
    while n > 0 && len < 20 {
        buf[len] = b'0' + (n % 10) as u8;
        n /= 10;
        len += 1;
    }
    let mut j = len;
    while j > 0 {
        j -= 1;
        out.push(buf[j] as char);
    }
}

pub fn validate_type_len(char_count: usize) -> Result<(), ComputerErrorCode> {
    if char_count > TYPE_LIMIT {
        Err(ComputerErrorCode::TooLarge)
    } else {
        Ok(())
    }
}

pub fn validate_write_len(byte_len: usize) -> Result<(), ComputerErrorCode> {
    if byte_len > WRITE_LIMIT {
        Err(ComputerErrorCode::TooLarge)
    } else {
        Ok(())
    }
}

pub fn check_type_len(char_count: usize) -> Result<(), ComputerError> {
    if validate_type_len(char_count).is_err() {
        return Err(ComputerError::new(
            ComputerErrorCode::TooLarge,
            format!("That text is too long ({char_count} characters, limit {TYPE_LIMIT})."),
            Some("Write long text to a file with write_file, or send it in parts.".to_string()),
        ));
    }
    Ok(())
}

pub fn check_write_len(byte_len: usize) -> Result<(), ComputerError> {
    if validate_write_len(byte_len).is_err() {
        return Err(ComputerError::new(
            ComputerErrorCode::TooLarge,
            format!(
                "The content is larger than the {} MB limit.",
                WRITE_LIMIT / 1024 / 1024
            ),
            None,
        ));
    }
    Ok(())
}

pub fn clamp_ui_tree_bounds(depth: i64, nodes: i64) -> (i64, i64) {
    (
        depth.clamp(MAX_DEPTH_MIN, MAX_DEPTH_MAX),
        nodes.clamp(MAX_NODES_MIN, MAX_NODES_MAX),
    )
}

fn check_text_limit(text: String) -> Result<String, ComputerError> {
    check_type_len(text.chars().count())?;
    Ok(text)
}

fn format_swift_double(n: f64) -> String {
    if n.is_nan() {
        return "nan".to_string();
    }
    if n.is_infinite() {
        return if n.is_sign_negative() { "-inf" } else { "inf" }.to_string();
    }
    if n.abs() >= 1e15 || (n != 0.0 && n.abs() < 1e-4) {
        let s = format!("{n:e}");
        if let Some((mant, exp)) = s.split_once('e') {
            let exp_val: i32 = exp.parse().unwrap_or(0);
            if exp_val >= 0 {
                format!("{mant}e+{exp_val}")
            } else {
                format!("{mant}e{exp_val}")
            }
        } else {
            s
        }
    } else if n.fract() == 0.0 {
        format!("{n:.0}")
    } else {
        format!("{n}")
    }
}

struct Params<'a> {
    action: ComputerAction,
    values: &'a Map<String, Value>,
}

impl<'a> Params<'a> {
    fn text(&self, key: &str) -> Option<String> {
        match self.values.get(key)? {
            Value::String(s) => Some(s.clone()),
            Value::Number(n) => {
                if let Some(i) = n.as_i64() {
                    Some(i.to_string())
                } else if let Some(u) = n.as_u64() {
                    Some(u.to_string())
                } else {
                    n.as_f64().map(format_swift_double)
                }
            }
            Value::Bool(b) => Some(b.to_string()),
            _ => None,
        }
    }

    fn number(&self, key: &str) -> Option<f64> {
        match self.values.get(key)? {
            Value::Number(n) => n.as_f64(),
            Value::String(s) => s.trim().parse::<f64>().ok(),
            Value::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
            _ => None,
        }
    }

    fn word(&self, key: &str) -> Option<String> {
        let t = self.text(key)?;
        let trimmed = t.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    }

    fn int(&self, key: &str) -> Option<i64> {
        let n = self.number(key)?;
        if n.is_nan() {
            return None;
        }
        let r = n.round();
        if r >= (i64::MAX as f64) {
            Some(i64::MAX)
        } else if r <= (i64::MIN as f64) {
            Some(i64::MIN)
        } else {
            Some(r as i64)
        }
    }

    fn bool(&self, key: &str) -> Option<bool> {
        match self.values.get(key)? {
            Value::Bool(b) => Some(*b),
            Value::Number(n) => n.as_f64().map(|v| v != 0.0),
            Value::String(s) => match s.trim().to_lowercase().as_str() {
                "true" | "yes" | "1" => Some(true),
                "false" | "no" | "0" => Some(false),
                _ => None,
            },
            _ => None,
        }
    }

    fn needed(&self, key: &str, what: &str) -> Result<String, ComputerError> {
        match (self.text(key), self.word(key)) {
            (Some(s), Some(_)) => Ok(s),
            _ => Err(ComputerError::invalid(format!(
                "{} needs {what}.",
                self.action.as_wire()
            ))),
        }
    }

    fn app(&self) -> Result<String, ComputerError> {
        self.word("app").ok_or_else(|| {
            ComputerError::invalid("Give app: the name, bundle id or pid of a running app.")
        })
    }

    fn point(&self, x_key: &str, y_key: &str) -> Result<ImagePoint, ComputerError> {
        let x = self.number(x_key);
        let y = self.number(y_key);
        match (x, y) {
            (Some(x), Some(y)) if x.is_finite() && y.is_finite() => Ok(ImagePoint { x, y }),
            _ => Err(ComputerError::invalid(format!(
                "Missing {x_key}/{y_key}. Coordinates are pixels in the latest screenshot."
            ))),
        }
    }

    fn distance(&self, key: &str) -> i32 {
        clamp_scroll_delta(self.int(key).unwrap_or(0))
    }

    fn timeout(&self) -> f64 {
        clamp_timeout_secs(self.number("timeoutSeconds").unwrap_or(TIMEOUT_DEFAULT_SECS))
    }

    fn element(&self) -> Result<ElementRef, ComputerError> {
        if let Some(id) = self.word("element") {
            return Ok(ElementRef::Id(id));
        }
        if let Some(query) = self.word("query") {
            return Ok(ElementRef::Query {
                query,
                role: self.word("role"),
                window: self.int("window"),
            });
        }
        Err(ComputerError::invalid(
            "Give element (an id from ui_tree, like w0.3.1) or query (text on the element, like \"Save\").",
        ))
    }
}
