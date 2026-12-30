pub mod audio;
pub mod executor;
pub mod proxy;
pub mod ws_bridge;

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use acorn_core::{ComputerAction, ComputerSafety};
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::{any, get, patch, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::{Mutex, RwLock};
use tower_http::cors::{Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};

use crate::executor::LinuxExecutor;

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone)]
pub struct AppState {
    pub upstream_url: String,
    pub http_client: reqwest::Client,
    pub safety: Arc<RwLock<ComputerSafety>>,
    pub executor: Arc<LinuxExecutor>,
    pub active_threads: Arc<Mutex<HashSet<String>>>,
    pub device_token: Arc<RwLock<Option<String>>>,
}

impl AppState {
    pub fn new(upstream_url: String, initial_token: Option<String>, computer_enabled: bool) -> Self {
        let safety = Arc::new(RwLock::new(ComputerSafety::new(
            computer_enabled,
            Some(std::process::id()),
        )));
        let executor = Arc::new(LinuxExecutor::new(safety.clone()));
        let http_client = reqwest::Client::builder()
            .build()
            .expect("build reqwest client");
        Self {
            upstream_url: upstream_url.trim_end_matches('/').to_string(),
            http_client,
            safety,
            executor,
            active_threads: Arc::new(Mutex::new(HashSet::new())),
            device_token: Arc::new(RwLock::new(initial_token)),
        }
    }
}

pub fn build_router(state: AppState, static_dir: Option<PathBuf>) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let mut router = Router::new()
        .route("/agent/status", get(get_status))
        .route("/agent/safety", patch(patch_safety))
        .route("/agent/stop", post(post_stop))
        .route("/agent/resume", post(post_resume))
        .route("/agent/audio/devices", get(get_audio_devices))
        .route("/agent/connect", post(post_connect))
        .route("/api/ws", get(proxy::proxy_ws))
        .route("/api/{*path}", any(proxy::proxy_http))
        .route("/rtc", any(proxy::proxy_rtc))
        .route("/rtc/{*path}", any(proxy::proxy_rtc))
        .route("/connect", any(proxy::proxy_http))
        .route("/hooks/{*path}", any(proxy::proxy_http))
        .layer(cors)
        .with_state(state);

    if let Some(dir) = static_dir {
        let index = dir.join("index.html");
        let serve = ServeDir::new(dir).not_found_service(ServeFile::new(index));
        router = router.fallback_service(serve);
    }

    router
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusResponse {
    session_type: String,
    hostname: String,
    capabilities: acorn_core::ComputerCapabilities,
    safety: SafetySnapshot,
    audio_available: bool,
    connected_token: bool,
    upstream_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SafetySnapshot {
    enabled: bool,
    stopped: bool,
    cooldown_remaining_ms: u64,
    running_count: u64,
    allowed_actions: Vec<String>,
    log: Vec<acorn_core::ComputerLogEntry>,
}

async fn get_status(State(state): State<AppState>) -> Json<StatusResponse> {
    let now = now_ms();
    let (safety_snap, caps) = {
        let s = state.safety.read().await;
        let snap = SafetySnapshot {
            enabled: s.is_enabled,
            stopped: s.is_stopped(now),
            cooldown_remaining_ms: s.cooldown_remaining_ms(now),
            running_count: s.running_count(),
            allowed_actions: s.allowed_action_names(),
            log: s.log().iter().cloned().collect(),
        };
        let caps = state.executor.capabilities(&s);
        (snap, caps)
    };
    let hostname = std::env::var("HOSTNAME")
        .or_else(|_| std::fs::read_to_string("/etc/hostname").map(|s| s.trim().to_string()))
        .unwrap_or_else(|_| "linux".to_string());
    let has_token = state.device_token.read().await.is_some();
    Json(StatusResponse {
        session_type: state.executor.session_type().to_string(),
        hostname,
        capabilities: caps,
        safety: safety_snap,
        audio_available: audio::pactl_available(),
        connected_token: has_token,
        upstream_url: state.upstream_url,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SafetyPatch {
    enabled: Option<bool>,
    allowed_actions: Option<Vec<String>>,
}

async fn patch_safety(
    State(state): State<AppState>,
    Json(body): Json<SafetyPatch>,
) -> Json<Value> {
    let now = now_ms();
    let mut s = state.safety.write().await;
    if let Some(enabled) = body.enabled {
        s.set_enabled(enabled);
        if !enabled {
            state.executor.cancel_all().await;
        }
    }
    if let Some(actions) = body.allowed_actions {
        for a in ComputerAction::ALL {
            s.set_action_allowed(*a, false);
        }
        for name in actions {
            if let Some(a) = ComputerAction::from_wire(&name) {
                if a != ComputerAction::Applescript {
                    s.set_action_allowed(a, true);
                }
            }
        }
    }
    Json(json!({
        "enabled": s.is_enabled,
        "stopped": s.is_stopped(now),
        "cooldownRemainingMs": s.cooldown_remaining_ms(now),
        "allowedActions": s.allowed_action_names(),
    }))
}

async fn post_stop(State(state): State<AppState>) -> Json<Value> {
    let now = now_ms();
    let stopped_bots = {
        let mut s = state.safety.write().await;
        s.stop_all(now)
    };
    state.executor.cancel_all().await;

    // Best-effort cancel of active threads on the upstream Acorn server.
    let token = state.device_token.read().await.clone();
    let threads: Vec<String> = {
        let mut guard = state.active_threads.lock().await;
        guard.drain().collect()
    };
    if let Some(tok) = token {
        for thread_id in &threads {
            let url = format!("{}/api/threads/{thread_id}/cancel", state.upstream_url);
            let _ = state
                .http_client
                .post(&url)
                .bearer_auth(&tok)
                .send()
                .await;
        }
    }

    Json(json!({
        "stopped": true,
        "stoppedBots": stopped_bots,
        "cancelledThreads": threads,
        "cooldownRemainingMs": acorn_core::STOP_COOLDOWN_MS,
    }))
}

async fn post_resume(State(state): State<AppState>) -> Json<Value> {
    let mut s = state.safety.write().await;
    s.resume();
    Json(json!({
        "stopped": false,
        "cooldownRemainingMs": 0,
    }))
}

async fn get_audio_devices() -> Json<audio::AudioInventory> {
    Json(audio::list_audio_devices().await)
}

#[derive(Deserialize)]
struct ConnectRequest {
    token: Option<String>,
}

async fn post_connect(
    State(state): State<AppState>,
    Json(body): Json<ConnectRequest>,
) -> (StatusCode, Json<Value>) {
    let mut tok = state.device_token.write().await;
    *tok = body.token.filter(|s| !s.trim().is_empty());
    (
        StatusCode::OK,
        Json(json!({ "connected": tok.is_some() })),
    )
}
