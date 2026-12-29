use std::io::{self, Read};

use acorn_core::code_fence::CodeFence;
use acorn_core::computer_command::{
    AppWindow, ComputerAction, ComputerCommand, WindowRef,
};
use acorn_core::key_combo::KeyCombo;
use acorn_core::proof::compute_server_proof;
use acorn_core::rfc3339::{format_rfc3339_ms, parse_rfc3339_ms};
use acorn_core::screen_geometry::ScreenGeometry;
use acorn_core::tangram::{TangramColor, TangramShape};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Input {
    code_fences: Vec<CodeFenceInput>,
    rfc3339_parse: Vec<String>,
    rfc3339_format: Vec<i64>,
    screen_geometry: Vec<ScreenGeometryInput>,
    key_combos: Vec<String>,
    key_sequences: Vec<String>,
    tangram_shapes: Vec<TangramInput>,
    server_proofs: Vec<ProofInput>,
    commands: Vec<CommandInput>,
    window_picks: Vec<WindowPickInput>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CodeFenceInput {
    line: String,
    test_close: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Deserialize)]
struct Pt {
    x: f64,
    y: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScreenGeometryInput {
    display_bounds: Bounds,
    backing_scale: f64,
    max_long_edge: Option<u32>,
    #[serde(default)]
    points: Vec<Pt>,
    #[serde(default)]
    contains: Vec<Pt>,
}

#[derive(Deserialize)]
struct TangramInput {
    named: Option<String>,
    seed: Option<i64>,
    #[serde(default)]
    colors: Vec<String>,
}

#[derive(Deserialize)]
struct ProofInput {
    token: String,
    nonce: String,
}

#[derive(Deserialize)]
struct CommandInput {
    action: String,
    params: Map<String, Value>,
}

#[derive(Deserialize)]
struct WindowPickInput {
    app: String,
    #[serde(rename = "windowRef")]
    window_ref: Option<Value>,
    windows: Vec<WindowEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowEntry {
    title: String,
    is_on_screen: bool,
    area: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Output {
    code_fences: Vec<Value>,
    rfc3339_parse: Vec<Option<i64>>,
    rfc3339_format: Vec<String>,
    screen_geometry: Vec<Value>,
    key_combos: Vec<Value>,
    key_sequences: Vec<Value>,
    tangram_shapes: Vec<Value>,
    server_proofs: Vec<String>,
    commands: Vec<Value>,
    window_picks: Vec<Value>,
}

fn main() {
    let mut raw = String::new();
    io::stdin().read_to_string(&mut raw).expect("read stdin");
    let input: Input = serde_json::from_str(&raw).expect("parse input json");

    let code_fences = input
        .code_fences
        .into_iter()
        .map(|cf| match CodeFence::parse(&cf.line) {
            None => serde_json::json!({ "ok": false }),
            Some(f) => {
                let closes = cf.test_close.as_deref().map(|l| f.closes(l));
                let mut obj = serde_json::json!({
                    "ok": true,
                    "marks": f.marks,
                    "info": f.info,
                });
                if let Some(c) = closes {
                    obj["closes"] = Value::Bool(c);
                }
                obj
            }
        })
        .collect();

    let rfc3339_parse = input
        .rfc3339_parse
        .iter()
        .map(|s| parse_rfc3339_ms(s))
        .collect();

    let rfc3339_format = input
        .rfc3339_format
        .iter()
        .map(|&ms| format_rfc3339_ms(ms))
        .collect();

    let screen_geometry = input
        .screen_geometry
        .into_iter()
        .map(|sg| {
            let mut g = ScreenGeometry::new(
                sg.display_bounds.x,
                sg.display_bounds.y,
                sg.display_bounds.width,
                sg.display_bounds.height,
                sg.backing_scale,
            );
            if let Some(m) = sg.max_long_edge {
                g = g.with_max_long_edge(m);
            }
            let (nw, nh) = g.native_pixel_size();
            let (iw, ih) = g.image_size();
            let points: Vec<[f64; 2]> = sg
                .points
                .iter()
                .map(|p| {
                    let (x, y) = g.screen_point(p.x, p.y);
                    [x, y]
                })
                .collect();
            let contains: Vec<bool> = sg.contains.iter().map(|p| g.contains(p.x, p.y)).collect();
            serde_json::json!({
                "nativePixelSize": [nw, nh],
                "imageSize": [iw, ih],
                "imagePixelsPerPoint": g.image_pixels_per_point(),
                "points": points,
                "contains": contains,
            })
        })
        .collect();

    let key_combos = input
        .key_combos
        .iter()
        .map(|s| match KeyCombo::parse(s) {
            Ok(c) => match c.resolved() {
                Some((key_code, mods)) => serde_json::json!({
                    "ok": true,
                    "keyCode": key_code,
                    "modifiers": mods.0,
                    "description": c.description(),
                }),
                None => serde_json::json!({
                    "ok": false,
                    "errorCode": "unresolved",
                }),
            },
            Err(e) => serde_json::json!({
                "ok": false,
                "errorCode": e.code(),
                "message": e.to_string(),
            }),
        })
        .collect();

    let key_sequences = input
        .key_sequences
        .iter()
        .map(|s| match KeyCombo::parse_sequence(s) {
            Ok(seq) => serde_json::json!({
                "ok": true,
                "count": seq.len(),
                "descriptions": seq.iter().map(KeyCombo::description).collect::<Vec<_>>(),
            }),
            Err(e) => serde_json::json!({
                "ok": false,
                "errorCode": e.code(),
            }),
        })
        .collect();

    let tangram_shapes = input
        .tangram_shapes
        .into_iter()
        .map(|t| {
            let shape = if let Some(named) = t.named.as_deref() {
                TangramShape::from_named(named)
            } else {
                t.seed.map(TangramShape::from_seed)
            };
            let shades: Vec<String> = if t.colors.is_empty() {
                Vec::new()
            } else {
                let parsed: Vec<TangramColor> = t
                    .colors
                    .iter()
                    .filter_map(|h| TangramColor::from_hex(h))
                    .collect();
                TangramColor::compute_shades(&parsed)
                    .iter()
                    .map(|c| c.to_hex())
                    .collect()
            };
            let mut obj = serde_json::json!({
                "shape": shape.map(TangramShape::as_str),
            });
            if !shades.is_empty() {
                obj["shades"] = serde_json::json!(shades);
            }
            obj
        })
        .collect();

    let server_proofs = input
        .server_proofs
        .iter()
        .map(|p| compute_server_proof(&p.token, &p.nonce))
        .collect();

    let commands = input
        .commands
        .into_iter()
        .map(|c| match ComputerAction::from_wire(&c.action) {
            None => serde_json::json!({ "ok": false, "code": "unknown_action" }),
            Some(action) => match ComputerCommand::parse(action, &c.params) {
                Ok(cmd) => serde_json::json!({
                    "ok": true,
                    "summary": cmd.summary(),
                }),
                Err(e) => serde_json::json!({
                    "ok": false,
                    "code": e.code,
                    "message": e.message,
                }),
            },
        })
        .collect();

    let window_picks = input
        .window_picks
        .into_iter()
        .map(|wp| {
            let wins: Vec<AppWindow> = wp
                .windows
                .into_iter()
                .map(|w| AppWindow {
                    title: w.title,
                    is_on_screen: w.is_on_screen,
                    area: w.area,
                })
                .collect();
            let wref = wp.window_ref.as_ref().and_then(|v| {
                if let Some(s) = v.get("title").and_then(Value::as_str) {
                    Some(WindowRef::Title(s.to_string()))
                } else {
                    v.get("index").and_then(Value::as_i64).map(WindowRef::Index)
                }
            });
            match AppWindow::pick(wref.as_ref(), &wins, &wp.app) {
                Ok(i) => serde_json::json!({ "ok": true, "index": i }),
                Err(e) => serde_json::json!({ "ok": false, "code": e.code, "hint": e.hint }),
            }
        })
        .collect();

    let out = Output {
        code_fences,
        rfc3339_parse,
        rfc3339_format,
        screen_geometry,
        key_combos,
        key_sequences,
        tangram_shapes,
        server_proofs,
        commands,
        window_picks,
    };
    println!("{}", serde_json::to_string_pretty(&out).expect("serialize"));
}
