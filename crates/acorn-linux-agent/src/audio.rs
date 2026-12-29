use serde::{Deserialize, Serialize};
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    pub index: u32,
    pub name: String,
    pub description: String,
    pub kind: String,
    pub state: String,
    pub is_monitor: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioInventory {
    pub available: bool,
    pub backend: String,
    pub sources: Vec<AudioDevice>,
    pub sinks: Vec<AudioDevice>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

pub fn pactl_available() -> bool {
    std::process::Command::new("pactl")
        .arg("--version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub async fn list_audio_devices() -> AudioInventory {
    let sources = match run_pactl_json("sources").await {
        Ok(list) => list
            .into_iter()
            .map(|mut d| {
                d.kind = "source".to_string();
                d.is_monitor = d.name.contains(".monitor");
                d
            })
            .collect(),
        Err(err) => {
            return AudioInventory {
                available: false,
                backend: "none".to_string(),
                sources: vec![],
                sinks: vec![],
                error: Some(err),
            };
        }
    };

    let sinks = run_pactl_json("sinks")
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|mut d| {
            d.kind = "sink".to_string();
            d
        })
        .collect();

    AudioInventory {
        available: true,
        backend: "pipewire/pulseaudio".to_string(),
        sources,
        sinks,
        error: None,
    }
}

async fn run_pactl_json(kind: &str) -> Result<Vec<AudioDevice>, String> {
    let out = Command::new("pactl")
        .args(["-f", "json", "list", kind])
        .output()
        .await
        .map_err(|e| format!("pactl unavailable: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let val: serde_json::Value =
        serde_json::from_slice(&out.stdout).map_err(|e| format!("pactl JSON parse error: {e}"))?;
    let arr = val.as_array().cloned().unwrap_or_default();
    Ok(arr
        .into_iter()
        .map(|item| {
            let name = item
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            AudioDevice {
                index: item.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                description: item
                    .get("description")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&name)
                    .to_string(),
                name,
                kind: kind.to_string(),
                state: item
                    .get("state")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string(),
                is_monitor: false,
            }
        })
        .collect())
}
