use serde::{Deserialize, Serialize};

/// Exact port of `AcornTangram/TangramShapes.swift` and `TangramColor` in `TangramDrawing.swift`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TangramColor {
    pub r: f64,
    pub g: f64,
    pub b: f64,
}

impl TangramColor {
    pub const DEEP: Self = Self {
        r: 0.12,
        g: 0.08,
        b: 0.09,
    };
    pub const WHITE: Self = Self {
        r: 1.0,
        g: 1.0,
        b: 1.0,
    };

    pub const fn new(r: f64, g: f64, b: f64) -> Self {
        Self { r, g, b }
    }

    pub fn from_hex(hex: &str) -> Option<Self> {
        let s = hex.trim().trim_start_matches('#');
        if s.len() != 6 {
            return None;
        }
        let v = u32::from_str_radix(s, 16).ok()?;
        Some(Self::new(
            ((v >> 16) & 255) as f64 / 255.0,
            ((v >> 8) & 255) as f64 / 255.0,
            (v & 255) as f64 / 255.0,
        ))
    }

    pub fn to_hex(self) -> String {
        fn part(v: f64) -> u8 {
            (v.clamp(0.0, 1.0) * 255.0).round() as u8
        }
        format!("#{:02X}{:02X}{:02X}", part(self.r), part(self.g), part(self.b))
    }

    pub fn mixed(self, other: Self, m: f64) -> Self {
        Self::new(
            self.r + (other.r - self.r) * m,
            self.g + (other.g - self.g) * m,
            self.b + (other.b - self.b) * m,
        )
    }

    pub fn compute_shades(colors: &[Self]) -> [Self; 7] {
        let fallback = Self::new(0.6, 0.6, 0.6);
        let a = colors.first().copied().unwrap_or(fallback);
        let b = colors.get(1).copied().unwrap_or(fallback);
        let d = colors.get(2).copied().unwrap_or(fallback);
        [
            a,
            b,
            d,
            b.mixed(Self::DEEP, 0.2),
            d.mixed(Self::WHITE, 0.35),
            a.mixed(d, 0.5),
            a.mixed(b, 0.5),
        ]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TangramState {
    Idle,
    Thinking,
    Reading,
    Writing,
    Computer,
    Waiting,
    Done,
    Error,
    Asleep,
    Listening,
    Speaking,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TangramShape {
    Fox,
    Owl,
    Cat,
    Rabbit,
    Dog,
    Fish,
    Whale,
    Bird,
    Rocket,
    Boat,
    House,
    Acorn,
    Mug,
    Scholar,
    Crown,
    Gem,
}

impl TangramShape {
    pub const ALL: [Self; 16] = [
        Self::Fox,
        Self::Owl,
        Self::Cat,
        Self::Rabbit,
        Self::Dog,
        Self::Fish,
        Self::Whale,
        Self::Bird,
        Self::Rocket,
        Self::Boat,
        Self::House,
        Self::Acorn,
        Self::Mug,
        Self::Scholar,
        Self::Crown,
        Self::Gem,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Fox => "fox",
            Self::Owl => "owl",
            Self::Cat => "cat",
            Self::Rabbit => "rabbit",
            Self::Dog => "dog",
            Self::Fish => "fish",
            Self::Whale => "whale",
            Self::Bird => "bird",
            Self::Rocket => "rocket",
            Self::Boat => "boat",
            Self::House => "house",
            Self::Acorn => "acorn",
            Self::Mug => "mug",
            Self::Scholar => "scholar",
            Self::Crown => "crown",
            Self::Gem => "gem",
        }
    }

    /// `"boot"` maps to `Acorn` for backwards compatibility (Acorn 2026-12-24).
    pub fn from_named(name: &str) -> Option<Self> {
        let normalized = if name == "boot" { "acorn" } else { name };
        Self::ALL.into_iter().find(|s| s.as_str() == normalized)
    }

    pub fn from_seed(seed: i64) -> Self {
        let idx = (seed.unsigned_abs() as usize) % Self::ALL.len();
        Self::ALL[idx]
    }
}
