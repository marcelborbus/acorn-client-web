use acorn_core::code_fence::CodeFence;
use acorn_core::computer_command::{
    AppWindow, ComputerAction, ComputerCommand, ComputerErrorCode, UIAction, WindowRef,
};
use acorn_core::computer_safety::{ComputerLogOutcome, ComputerSafety, MAX_LOG_ENTRIES, STOP_COOLDOWN_MS};
use acorn_core::key_combo::{KeyCombo, KeyParseError, Modifiers};
use acorn_core::proof::compute_server_proof;
use acorn_core::rfc3339::{format_rfc3339_ms, parse_rfc3339_ms};
use acorn_core::screen_geometry::ScreenGeometry;
use acorn_core::tangram::{TangramColor, TangramShape};
use proptest::prelude::*;
use serde_json::{json, Map};

fn map(val: serde_json::Value) -> Map<String, serde_json::Value> {
    val.as_object().cloned().unwrap_or_default()
}

#[test]
fn code_fence_matches_swift() {
    let f = CodeFence::parse("```rust").unwrap();
    assert_eq!(f.marks, "```");
    assert_eq!(f.info, "rust");
    assert!(f.closes("```"));
    assert!(f.closes("````"));
    assert!(!f.closes("``"));
    assert!(!f.closes("```rust"));
    assert!(CodeFence::parse("```ls -la```").is_none());
    let t = CodeFence::parse("  ~~~acorn  ").unwrap();
    assert_eq!(t.marks, "~~~");
    assert_eq!(t.info, "acorn");
    assert!(t.closes("~~~"));
    assert!(!t.closes("```"));
}

#[test]
fn rfc3339_matches_swift() {
    assert_eq!(parse_rfc3339_ms("1970-01-01T00:00:00Z"), Some(0));
    assert_eq!(
        format_rfc3339_ms(parse_rfc3339_ms("2026-12-18T09:00:00.123456789Z").unwrap()),
        "2026-12-18T09:00:00.123Z"
    );
    assert_eq!(
        parse_rfc3339_ms("2026-12-18T10:00:00+01:00"),
        parse_rfc3339_ms("2026-12-18T09:00:00Z")
    );
    assert!(parse_rfc3339_ms("2026-02-29T00:00:00Z").is_none());
    assert!(parse_rfc3339_ms("2024-02-29T00:00:00Z").is_some());
    assert!(parse_rfc3339_ms("2026-04-31T00:00:00Z").is_none());
}

#[test]
fn key_combo_matches_swift_tests() {
    let resolve = |s: &str| {
        let c = KeyCombo::parse(s).unwrap();
        let (code, mods) = c.resolved().unwrap();
        (code, mods.0)
    };
    assert_eq!(resolve("cmd+shift+t"), (17, Modifiers::COMMAND.0 | Modifiers::SHIFT.0));
    assert_eq!(resolve("Cmd+T"), (17, Modifiers::COMMAND.0));
    assert_eq!(resolve("enter"), (36, 0));
    assert_eq!(resolve("esc"), (53, 0));
    assert_eq!(resolve("up"), (126, Modifiers::FUNCTION.0));
    assert_eq!(resolve("cmd+left"), (123, Modifiers::COMMAND.0 | Modifiers::FUNCTION.0));
    assert_eq!(resolve("f5"), (96, Modifiers::FUNCTION.0));
    assert_eq!(resolve("F12"), (111, Modifiers::FUNCTION.0));
    assert_eq!(resolve("ctrl+alt+delete"), (51, Modifiers::CONTROL.0 | Modifiers::OPTION.0));
    assert_eq!(resolve("ctrl-c"), (8, Modifiers::CONTROL.0));
    assert_eq!(resolve("cmd+,"), (43, Modifiers::COMMAND.0));
    assert_eq!(resolve("cmd++"), (24, Modifiers::COMMAND.0 | Modifiers::SHIFT.0));
    assert_eq!(resolve("cmd+plus"), (24, Modifiers::COMMAND.0 | Modifiers::SHIFT.0));
    assert_eq!(resolve("option+shift+/"), (44, Modifiers::OPTION.0 | Modifiers::SHIFT.0));

    let seq = KeyCombo::parse_sequence("cmd+a  cmd+c\tenter").unwrap();
    let descs: Vec<_> = seq.iter().map(KeyCombo::description).collect();
    assert_eq!(descs, vec!["⌘A", "⌘C", "↩"]);

    assert!(matches!(KeyCombo::parse("cmd+shift"), Err(KeyParseError::OnlyModifiers(_))));
    assert!(matches!(KeyCombo::parse("cmd+foo"), Err(KeyParseError::UnknownKey(_))));
    assert!(matches!(KeyCombo::parseSequence_empty(), true));
    let msg = KeyParseError::UnknownKey("foo".to_string()).to_string();
    assert!(msg.contains("cmd+shift+t"));
}

