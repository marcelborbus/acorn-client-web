use std::time::Instant;

use acorn_core::ComputerErrorCode;
use acorn_linux_agent::executor::{read_regular_file, write_file_atomic, LinuxExecutor};
use acorn_linux_agent::{build_router, AppState};
use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{json, Map};
use tokio::net::TcpListener;
use tower_http::services::ServeDir;

#[tokio::test]
async fn rejects_special_file_dev_null() {
    let err = read_regular_file("/dev/null").await.unwrap_err();
    assert_eq!(err.code, ComputerErrorCode::InvalidParams);
}

#[tokio::test]
async fn atomic_write_and_read_roundtrip() {
    let dir = std::env::temp_dir().join(format!("acorn-agent-test-{}", uuid::Uuid::new_v4()));
    let path = dir.join("nested").join("hello.txt");
    let data = b"hello linux acorn";
    write_file_atomic(path.to_str().unwrap(), data)
        .await
        .unwrap();
    let res = read_regular_file(path.to_str().unwrap()).await.unwrap();
    assert_eq!(res["contentBase64"], "aGVsbG8gbGludXggYWNvcm4=");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn background_child_does_not_hang_shell() {
    let state = AppState::new("http://127.0.0.1:7777".into(), None, true);
    let exec = LinuxExecutor::new(state.safety.clone());
    let start = Instant::now();
    let res = exec
        .run_shell("r1", "sleep 6 & echo started", 5.0)
        .await
        .unwrap();
    assert_eq!(res["exitCode"], 0);
    assert_eq!(res["stdout"], "started\n");
    assert!(start.elapsed().as_secs_f64() < 4.0);
}

#[tokio::test]
async fn shell_timeout_kills_process() {
    let state = AppState::new("http://127.0.0.1:7777".into(), None, true);
    let exec = LinuxExecutor::new(state.safety.clone());
    let res = exec.run_shell("r-timeout", "sleep 10", 1.0).await.unwrap();
    assert_eq!(res["timedOut"], true);
}

#[tokio::test]
async fn shell_output_is_capped_at_256kb() {
    let state = AppState::new("http://127.0.0.1:7777".into(), None, true);
    let exec = LinuxExecutor::new(state.safety.clone());
    let res = exec
        .run_shell("r-cap", "head -c 400000 /dev/zero | tr '\\0' 'A'", 5.0)
        .await
        .unwrap();
    let stdout = res["stdout"].as_str().unwrap();
    assert_eq!(stdout.len(), 256 * 1024);
}

#[tokio::test]
async fn self_pid_is_refused_by_executor() {
    let state = AppState::new("http://127.0.0.1:7777".into(), None, true);
    let mut params = Map::new();
    params.insert("app".into(), json!(std::process::id()));
    let err = state
        .executor
        .perform("req1", "ui_tree", &params, "b1", "Nova")
        .await
        .unwrap_err();
    assert_eq!(err.code, ComputerErrorCode::ActionNotAllowed);
}

#[tokio::test]
async fn reverse_proxy_and_agent_stop_endpoints_work() {
    // Spawn mock upstream Acorn server
    let upstream = Router::new()
        .route(
            "/api/info",
            get(|| async { Json(json!({ "name": "MockAcorn", "version": "0.4.4" })) }),
        )
        .route(
            "/rtc/validate",
            get(|| async { Json(json!({ "rtc": "ok" })) }),
        );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, upstream).await;
    });

    let state = AppState::new(format!("http://{addr}"), None, false);
    let app = build_router(state, None::<std::path::PathBuf>);
    let p_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let p_addr = p_listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(p_listener, app).await;
    });

    let client = reqwest::Client::new();
    let info: serde_json::Value = client
        .get(format!("http://{p_addr}/api/info"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(info["name"], "MockAcorn");

    let status: serde_json::Value = client
        .get(format!("http://{p_addr}/agent/status"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(status["safety"]["enabled"], false);

    let stopped: serde_json::Value = client
        .post(format!("http://{p_addr}/agent/stop"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stopped["stopped"], true);

    let after_stop: serde_json::Value = client
        .get(format!("http://{p_addr}/agent/status"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(after_stop["safety"]["stopped"], true);

    let resumed: serde_json::Value = client
        .post(format!("http://{p_addr}/agent/resume"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(resumed["stopped"], false);

    let rtc: serde_json::Value = client
        .get(format!("http://{p_addr}/rtc/validate"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(rtc["rtc"], "ok");

    // Silence unused import warning
    let _ = (Body::empty(), Request::builder(), StatusCode::OK, ServeDir::new("."));
}

#[tokio::test]
async fn list_linux_apps_returns_running_processes() {
    let res = acorn_linux_agent::executor::list_linux_apps().await.unwrap();
    let apps = res["apps"].as_array().expect("apps array");
    assert!(!apps.is_empty());
}
