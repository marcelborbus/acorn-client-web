use axum::body::Body;
use axum::extract::ws::{Message as AxumMsg, WebSocket, WebSocketUpgrade};
use axum::extract::{FromRequest, Request, State};
use axum::http::{HeaderName, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use futures_util::{SinkExt, StreamExt};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message as TungMsg;
use tracing::warn;

use crate::AppState;

const HOP_BY_HOP: &[&str] = &[
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
];

pub async fn proxy_http(State(state): State<AppState>, req: Request) -> Response {
    let uri = req.uri();
    let path_and_query = uri
        .path_and_query()
        .map(|pq| pq.as_str())
        .unwrap_or(uri.path());
    let target = format!("{}{}", state.upstream_url, path_and_query);

    let method = req.method().clone();
    let mut builder = state.http_client.request(method, &target);

    for (k, v) in req.headers() {
        if HOP_BY_HOP.contains(&k.as_str().to_ascii_lowercase().as_str()) {
            continue;
        }
        builder = builder.header(k.clone(), v.clone());
    }

    let body_bytes = match axum::body::to_bytes(req.into_body(), 100 * 1024 * 1024).await {
        Ok(b) => b,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                format!("Failed to read request body: {e}"),
            )
                .into_response();
        }
    };
    if !body_bytes.is_empty() {
        builder = builder.body(body_bytes);
    }

    match builder.send().await {
        Ok(upstream) => {
            let status = upstream.status();
            let mut resp_headers = axum::http::HeaderMap::new();
            for (k, v) in upstream.headers() {
                if HOP_BY_HOP.contains(&k.as_str().to_ascii_lowercase().as_str()) {
                    continue;
                }
                if let (Ok(hk), Ok(hv)) = (
                    HeaderName::from_bytes(k.as_str().as_bytes()),
                    HeaderValue::from_bytes(v.as_bytes()),
                ) {
                    resp_headers.append(hk, hv);
                }
            }
            let stream = upstream.bytes_stream();
            let mut resp = Response::new(Body::from_stream(stream));
            *resp.status_mut() = status;
            *resp.headers_mut() = resp_headers;
            resp
        }
        Err(e) => {
            warn!(target = %target, error = %e, "upstream proxy error");
            (
                StatusCode::BAD_GATEWAY,
                axum::Json(serde_json::json!({
                    "error": {
                        "code": "upstream_unreachable",
                        "message": format!("Could not reach Acorn server at {}", state.upstream_url),
                        "hint": "Check that `acorn serve` is running."
                    }
                })),
            )
                .into_response()
        }
    }
}

pub async fn proxy_rtc(State(state): State<AppState>, req: Request) -> Response {
    let is_upgrade = req
        .headers()
        .get("upgrade")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.eq_ignore_ascii_case("websocket"))
        .unwrap_or(false);

    if is_upgrade {
        let path_and_query = req
            .uri()
            .path_and_query()
            .map(|pq| pq.as_str())
            .unwrap_or(req.uri().path());
        let ws_base = state
            .upstream_url
            .replacen("https://", "wss://", 1)
            .replacen("http://", "ws://", 1);
        let target = format!("{ws_base}{path_and_query}");
        let auth_header = req
            .headers()
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let Ok(ws_upgrade) = WebSocketUpgrade::from_request(req, &state).await else {
            return (StatusCode::BAD_REQUEST, "Invalid WebSocket upgrade").into_response();
        };
        return ws_upgrade.on_upgrade(move |client_ws| handle_ws_tunnel(client_ws, target, auth_header));
    }

    proxy_http(State(state), req).await
}

pub async fn proxy_ws(
    State(state): State<AppState>,
    ws: WebSocketUpgrade,
    req: Request,
) -> Response {
    let query = req.uri().query().map(|q| format!("?{q}")).unwrap_or_default();
    let ws_base = state
        .upstream_url
        .replacen("https://", "wss://", 1)
        .replacen("http://", "ws://", 1);
    let target = format!("{ws_base}/api/ws{query}");
    let auth_header = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    ws.on_upgrade(move |client_ws| handle_ws_tunnel(client_ws, target, auth_header))
}

async fn handle_ws_tunnel(client_ws: WebSocket, target: String, auth_header: Option<String>) {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    let Ok(mut req) = target.into_client_request() else {
        return;
    };
    if let Some(auth) = auth_header {
        if let Ok(val) = auth.parse() {
            req.headers_mut().insert("authorization", val);
        }
    }

    let Ok((upstream_ws, _)) = connect_async(req).await else {
        return;
    };

    let (mut c_tx, mut c_rx) = client_ws.split();
    let (mut u_tx, mut u_rx) = upstream_ws.split();

    let c_to_u = tokio::spawn(async move {
        while let Some(Ok(msg)) = c_rx.next().await {
            let mapped = match msg {
                AxumMsg::Text(t) => TungMsg::Text(t.to_string().into()),
                AxumMsg::Binary(b) => TungMsg::Binary(b),
                AxumMsg::Ping(p) => TungMsg::Ping(p),
                AxumMsg::Pong(p) => TungMsg::Pong(p),
                AxumMsg::Close(_) => {
                    let _ = u_tx.send(TungMsg::Close(None)).await;
                    break;
                }
            };
            if u_tx.send(mapped).await.is_err() {
                break;
            }
        }
    });

    let u_to_c = tokio::spawn(async move {
        while let Some(Ok(msg)) = u_rx.next().await {
            let mapped = match msg {
                TungMsg::Text(t) => AxumMsg::Text(t.to_string().into()),
                TungMsg::Binary(b) => AxumMsg::Binary(b),
                TungMsg::Ping(p) => AxumMsg::Ping(p),
                TungMsg::Pong(p) => AxumMsg::Pong(p),
                TungMsg::Close(_) => {
                    let _ = c_tx.send(AxumMsg::Close(None)).await;
                    break;
                }
                _ => continue,
            };
            if c_tx.send(mapped).await.is_err() {
                break;
            }
        }
    });

    let _ = tokio::select! {
        _ = c_to_u => (),
        _ = u_to_c => (),
    };
}
