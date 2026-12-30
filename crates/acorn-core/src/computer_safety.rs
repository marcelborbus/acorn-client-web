use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

use crate::computer_command::{
    push_u64_dec, ComputerAction, ComputerCommand, ComputerError, ComputerErrorCode,
};

pub const STOP_COOLDOWN_MS: u64 = 30_000;
pub const MAX_LOG_ENTRIES: usize = 300;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputerCapabilities {
    pub enabled: bool,
    pub screen: bool,
    pub accessibility: bool,
    pub shell: bool,
    pub apple_script: bool,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ComputerLogOutcome {
    Running,
    Succeeded,
    Failed { message: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputerLogEntry {
    pub id: u64,
    pub timestamp_ms: u64,
    pub bot_id: String,
    pub bot_name: String,
    pub action: String,
    /// Security invariant: NEVER contains typed or filled-in text.
    pub summary: String,
    pub outcome: ComputerLogOutcome,
    pub duration_ms: Option<u64>,
}

/// Deterministic, clock-injected port of `AcornComputer/ComputerSafety.swift`.
/// Clock injection allows both Kani proofs and unit tests to verify cooldowns deterministically.
#[derive(Debug, Clone)]
pub struct ComputerSafety {
    pub is_enabled: bool,
    allowed_mask: u32,
    pub own_pid: Option<u32>,
    max_log_entries: usize,
    stopped_until_ms: Option<u64>,
    running_count: u64,
    recent_bots: Vec<String>,
    log: VecDeque<ComputerLogEntry>,
    next_id: u64,
}

/// Number of oldest entries to remove before appending to a bounded log.
/// The configured capacity is always at least one.
pub(crate) fn log_evictions_before_push(len: usize, capacity: usize) -> usize {
    len.saturating_sub(capacity - 1)
}

impl ComputerSafety {
    pub fn new(is_enabled: bool, own_pid: Option<u32>) -> Self {
        let mut allowed_mask: u32 = 0;
        for a in ComputerAction::ALL {
            if *a != ComputerAction::Applescript {
                allowed_mask |= 1u32 << a.index();
            }
        }
        Self {
            is_enabled,
            allowed_mask,
            own_pid,
            max_log_entries: MAX_LOG_ENTRIES,
            stopped_until_ms: None,
            running_count: 0,
            recent_bots: Vec::new(),
            log: VecDeque::new(),
            next_id: 1,
        }
    }

    pub fn with_max_log_entries(mut self, max: usize) -> Self {
        self.max_log_entries = max.max(1);
        self
    }

    pub fn allowed_action_names(&self) -> Vec<String> {
        let mut names = Vec::new();
        for a in ComputerAction::ALL {
            if self.is_action_allowed(*a) {
                names.push(a.as_wire().to_string());
            }
        }
        names.sort();
        names
    }

    pub fn is_stopped(&self, now_ms: u64) -> bool {
        matches!(self.stopped_until_ms, Some(until) if now_ms < until)
    }

    pub fn cooldown_remaining_ms(&self, now_ms: u64) -> u64 {
        match self.stopped_until_ms {
            Some(until) if now_ms < until => until - now_ms,
            _ => 0,
        }
    }

    pub fn running_count(&self) -> u64 {
        self.running_count
    }

    pub fn log(&self) -> &VecDeque<ComputerLogEntry> {
        &self.log
    }

    pub fn set_enabled(&mut self, enabled: bool) {
        self.is_enabled = enabled;
    }

    pub fn set_action_allowed(&mut self, action: ComputerAction, allowed: bool) {
        let bit = 1u32 << action.index();
        if allowed {
            self.allowed_mask |= bit;
        } else {
            self.allowed_mask &= !bit;
        }
    }

    pub fn is_action_allowed(&self, action: ComputerAction) -> bool {
        (self.allowed_mask & (1u32 << action.index())) != 0
    }

    /// Engages the emergency kill switch for `STOP_COOLDOWN_MS` (30 s) and returns the bots to cancel.
    pub fn stop_all(&mut self, now_ms: u64) -> Vec<String> {
        self.stopped_until_ms = Some(now_ms.saturating_add(STOP_COOLDOWN_MS));
        let mut bots = std::mem::take(&mut self.recent_bots);
        bots.sort();
        bots
    }

    pub fn resume(&mut self) {
        self.stopped_until_ms = None;
    }

    /// Pure zero-allocation safety gate checked before every action.
    /// Order: kill switch → cooldown → per-action allowlist → self-PID guard.
    pub fn check_gate(
        &self,
        action: ComputerAction,
        target_pid: Option<u32>,
        now_ms: u64,
    ) -> Result<(), ComputerErrorCode> {
        if !self.is_enabled {
            return Err(ComputerErrorCode::Disabled);
        }
        if matches!(self.stopped_until_ms, Some(until) if now_ms < until) {
            return Err(ComputerErrorCode::Stopped);
        }
        if !self.is_action_allowed(action) {
            return Err(ComputerErrorCode::ActionNotAllowed);
        }
        if matches!((self.own_pid, target_pid), (Some(own), Some(target)) if own == target) {
            return Err(ComputerErrorCode::ActionNotAllowed);
        }
        Ok(())
    }

    /// Gatekeeper enforced before every single computer-use action.
    ///
    /// Contracts:
    /// 1. If `!self.is_enabled`, ALWAYS fails with `ComputerErrorCode::Disabled`.
    /// 2. If `now_ms < stopped_until_ms`, ALWAYS fails with `ComputerErrorCode::Stopped`.
    /// 3. If `!self.is_action_allowed(action)`, ALWAYS fails with `ComputerErrorCode::ActionNotAllowed`.
    /// 4. If `target_pid == self.own_pid` (when both are `Some`), ALWAYS fails with `ComputerErrorCode::ActionNotAllowed`.
    /// 5. `self.log.len() <= MAX_LOG_ENTRIES` always holds after return.
    pub fn begin(
        &mut self,
        cmd: &ComputerCommand,
        action: ComputerAction,
        bot_id: &str,
        bot_name: &str,
        target_pid: Option<u32>,
        now_ms: u64,
    ) -> Result<u64, ComputerError> {
        if let Err(code) = self.check_gate(action, target_pid, now_ms) {
            return Err(match code {
                ComputerErrorCode::Disabled => ComputerError::new(
                    ComputerErrorCode::Disabled,
                    "Computer use is turned off on this computer.",
                    Some("Turn on \"Let bots use this computer\" in Acorn's settings.".to_string()),
                ),
                ComputerErrorCode::Stopped => {
                    let until = self.stopped_until_ms.unwrap_or(now_ms);
                    let seconds = ((until.saturating_sub(now_ms)) + 999) / 1000;
                    let mut hint = String::with_capacity(96);
                    hint.push_str("Don't retry now (");
                    push_u64_dec(&mut hint, seconds);
                    hint.push_str(" s left). Ask the user before using the computer again.");
                    ComputerError::new(
                        ComputerErrorCode::Stopped,
                        "The user stopped computer use on this computer.",
                        Some(hint),
                    )
                }
                ComputerErrorCode::ActionNotAllowed => {
                    if !self.is_action_allowed(action) {
                        let mut msg = String::with_capacity(96);
                        msg.push_str("The user does not allow ");
                        msg.push_str(action.as_wire());
                        msg.push_str(" on this computer.");
                        ComputerError::new(ComputerErrorCode::ActionNotAllowed, msg, None)
                    } else {
                        ComputerError::new(
                            ComputerErrorCode::ActionNotAllowed,
                            "Bots may not target Acorn itself.",
                            Some("This protects approvals, limits, and safety controls.".to_string()),
                        )
                    }
                }
                other => ComputerError::new(other, "Action blocked by safety gate.", None),
            });
        }

        let id = self.next_id;
        self.next_id = self.next_id.saturating_add(1);
        let entry = ComputerLogEntry {
            id,
            timestamp_ms: now_ms,
            bot_id: bot_id.to_string(),
            bot_name: bot_name.to_string(),
            action: action.as_wire().to_string(),
            summary: cmd.summary(),
            outcome: ComputerLogOutcome::Running,
            duration_ms: None,
        };
        let evictions = log_evictions_before_push(self.log.len(), self.max_log_entries);
        drop(self.log.drain(..evictions));
        self.log.push_back(entry);
        self.running_count = self.running_count.saturating_add(1);
        if !self.recent_bots.iter().any(|b| b == bot_id) {
            self.recent_bots.push(bot_id.to_string());
        }
        Ok(id)
    }

    pub fn end(&mut self, id: u64, outcome: ComputerLogOutcome, now_ms: u64) {
        self.running_count = self.running_count.saturating_sub(1);
        if let Some(entry) = self.log.iter_mut().rev().find(|e| e.id == id) {
            entry.duration_ms = Some(now_ms.saturating_sub(entry.timestamp_ms));
            entry.outcome = outcome;
        }
    }
}
