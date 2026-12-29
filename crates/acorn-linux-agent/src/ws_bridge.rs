use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Map, Value};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;
use tracing::{info, warn};

use crate::AppState;

/// Connects to Acorn server `/api/ws` as a paired device and serves `computer.request` messages.
pub async fn run_loop(state: AppState, token: String) {
    let ws_base = state
        .upstream_url
        .replacen("https://", "wss://", 1)
        .replacen("http://", "ws://", 1);
    let url = format!("{ws_base}/api/ws?token={token}");

    let mut backoff = Duration::from_secs(1);
    loop {
        match connect_async(&url).await {
            Ok((ws, _)) => {
                info!("computer-use WS bridge connected");
                backoff = Duration::from_secs(1);
                let (mut tx, mut rx) = ws.split();

                // Publish initial capabilities
                let caps = {
                    let s = state.safety.read().await;
                    state.executor.capabilities(&s)
                };
                let status_msg = json!({
                    "type": "computer.status",
                    "data": caps,
                });
                let _ = tx.send(Message::Text(status_msg.to_string().into())).await;

                while let Some(Ok(msg)) = rx.next().await {
                    let Message::Text(text) = msg else { continue };
                    let Ok(env): Result<Value, _> = serde_json::from_str(&text) else {
                        continue;
                    };
                    let msg_type = env.get("type").and_then(Value::as_str).unwrap_or("");
                    let data = env.get("data").cloned().unwrap_or(Value::Null);
                    match msg_type {
                        "computer.request" => {
                            let req_id = data
                                .get("requestId")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            let action = data
                                .get("action")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            let bot_id = data
                                .get("botId")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            let bot_name = data
                                .get("botName")
                                .and_then(Value::as_str)
                                .unwrap_or("Bot")
                                .to_string();
                            let thread_id = data
                                .get("threadId")
                                .and_then(Value::as_str)
                                .map(str::to_string);
                            let params: Map<String, Value> = data
                                .get("params")
                                .and_then(Value::as_object)
                                .cloned()
                                .unwrap_or_default();

                            if let Some(tid) = thread_id {
                                state.active_threads.lock().await.insert(tid);
                            }

                            let res = state
                                .executor
                                .perform(&req_id, &action, &params, &bot_id, &bot_name)
                                .await;

                            let reply = match res {
                                Ok(result) => json!({
                                    "type": "computer.response",
                                    "data": {
                                        "requestId": req_id,
                                        "ok": true,
                                        "result": result,
                                        "error": Value::Null,
                                    }
                                }),
                                Err(err) => json!({
                                    "type": "computer.response",
                                    "data": {
                                        "requestId": req_id,
                                        "ok": false,
                                        "result": Value::Null,
                                        "error": err.response_text(),
                                        "code": err.code,
                                    }
                                }),
                            };
                            let _ = tx.send(Message::Text(reply.to_string().into())).await;
                        }
                        "computer.cancel" => {
                            if let Some(req_id) = data.get("requestId").and_then(Value::as_str) {
                                state.executor.cancel_request(req_id).await;
                            }
                        }
                        _ => {}
                    }
                }
            }
            Err(e) => {
                warn!(error = %e, "WS bridge disconnected; retrying");
            }
        }
        tokio::time::sleep(backoff).await;
        backoff = (backoff * 2).min(Duration::from_secs(30));
    }
}