trait EmptySeqCheck {
    #[allow(non_snake_case)]
    fn parseSequence_empty() -> bool {
        matches!(KeyCombo::parse_sequence("   "), Err(KeyParseError::Empty))
    }
}
impl EmptySeqCheck for KeyCombo {}

#[test]
fn screen_geometry_matches_swift_tests() {
    let g = ScreenGeometry::new(0.0, 0.0, 1512.0, 982.0, 2.0);
    assert_eq!(g.native_pixel_size(), (3024, 1964));
    assert_eq!(g.image_size(), (1568, 1018));
    assert!((g.image_pixels_per_point() - 1568.0 / 1512.0).abs() < 1e-9);
    let (cx, cy) = g.screen_point(783.5, 508.5);
    assert!((cx - 756.0).abs() < 1.0 && (cy - 491.0).abs() < 1.0);

    let g2 = ScreenGeometry::new(-2560.0, -129.0, 2560.0, 1440.0, 1.0);
    assert_eq!(g2.image_size(), (1568, 882));
    let (px, py) = g2.screen_point(100.0, 50.0);
    assert!(px < 0.0 && py < 0.0);
    assert!(g2.contains(1567.0, 881.0));
    assert!(!g2.contains(1600.0, 10.0));

    let g3 = ScreenGeometry::new(0.0, 0.0, 1280.0, 800.0, 1.0);
    assert_eq!(g3.image_size(), (1280, 800));
    assert_eq!(g3.screen_point(10.0, 20.0), (10.5, 20.5));
    assert_eq!(g2.screen_point(f64::NAN, f64::INFINITY), (-2560.0, -129.0));
    assert_eq!(g2.screen_point(100.0, f64::NEG_INFINITY), (px, -129.0));
}

