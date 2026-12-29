use std::path::PathBuf;

use acorn_linux_agent::{build_router, ws_bridge, AppState};
use clap::Parser;
use tokio::net::TcpListener;
use tracing::info;

#[derive(Parser, Debug)]
#[command(name = "acorn-linux-agent", about = "Acorn cross-platform CORS proxy & Linux native companion")]
struct Cli {
    /// Upstream Acorn server URL (e.g. http://127.0.0.1:7777)
    #[arg(long, default_value = "http://127.0.0.1:7777")]
    server: String,

    /// Address to listen on for web client, proxy, and /agent/* endpoints
    #[arg(long, default_value = "127.0.0.1:7780")]
    listen: String,

    /// Optional directory containing built web client assets (apps/web/dist)
    #[arg(long)]
    static_dir: Option<PathBuf>,

    /// Optional paired device token to enable live computer.request execution over /api/ws
    #[arg(long, env = "ACORN_DEVICE_TOKEN")]
    token: Option<String>,

    /// Start with computer use enabled immediately (default: off for safety)
    #[arg(long, default_value_t = false)]
    enable_computer: bool,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "acorn_linux_agent=info".into()),
        )
        .init();

    let cli = Cli::parse();
    let state = AppState::new(cli.server.clone(), cli.token.clone(), cli.enable_computer);

    if let Some(token) = cli.token {
        let bridge_state = state.clone();
        tokio::spawn(async move {
            ws_bridge::run_loop(bridge_state, token).await;
        });
    }

    let app = build_router(state, cli.static_dir);
    let listener = TcpListener::bind(&cli.listen).await?;
    info!(
        listen = %cli.listen,
        upstream = %cli.server,
        "acorn-linux-agent listening"
    );
    axum::serve(listener, app).await?;
    Ok(())
}
