use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

const PROOF_PREFIX: &str = "acorn-server-proof-v1\n";

/// Computes SHA-256 hex digest (lowercase) of the device token — matching `server/internal/auth`.
pub fn hash_device_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(64);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Computes `POST /api/prove` HMAC-SHA256 proof matching `server/internal/api/addresses.go`.
pub fn compute_server_proof(device_token: &str, nonce_b64: &str) -> String {
    let key_hex = hash_device_token(device_token);
    compute_server_proof_from_hash(&key_hex, nonce_b64)
}

pub fn compute_server_proof_from_hash(token_hash_hex: &str, nonce_b64: &str) -> String {
    let mut mac =
        Hmac::<Sha256>::new_from_slice(token_hash_hex.as_bytes()).expect("HMAC accepts any key length");
    mac.update(PROOF_PREFIX.as_bytes());
    mac.update(nonce_b64.as_bytes());
    STANDARD.encode(mac.finalize().into_bytes())
}
