/// Exact port of `AcornWire/CodeFence.swift` and `internal/pages/blocks.go`'s `fence`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CodeFence {
    pub marks: String,
    pub info: String,
}

impl CodeFence {
    pub fn parse(line: &str) -> Option<Self> {
        let text = line.trim();
        let fence_char = if text.starts_with("```") {
            '`'
        } else if text.starts_with("~~~") {
            '~'
        } else {
            return None;
        };
        let marks_len = text.chars().take_while(|&c| c == fence_char).count();
        let marks = text[..marks_len].to_string();
        let info = text[marks_len..].trim().to_string();
        // "```ls -la```" on one line is inline code, not a fenced block.
        if fence_char == '`' && info.contains('`') {
            return None;
        }
        Some(Self { marks, info })
    }

    /// Only the matching fence char, at least as long as the opening marks, closes a block.
    pub fn closes(&self, line: &str) -> bool {
        let text = line.trim();
        let Some(first) = self.marks.chars().next() else {
            return false;
        };
        text.starts_with(&self.marks) && text.chars().all(|c| c == first)
    }
}
