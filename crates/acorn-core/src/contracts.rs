//! Formal verification contracts for `acorn-core`.
//!
//! Run with `cargo kani -p acorn-core` (or `podman build -f verification/Dockerfile.kani -t acorn-kani . && podman run --rm acorn-kani`).
//! The invariants are also sampled (not proven) by `proptest` suites in `tests/core_tests.rs`.

#[cfg(kani)]
mod kani_proofs {
    use crate::computer_command::{
        clamp_click_count, clamp_scroll_delta, clamp_timeout_secs, clamp_ui_tree_bounds,
        validate_type_len, validate_write_len, ComputerAction, ComputerCommand, ComputerErrorCode,
        SCROLL_LIMIT, TIMEOUT_MAX_SECS, TIMEOUT_MIN_SECS, TYPE_LIMIT, WRITE_LIMIT,
    };
    use crate::computer_safety::{ComputerSafety, MAX_LOG_ENTRIES, STOP_COOLDOWN_MS};
    use crate::screen_geometry::ScreenGeometry;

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
    #[kani::unwind(20)]
    fn verify_safety_log_bounded_300() {
        assert_eq!(MAX_LOG_ENTRIES, 300);
        let cap: usize = kani::any();
        kani::assume((1..=4).contains(&cap));
        let mut safety = ComputerSafety::new(true, None).with_max_log_entries(cap);
        for i in 0..(cap + 2) {
            let _ = safety.begin(
                &ComputerCommand::Screenshot,
                ComputerAction::Screenshot,
                "bot",
                "Bot",
                None,
                i as u64,
            );
            assert!(safety.log().len() <= cap);
        }
    }

    #[kani::proof]
    fn verify_screen_geometry_clamped_in_bounds() {
        let width: f64 = kani::any();
        let height: f64 = kani::any();
        let origin_x: f64 = kani::any();
        let origin_y: f64 = kani::any();
        let scale: f64 = kani::any();
        let ix: f64 = kani::any();
        let iy: f64 = kani::any();

        kani::assume(width.is_finite() && width >= 1.0 && width <= 16_000.0);
        kani::assume(height.is_finite() && height >= 1.0 && height <= 16_000.0);
        kani::assume(origin_x.is_finite() && origin_x >= -32_000.0 && origin_x <= 32_000.0);
        kani::assume(origin_y.is_finite() && origin_y >= -32_000.0 && origin_y <= 32_000.0);
        kani::assume(scale.is_finite() && scale >= 0.5 && scale <= 4.0);

        let g = ScreenGeometry::new(origin_x, origin_y, width, height, scale);
        let (iw, ih) = g.image_size();
        assert!(iw >= 1 && ih >= 1);
        assert!(iw <= g.max_long_edge && ih <= g.max_long_edge);

        let (px, py) = g.screen_point(ix, iy);
        assert!(px >= origin_x && px <= (origin_x + width - 1.0).max(origin_x));
        assert!(py >= origin_y && py <= (origin_y + height - 1.0).max(origin_y));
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
