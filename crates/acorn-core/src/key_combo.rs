use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Exact port of `AcornComputer/KeyCombo.swift`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub struct Modifiers(pub u32);

impl Modifiers {
    pub const EMPTY: Self = Self(0);
    pub const COMMAND: Self = Self(1);
    pub const SHIFT: Self = Self(2);
    pub const OPTION: Self = Self(4);
    pub const CONTROL: Self = Self(8);
    pub const FUNCTION: Self = Self(16);

    pub fn contains(self, other: Self) -> bool {
        (self.0 & other.0) == other.0
    }

    pub fn insert(&mut self, other: Self) {
        self.0 |= other.0;
    }

    pub fn union(self, other: Self) -> Self {
        Self(self.0 | other.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SpecialKey {
    Enter,
    Tab,
    Space,
    Delete,
    ForwardDelete,
    Escape,
    Up,
    Down,
    Left,
    Right,
    Home,
    End,
    PageUp,
    PageDown,
    F1,
    F2,
    F3,
    F4,
    F5,
    F6,
    F7,
    F8,
    F9,
    F10,
    F11,
    F12,
    F13,
    F14,
    F15,
    F16,
    F17,
    F18,
    F19,
    F20,
    CapsLock,
    Help,
}

impl SpecialKey {
    pub fn key_code(self) -> u16 {
        match self {
            Self::Enter => 36,
            Self::Tab => 48,
            Self::Space => 49,
            Self::Delete => 51,
            Self::Escape => 53,
            Self::ForwardDelete => 117,
            Self::Home => 115,
            Self::End => 119,
            Self::PageUp => 116,
            Self::PageDown => 121,
            Self::Left => 123,
            Self::Right => 124,
            Self::Down => 125,
            Self::Up => 126,
            Self::F1 => 122,
            Self::F2 => 120,
            Self::F3 => 99,
            Self::F4 => 118,
            Self::F5 => 96,
            Self::F6 => 97,
            Self::F7 => 98,
            Self::F8 => 100,
            Self::F9 => 101,
            Self::F10 => 109,
            Self::F11 => 103,
            Self::F12 => 111,
            Self::F13 => 105,
            Self::F14 => 107,
            Self::F15 => 113,
            Self::F16 => 106,
            Self::F17 => 64,
            Self::F18 => 79,
            Self::F19 => 80,
            Self::F20 => 90,
            Self::CapsLock => 57,
            Self::Help => 114,
        }
    }

    pub fn implies_function_flag(self) -> bool {
        matches!(
            self,
            Self::Up
                | Self::Down
                | Self::Left
                | Self::Right
                | Self::Home
                | Self::End
                | Self::PageUp
                | Self::PageDown
                | Self::ForwardDelete
                | Self::Help
                | Self::F1
                | Self::F2
                | Self::F3
                | Self::F4
                | Self::F5
                | Self::F6
                | Self::F7
                | Self::F8
                | Self::F9
                | Self::F10
                | Self::F11
                | Self::F12
                | Self::F13
                | Self::F14
                | Self::F15
                | Self::F16
                | Self::F17
                | Self::F18
                | Self::F19
                | Self::F20
        )
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Enter => "↩",
            Self::Tab => "⇥",
            Self::Space => "Space",
            Self::Delete => "⌫",
            Self::ForwardDelete => "⌦",
            Self::Escape => "Esc",
            Self::Up => "↑",
            Self::Down => "↓",
            Self::Left => "←",
            Self::Right => "→",
            Self::Home => "Home",
            Self::End => "End",
            Self::PageUp => "Page Up",
            Self::PageDown => "Page Down",
            Self::F1 => "F1",
            Self::F2 => "F2",
            Self::F3 => "F3",
            Self::F4 => "F4",
            Self::F5 => "F5",
            Self::F6 => "F6",
            Self::F7 => "F7",
            Self::F8 => "F8",
            Self::F9 => "F9",
            Self::F10 => "F10",
            Self::F11 => "F11",
            Self::F12 => "F12",
            Self::F13 => "F13",
            Self::F14 => "F14",
            Self::F15 => "F15",
            Self::F16 => "F16",
            Self::F17 => "F17",
            Self::F18 => "F18",
            Self::F19 => "F19",
            Self::F20 => "F20",
            Self::CapsLock => "CAPSLOCK",
            Self::Help => "HELP",
        }
    }

    /// X11 / xdotool keysym name for Linux execution.
    pub fn x11_keysym(self) -> &'static str {
        match self {
            Self::Enter => "Return",
            Self::Tab => "Tab",
            Self::Space => "space",
            Self::Delete => "BackSpace",
            Self::ForwardDelete => "Delete",
            Self::Escape => "Escape",
            Self::Up => "Up",
            Self::Down => "Down",
            Self::Left => "Left",
            Self::Right => "Right",
            Self::Home => "Home",
            Self::End => "End",
            Self::PageUp => "Page_Up",
            Self::PageDown => "Page_Down",
            Self::F1 => "F1",
            Self::F2 => "F2",
            Self::F3 => "F3",
            Self::F4 => "F4",
            Self::F5 => "F5",
            Self::F6 => "F6",
            Self::F7 => "F7",
            Self::F8 => "F8",
            Self::F9 => "F9",
            Self::F10 => "F10",
            Self::F11 => "F11",
            Self::F12 => "F12",
            Self::F13 => "F13",
            Self::F14 => "F14",
            Self::F15 => "F15",
            Self::F16 => "F16",
            Self::F17 => "F17",
            Self::F18 => "F18",
            Self::F19 => "F19",
            Self::F20 => "F20",
            Self::CapsLock => "Caps_Lock",
            Self::Help => "Help",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Key {
    Special(SpecialKey),
    Character(char),
}

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum KeyParseError {
    #[error("No keys were given.")]
    Empty,
    #[error("Unknown key \"{0}\". Use names like enter, esc, tab, space, delete, up, down, left, right, home, end, pageup, pagedown, f1–f20, or a single character, joined with + (for example cmd+shift+t).")]
    UnknownKey(String),
    #[error("\"{0}\" has modifiers but no key (for example cmd+c).")]
    OnlyModifiers(String),
}

impl KeyParseError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::Empty => "empty",
            Self::UnknownKey(_) => "unknown_key",
            Self::OnlyModifiers(_) => "only_modifiers",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct KeyCombo {
    pub key: Key,
    pub modifiers: Modifiers,
}

impl KeyCombo {
    pub fn new(key: Key, modifiers: Modifiers) -> Self {
        Self { key, modifiers }
    }

    pub fn parse_sequence(text: &str) -> Result<Vec<Self>, KeyParseError> {
        let parts: Vec<&str> = text
            .split(|c| c == ' ' || c == '\n' || c == '\t')
            .filter(|s| !s.is_empty())
            .collect();
        if parts.is_empty() {
            return Err(KeyParseError::Empty);
        }
        parts.into_iter().map(Self::parse).collect()
    }

    pub fn parse(text: &str) -> Result<Self, KeyParseError> {
        let raw = text.trim();
        if raw.is_empty() {
            return Err(KeyParseError::Empty);
        }

        let tokens: Vec<String> = if raw == "+" {
            vec!["+".to_string()]
        } else if let Some(prefix) = raw.strip_suffix("++") {
            let mut v: Vec<String> = prefix
                .split('+')
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect();
            v.push("+".to_string());
            v
        } else if raw.contains('+') {
            raw.split('+').map(str::to_string).collect()
        } else if raw.chars().count() > 2 && raw.contains('-') && !raw.ends_with('-') {
            let dash_parts: Vec<&str> = raw.split('-').collect();
            let all_mods = dash_parts[..dash_parts.len() - 1]
                .iter()
                .all(|p| modifier_from_name(&p.to_lowercase()).is_some());
            if all_mods {
                dash_parts.into_iter().map(str::to_string).collect()
            } else {
                vec![raw.to_string()]
            }
        } else {
            vec![raw.to_string()]
        };

        let tokens: Vec<String> = tokens.into_iter().map(|t| t.trim().to_string()).collect();
        if tokens.iter().any(String::is_empty) {
            return Err(KeyParseError::UnknownKey(raw.to_string()));
        }

        let mut modifiers = Modifiers::EMPTY;
        let mut key: Option<Key> = None;

        for (i, token) in tokens.iter().enumerate() {
            let lower = token.to_lowercase();
            let is_last = i == tokens.len() - 1;
            if let Some(m) = modifier_from_name(&lower) {
                if is_last {
                    return Err(KeyParseError::OnlyModifiers(raw.to_string()));
                }
                modifiers.insert(m);
                continue;
            }
            if !is_last {
                return Err(KeyParseError::UnknownKey(token.clone()));
            }
            if let Some(k) = key_from_name(&lower) {
                key = Some(k);
            } else {
                let mut chars = token.chars();
                if let (Some(c), None) = (chars.next(), chars.next()) {
                    let norm = if c.is_alphabetic() {
                        c.to_lowercase().next().unwrap_or(c)
                    } else {
                        c
                    };
                    key = Some(Key::Character(norm));
                } else {
                    return Err(KeyParseError::UnknownKey(token.clone()));
                }
            }
        }

        match key {
            Some(k) => Ok(Self { key: k, modifiers }),
            None => Err(KeyParseError::OnlyModifiers(raw.to_string())),
        }
    }

    pub fn resolved(&self) -> Option<(u16, Modifiers)> {
        match self.key {
            Key::Special(sp) => {
                let mut m = self.modifiers;
                if sp.implies_function_flag() {
                    m.insert(Modifiers::FUNCTION);
                }
                Some((sp.key_code(), m))
            }
            Key::Character(c) => {
                if let Some(code) = ansi_key_code(c) {
                    return Some((code, self.modifiers));
                }
                if let Some(base) = ansi_shifted(c) {
                    if let Some(code) = ansi_key_code(base) {
                        return Some((code, self.modifiers.union(Modifiers::SHIFT)));
                    }
                }
                None
            }
        }
    }

    pub fn description(&self) -> String {
        let mut s = String::new();
        if self.modifiers.contains(Modifiers::CONTROL) {
            s.push('⌃');
        }
        if self.modifiers.contains(Modifiers::OPTION) {
            s.push('⌥');
        }
        if self.modifiers.contains(Modifiers::SHIFT) {
            s.push('⇧');
        }
        if self.modifiers.contains(Modifiers::COMMAND) {
            s.push('⌘');
        }
        if self.modifiers.contains(Modifiers::FUNCTION) {
            s.push_str("fn ");
        }
        match self.key {
            Key::Special(sp) => s.push_str(sp.label()),
            Key::Character(c) => s.push_str(&c.to_uppercase().to_string()),
        }
        s
    }

    /// Formats a combo for `xdotool key`.
    pub fn to_xdotool(&self) -> String {
        let mut parts = Vec::new();
        if self.modifiers.contains(Modifiers::CONTROL) {
            parts.push("ctrl".to_string());
        }
        if self.modifiers.contains(Modifiers::OPTION) {
            parts.push("alt".to_string());
        }
        if self.modifiers.contains(Modifiers::SHIFT) {
            parts.push("shift".to_string());
        }
        if self.modifiers.contains(Modifiers::COMMAND) {
            parts.push("super".to_string());
        }
        match self.key {
            Key::Special(sp) => parts.push(sp.x11_keysym().to_string()),
            Key::Character(c) => parts.push(char_to_x11_keysym(c)),
        }
        parts.join("+")
    }
}

fn modifier_from_name(name: &str) -> Option<Modifiers> {
    match name {
        "cmd" | "command" | "⌘" | "meta" | "super" | "win" => Some(Modifiers::COMMAND),
        "shift" | "⇧" => Some(Modifiers::SHIFT),
        "alt" | "opt" | "option" | "⌥" => Some(Modifiers::OPTION),
        "ctrl" | "control" | "⌃" => Some(Modifiers::CONTROL),
        "fn" | "function" => Some(Modifiers::FUNCTION),
        _ => None,
    }
}

fn key_from_name(name: &str) -> Option<Key> {
    let sp = match name {
        "enter" | "return" | "↩" | "⏎" => SpecialKey::Enter,
        "tab" | "⇥" => SpecialKey::Tab,
        "space" | "spacebar" => SpecialKey::Space,
        "backspace" | "delete" | "del" | "⌫" => SpecialKey::Delete,
        "forwarddelete" | "fwddelete" | "⌦" => SpecialKey::ForwardDelete,
        "esc" | "escape" | "⎋" => SpecialKey::Escape,
        "up" | "arrowup" | "uparrow" | "↑" => SpecialKey::Up,
        "down" | "arrowdown" | "downarrow" | "↓" => SpecialKey::Down,
        "left" | "arrowleft" | "leftarrow" | "←" => SpecialKey::Left,
        "right" | "arrowright" | "rightarrow" | "→" => SpecialKey::Right,
        "home" => SpecialKey::Home,
        "end" => SpecialKey::End,
        "pageup" | "pgup" => SpecialKey::PageUp,
        "pagedown" | "pgdn" => SpecialKey::PageDown,
        "capslock" => SpecialKey::CapsLock,
        "help" => SpecialKey::Help,
        "f1" => SpecialKey::F1,
        "f2" => SpecialKey::F2,
        "f3" => SpecialKey::F3,
        "f4" => SpecialKey::F4,
        "f5" => SpecialKey::F5,
        "f6" => SpecialKey::F6,
        "f7" => SpecialKey::F7,
        "f8" => SpecialKey::F8,
        "f9" => SpecialKey::F9,
        "f10" => SpecialKey::F10,
        "f11" => SpecialKey::F11,
        "f12" => SpecialKey::F12,
        "f13" => SpecialKey::F13,
        "f14" => SpecialKey::F14,
        "f15" => SpecialKey::F15,
        "f16" => SpecialKey::F16,
        "f17" => SpecialKey::F17,
        "f18" => SpecialKey::F18,
            "f19" => SpecialKey::F19,
        "f20" => SpecialKey::F20,
        "plus" => return Some(Key::Character('+')),
        "minus" => return Some(Key::Character('-')),
        "comma" => return Some(Key::Character(',')),
        "period" | "dot" => return Some(Key::Character('.')),
        "slash" => return Some(Key::Character('/')),
        "backslash" => return Some(Key::Character('\\')),
        "semicolon" => return Some(Key::Character(';')),
        "quote" | "apostrophe" => return Some(Key::Character('\'')),
        "backtick" | "grave" => return Some(Key::Character('`')),
        "equal" | "equals" => return Some(Key::Character('=')),
        "bracketleft" => return Some(Key::Character('[')),
        "bracketright" => return Some(Key::Character(']')),
        _ => return None,
    };
    Some(Key::Special(sp))
}

fn ansi_key_code(c: char) -> Option<u16> {
    Some(match c {
        'a' => 0,
        's' => 1,
        'd' => 2,
        'f' => 3,
        'h' => 4,
        'g' => 5,
        'z' => 6,
        'x' => 7,
        'c' => 8,
        'v' => 9,
        'b' => 11,
        'q' => 12,
        'w' => 13,
        'e' => 14,
        'r' => 15,
        'y' => 16,
        't' => 17,
        '1' => 18,
        '2' => 19,
        '3' => 20,
        '4' => 21,
        '6' => 22,
        '5' => 23,
        '=' => 24,
        '9' => 25,
        '7' => 26,
        '-' => 27,
        '8' => 28,
        '0' => 29,
        ']' => 30,
        'o' => 31,
        'u' => 32,
        '[' => 33,
        'i' => 34,
        'p' => 35,
        'l' => 37,
        'j' => 38,
        '\'' => 39,
        'k' => 40,
        ';' => 41,
        '\\' => 42,
        ',' => 43,
        '/' => 44,
        'n' => 45,
        'm' => 46,
        '.' => 47,
        '`' => 50,
        _ => return None,
    })
}

fn ansi_shifted(c: char) -> Option<char> {
    Some(match c {
        '!' => '1',
        '@' => '2',
        '#' => '3',
        '$' => '4',
        '%' => '5',
        '^' => '6',
        '&' => '7',
        '*' => '8',
        '(' => '9',
        ')' => '0',
        '_' => '-',
        '+' => '=',
        '{' => '[',
        '}' => ']',
        '|' => '\\',
        ':' => ';',
        '"' => '\'',
        '<' => ',',
        '>' => '.',
        '?' => '/',
        '~' => '`',
        _ => return None,
    })
}

fn char_to_x11_keysym(c: char) -> String {
    match c {
        '+' => "plus".to_string(),
        '-' => "minus".to_string(),
        ',' => "comma".to_string(),
        '.' => "period".to_string(),
        '/' => "slash".to_string(),
        '\\' => "backslash".to_string(),
        ';' => "semicolon".to_string(),
        '\'' => "apostrophe".to_string(),
        '`' => "grave".to_string(),
        '=' => "equal".to_string(),
        '[' => "bracketleft".to_string(),
        ']' => "bracketright".to_string(),
        _ => c.to_string(),
    }
}