#[test]
fn computer_command_matches_swift_tests() {
    let c = ComputerCommand::parse(
        ComputerAction::Click,
        &map(json!({"x": "12.6", "y": " 3 ", "count": "1.6"})),
    )
    .unwrap();
    assert_eq!(c.summary(), "Double-clicked at 13, 3");

    let s = ComputerCommand::parse(
        ComputerAction::Shell,
        &map(json!({"command": 42, "timeoutSeconds": "5"})),
    )
    .unwrap();
    assert!(matches!(s, ComputerCommand::Shell { command, timeout_secs } if command == "42" && timeout_secs == 5.0));

    let huge = ComputerCommand::parse(
        ComputerAction::Scroll,
        &map(json!({"x": 1, "y": 1, "dx": 300, "dy": -1e300})),
    )
    .unwrap();
    assert!(matches!(huge, ComputerCommand::Scroll { dx: 300, dy: -20_000, .. }));

    let nan_click = ComputerCommand::parse(ComputerAction::Click, &map(json!({"x": "nan", "y": 1})));
    assert_eq!(nan_click.unwrap_err().code, ComputerErrorCode::InvalidParams);

    let typed = ComputerCommand::parse(
        ComputerAction::Type,
        &map(json!({"text": "super-secret-password"})),
    )
    .unwrap();
    assert!(!typed.summary().contains("secret"));
    assert!(!typed.summary().contains("password"));
    assert_eq!(typed.summary(), "Typed 21 characters");

    for word in ["menu", "showmenu", "ShowMenu", "AXShowMenu"] {
        assert_eq!(UIAction::from_word(word), Some(UIAction::Menu));
    }

    let wins = vec![
        AppWindow { title: "Inbox".into(), is_on_screen: true, area: 100 },
        AppWindow { title: "Draft".into(), is_on_screen: false, area: 900 },
        AppWindow { title: "Rules".into(), is_on_screen: true, area: 400 },
    ];
    assert_eq!(AppWindow::pick(None, &wins, "Mail").unwrap(), 2);
    assert_eq!(AppWindow::pick(Some(&WindowRef::Title("draf".into())), &wins, "Mail").unwrap(), 1);
    assert_eq!(AppWindow::pick(Some(&WindowRef::Index(0)), &wins, "Mail").unwrap(), 0);
    assert_eq!(AppWindow::pick(Some(&WindowRef::Title("Budget".into())), &wins, "Mail").unwrap_err().code, ComputerErrorCode::NotFound);
    assert_eq!(AppWindow::pick(Some(&WindowRef::Index(3)), &wins, "Mail").unwrap_err().code, ComputerErrorCode::NotFound);
    assert_eq!(AppWindow::pick(Some(&WindowRef::Index(-1)), &wins, "Mail").unwrap_err().code, ComputerErrorCode::NotFound);
}

#[test]
fn safety_enforces_kill_switch_cooldown_self_pid_and_log_bound() {
    let mut safety = ComputerSafety::new(false, Some(4242));
    assert_eq!(
        safety.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "b1", "Nova", None, 1000).unwrap_err().code,
        ComputerErrorCode::Disabled
    );

    safety.set_enabled(true);
    // Self PID blocked
    assert_eq!(
        safety.begin(&ComputerCommand::ListApps, ComputerAction::ListApps, "b1", "Nova", Some(4242), 1000).unwrap_err().code,
        ComputerErrorCode::ActionNotAllowed
    );

    let id = safety.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "nova", "Nova", Some(999), 1000).unwrap();
    let stopped = safety.stop_all(2000);
    assert_eq!(stopped, vec!["nova".to_string()]);
    assert!(safety.is_stopped(2000 + STOP_COOLDOWN_MS - 1));
    assert!(!safety.is_stopped(2000 + STOP_COOLDOWN_MS));
    assert_eq!(
        safety.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "nova", "Nova", None, 5000).unwrap_err().code,
        ComputerErrorCode::Stopped
    );
    safety.end(id, ComputerLogOutcome::Failed { message: "cancelled".into() }, 2100);
    assert_eq!(safety.running_count(), 0);

    safety.resume();
    for i in 0..(MAX_LOG_ENTRIES + 25) {
        let _ = safety.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "b", "B", None, 10_000 + i as u64).unwrap();
    }
    assert_eq!(safety.log().len(), MAX_LOG_ENTRIES);
    assert_eq!(safety.log().front().unwrap().timestamp_ms, 10_025);
    assert_eq!(safety.log().back().unwrap().timestamp_ms, 10_324);

    let mut safety = safety.with_max_log_entries(2);
    safety.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "b", "B", None, 10_325).unwrap();
    assert_eq!(
        safety.log().iter().map(|entry| entry.timestamp_ms).collect::<Vec<_>>(),
        [10_324, 10_325]
    );
}

