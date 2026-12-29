/**
 * Server proof computation using Web Crypto (`globalThis.crypto.subtle`).
 * Works identically in Node 24+ and modern browsers.
 *
 * Formula:
 *   base64(HMAC-SHA256(sha256_hex_lower(deviceToken), "acorn-server-proof-v1\n" + nonceB64))
 */

function bytesToHexLower(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  // Fallback base64 encoder (should not be needed in Node 24 or browsers)
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += chars[(n >> 18) & 63];
    out += chars[(n >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[n & 63] : '=';
  }
  return out;
}

export async function computeServerProof(deviceToken: string, nonceB64: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable.');
  }

  const encoder = new TextEncoder();
  const tokenHash = new Uint8Array(await subtle.digest('SHA-256', encoder.encode(deviceToken)));
  const keyHex = bytesToHexLower(tokenHash);
  const hmacKey = await subtle.importKey(
    'raw',
    encoder.encode(keyHex),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const payload = encoder.encode(`acorn-server-proof-v1\n${nonceB64}`);
  const signature = new Uint8Array(await subtle.sign('HMAC', hmacKey, payload));
  return bytesToBase64(signature);
}
