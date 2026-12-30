//! Formal verification contracts for `acorn-core`.
//!
//! Run with `cargo kani -p acorn-core` (or `podman build -f verification/Dockerfile.kani -t acorn-kani . && podman run --rm acorn-kani`).
//! The invariants are also sampled (not proven) by `proptest` suites in `tests/core_tests.rs`.

#[cfg(kani)]
mod kani_proofs {
    use crate::computer_command::{
        clamp_click_count, clamp_scroll_delta, clamp_timeout_secs, clamp_ui_tree_bounds,
        validate_type_len, validate_write_len, ComputerAction, ComputerErrorCode,
        SCROLL_LIMIT, TIMEOUT_MAX_SECS, TIMEOUT_MIN_SECS, TYPE_LIMIT, WRITE_LIMIT,
    };
    use crate::computer_safety::{log_evictions_before_push, ComputerSafety, MAX_LOG_ENTRIES, STOP_COOLDOWN_MS};
    use crate::screen_geometry::{bounded_image_dimension, clamp_finite, map_axis};

    fn any_action() -> ComputerAction {
        let idx: usize = kani::any();
        kani::assume(idx < ComputerAction::ALL.len());
        ComputerAction::ALL[idx]
    }

    #[kani::proof]
    fn verify_safety_kill_switch_never_bypassed() {
        let action = any_action();
        let now: u64 = kani::any();
        let target_pid: Option<u32> = kani::any();
        let safety = ComputerSafety::new(false, Some(1000));
        assert_eq!(
            safety.check_gate(action, target_pid, now),
            Err(ComputerErrorCode::Disabled)
        );
    }

    #[kani::proof]
    fn verify_safety_cooldown_blocks_until_expiry() {
        let action = any_action();
        let stop_at: u64 = kani::any();
        let delta: u64 = kani::any();
        kani::assume(stop_at < u64::MAX - STOP_COOLDOWN_MS);
        kani::assume(delta < STOP_COOLDOWN_MS);

        let mut safety = ComputerSafety::new(true, Some(1000));
        let _ = safety.stop_all(stop_at);
        assert_eq!(
            safety.check_gate(action, None, stop_at + delta),
            Err(ComputerErrorCode::Stopped)
        );
    }

    #[kani::proof]
    fn verify_safety_self_pid_always_refused() {
        let action = any_action();
        let own_pid: u32 = kani::any();
        let now: u64 = kani::any();
        let safety = ComputerSafety::new(true, Some(own_pid));
        assert_eq!(
            safety.check_gate(action, Some(own_pid), now),
            Err(ComputerErrorCode::ActionNotAllowed)
        );
    }

    #[kani::proof]
    fn verify_safety_log_bounded_300() {
        assert_eq!(MAX_LOG_ENTRIES, 300);
        let capacity: usize = kani::any();
        let len: usize = kani::any();
        kani::assume(capacity > 0);

        // One append is the induction step. A new log starts empty.
        let evictions = log_evictions_before_push(len, capacity);
        assert!(evictions <= len);
        let retained = len - evictions;
        assert!(retained < capacity);
        assert!(retained + 1 <= capacity);
        if len < capacity {
            assert_eq!(evictions, 0);
        }
    }

    #[kani::proof]
    fn verify_rounded_screen_dimensions_bounded() {
        let rounded: u32 = kani::any();
        let native: u32 = kani::any();
        let limit: u32 = kani::any();
        kani::assume(native > 0 && limit > 0);

        let result = bounded_image_dimension(rounded, native, limit);
        assert!(result >= 1 && result <= native && result <= limit);
    }

    #[kani::proof]
    fn verify_screen_axis_clamp_bounded() {
        let value: f64 = kani::any();
        let lo: f64 = kani::any();
        let hi: f64 = kani::any();
        kani::assume(lo.is_finite() && hi.is_finite() && lo <= hi);

        let result = clamp_finite(value, lo, hi);
        assert!(result.is_finite() && result >= lo && result <= hi);
        if !value.is_finite() {
            assert_eq!(result, lo);
        }
    }

    #[kani::proof]
    fn verify_screen_point_map_axis_bounded() {
        let image_point: f64 = kani::any();
        let scale: f64 = kani::any();
        let origin: f64 = kani::any();
        let upper: f64 = kani::any();
        kani::assume(scale.is_finite() && scale > 0.0 && scale <= 16_000.0);
        kani::assume(origin.is_finite() && origin >= -32_000.0 && origin <= 32_000.0);
        kani::assume(upper.is_finite() && upper >= origin && upper <= 48_000.0);

        let result = map_axis(image_point, scale, origin, upper);
        assert!(result.is_finite() && result >= origin && result <= upper);
        if !image_point.is_finite() {
            assert_eq!(result, origin);
        }
    }

    #[kani::proof]
    fn verify_command_limits_enforced() {
        let raw_count: i64 = kani::any();
        let count = clamp_click_count(raw_count);
        assert!((1..=3).contains(&count));

        let raw_timeout: f64 = kani::any();
        let timeout = clamp_timeout_secs(raw_timeout);
        assert!(timeout.is_finite() && timeout >= TIMEOUT_MIN_SECS && timeout <= TIMEOUT_MAX_SECS);

        let raw_scroll: i64 = kani::any();
        let scroll = clamp_scroll_delta(raw_scroll);
        assert!((-SCROLL_LIMIT..=SCROLL_LIMIT).contains(&scroll));

        let type_len: usize = kani::any();
        if type_len > TYPE_LIMIT {
            assert_eq!(validate_type_len(type_len), Err(ComputerErrorCode::TooLarge));
        } else {
            assert!(validate_type_len(type_len).is_ok());
        }

        let write_len: usize = kani::any();
        if write_len > WRITE_LIMIT {
            assert_eq!(validate_write_len(write_len), Err(ComputerErrorCode::TooLarge));
        } else {
            assert!(validate_write_len(write_len).is_ok());
        }

        let raw_depth: i64 = kani::any();
        let raw_nodes: i64 = kani::any();
        let (depth, nodes) = clamp_ui_tree_bounds(raw_depth, raw_nodes);
        assert!((1..=60).contains(&depth));
        assert!((10..=3000).contains(&nodes));
    }
}