#[test]
fn tangram_and_proof_sanity() {
    assert_eq!(TangramShape::from_named("boot"), Some(TangramShape::Acorn));
    assert_eq!(TangramShape::from_seed(0), TangramShape::Fox);
    let shades = TangramColor::compute_shades(&[
        TangramColor::from_hex("#7C5CFF").unwrap(),
        TangramColor::from_hex("#FF6FB5").unwrap(),
        TangramColor::from_hex("#FFB347").unwrap(),
    ]);
    assert_eq!(shades[0].to_hex(), "#7C5CFF");
    assert_eq!(shades[1].to_hex(), "#FF6FB5");
    assert_eq!(shades[2].to_hex(), "#FFB347");
    let p = compute_server_proof("tok-123", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    assert!(!p.is_empty());
    assert_eq!(p.len(), 44);
}

proptest! {
    #[test]
    fn prop_screen_geometry_always_clamped(
        origin_x in -10_000.0f64..10_000.0,
        origin_y in -10_000.0f64..10_000.0,
        width in 1.0f64..8000.0,
        height in 1.0f64..8000.0,
        scale in 0.5f64..4.0,
        ix in -100_000.0f64..100_000.0,
        iy in -100_000.0f64..100_000.0,
    ) {
        let g = ScreenGeometry::new(origin_x, origin_y, width, height, scale);
        let (iw, ih) = g.image_size();
        prop_assert!(iw >= 1 && ih >= 1);
        prop_assert!(iw <= g.max_long_edge && ih <= g.max_long_edge);
        let (px, py) = g.screen_point(ix, iy);
        prop_assert!(px >= origin_x && px <= (origin_x + width - 1.0).max(origin_x));
        prop_assert!(py >= origin_y && py <= (origin_y + height - 1.0).max(origin_y));
    }

    #[test]
    fn prop_safety_cooldown_always_enforced(stop_at in 0u64..1_000_000, delta in 0u64..STOP_COOLDOWN_MS) {
        let mut s = ComputerSafety::new(true, Some(100));
        s.stop_all(stop_at);
        let res = s.begin(&ComputerCommand::Screenshot, ComputerAction::Screenshot, "b", "B", None, stop_at + delta);
        prop_assert_eq!(res.unwrap_err().code, ComputerErrorCode::Stopped);
    }

    #[test]
    fn prop_type_summary_never_leaks_secret(secret in "[a-zA-Z0-9!@#$%^&*]{4,64}") {
        let cmd = ComputerCommand::Type { text: secret.clone(), app: None };
        let summary = cmd.summary();
        prop_assert!(!summary.contains(&secret));
    }

    #[test]
    fn prop_rfc3339_roundtrip_ms(ms in 0i64..4_102_444_800_000i64) {
        let s = format_rfc3339_ms(ms);
        prop_assert_eq!(parse_rfc3339_ms(&s), Some(ms));
    }

    #[test]
    fn prop_command_limits_always_enforced(
        raw_count in any::<i64>(),
        raw_timeout in prop::num::f64::ANY,
        raw_scroll in any::<i64>(),
        type_len in 0usize..(40_000usize),
        write_len in 0usize..(30 * 1024 * 1024usize),
        raw_depth in any::<i64>(),
        raw_nodes in any::<i64>(),
    ) {
        use acorn_core::computer_command::{
            check_type_len, check_write_len, clamp_click_count, clamp_scroll_delta,
            clamp_timeout_secs, clamp_ui_tree_bounds, SCROLL_LIMIT, TIMEOUT_MAX_SECS,
            TIMEOUT_MIN_SECS, TYPE_LIMIT, WRITE_LIMIT,
        };
        prop_assert!((1..=3).contains(&clamp_click_count(raw_count)));
        let t = clamp_timeout_secs(raw_timeout);
        prop_assert!(t.is_finite() && (TIMEOUT_MIN_SECS..=TIMEOUT_MAX_SECS).contains(&t));
        prop_assert!((-SCROLL_LIMIT..=SCROLL_LIMIT).contains(&clamp_scroll_delta(raw_scroll)));
        prop_assert_eq!(check_type_len(type_len).is_ok(), type_len <= TYPE_LIMIT);
        prop_assert_eq!(check_write_len(write_len).is_ok(), write_len <= WRITE_LIMIT);
        let (d, n) = clamp_ui_tree_bounds(raw_depth, raw_nodes);
        prop_assert!((1..=60).contains(&d));
        prop_assert!((10..=3000).contains(&n));
    }
}
