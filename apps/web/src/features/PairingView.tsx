import { useState } from 'react';
import { Link2, ShieldCheck, Sparkles } from 'lucide-react';
import { TangramAvatar } from '../components/TangramAvatar.tsx';

export interface PairingViewProps {
  initialServerUrl: string;
  busy: boolean;
  error: string | null;
  onPair: (serverUrl: string, code: string, deviceName: string) => Promise<void>;
  onEnterDemo: () => void;
}

/** Parses `acorn://pair?server=...&code=...` (also accepts `url` or `host` query params). */
export function parsePairingLink(raw: string): { serverUrl?: string; code?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('acorn://pair')) {
    return null;
  }
  try {
    const normalized = trimmed.replace(/^acorn:\/\//i, 'https://acorn.local/');
    const parsed = new URL(normalized);
    const serverUrl =
      parsed.searchParams.get('server') ??
      parsed.searchParams.get('url') ??
      parsed.searchParams.get('host') ??
      undefined;
    const code = parsed.searchParams.get('code') ?? undefined;
    return { serverUrl, code };
  } catch {
    return null;
  }
}

export function PairingView({
  initialServerUrl,
  busy,
  error,
  onPair,
  onEnterDemo,
}: PairingViewProps) {
  const [serverUrl, setServerUrl] = useState(initialServerUrl);
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('Acorn Web Client');
  const [pairLink, setPairLink] = useState('');
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  const handleLinkChange = (value: string) => {
    setPairLink(value);
    const parsed = parsePairingLink(value);
    if (parsed) {
      if (parsed.serverUrl) setServerUrl(parsed.serverUrl);
      if (parsed.code) setCode(parsed.code);
      setLinkMessage('Parsed pairing link — click Pair Device to continue.');
    } else if (value.trim()) {
      setLinkMessage('Expected a link starting with acorn://pair?...');
    } else {
      setLinkMessage(null);
    }
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    void onPair(serverUrl.trim(), code.trim(), deviceName.trim() || 'Acorn Web Client');
  };

  return (
    <div className="pairing-screen">
      <div className="pairing-card">
        <div className="pairing-hero">
          <TangramAvatar
            shape="acorn"
            colors={['#C96D33', '#E3A45B', '#6A3F2B']}
            size={64}
          />
          <div>
            <h1>Acorn Web Client</h1>
            <p>Connect to your Acorn server or explore the interactive demo.</p>
          </div>
        </div>

        {error ? <div className="error-banner">{error}</div> : null}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="acorn-server-url">Server URL (blank uses same-origin proxy)</label>
            <input
              id="acorn-server-url"
              className="text-input"
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://127.0.0.1:7780"
            />
          </div>

          <div className="form-field">
            <label htmlFor="acorn-pair-code">6-digit Pairing Code</label>
            <input
              id="acorn-pair-code"
              className="text-input"
              type="text"
              inputMode="numeric"
              maxLength={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="acorn-device-name">Device Name</label>
            <input
              id="acorn-device-name"
              className="text-input"
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="Linux Workstation Browser"
            />
          </div>

          <div className="form-field">
            <label htmlFor="acorn-pair-link">
              <Link2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Paste pairing link (optional)
            </label>
            <input
              id="acorn-pair-link"
              className="text-input"
              type="text"
              value={pairLink}
              onChange={(e) => handleLinkChange(e.target.value)}
              placeholder="acorn://pair?server=http://127.0.0.1:7780&code=123456"
            />
            {linkMessage ? (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{linkMessage}</span>
            ) : null}
          </div>

          <div className="pairing-actions">
            <button className="btn btn-primary" type="submit" disabled={busy || !code.trim()}>
              <ShieldCheck size={16} />
              {busy ? 'Pairing…' : 'Pair Device (platform: macos)'}
            </button>

            <button className="btn" type="button" onClick={onEnterDemo}>
              <Sparkles size={16} />
              Explore Demo Mode
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
