import { useCallback, useEffect, useState } from 'react';
import { Mic, Play, Plus, RefreshCw, Save, Trash2, Volume2 } from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { VoiceOverview, VoiceSettings, VoiceTerm } from '../api/types.ts';

export interface VoiceAdminPanelProps {
  client: AcornClient;
  demoMode: boolean;
}

const DEMO_OVERVIEW: VoiceOverview = {
  status: { state: 'ok', message: 'Demo voice pipeline ready' },
  settings: {
    voiceId: 'alloy',
    voiceName: 'Alloy',
    model: 'default',
    language: 'en',
    secondLanguage: '',
    speed: 1.0,
    interruptions: true,
    talker: 'default',
    answer: 'all',
    callWords: ['acorn', 'hey acorn'],
    listenWith: 'local',
    speakWith: 'elevenlabs',
  },
  models: [
    { id: 'default', name: 'Default', description: 'Balanced latency and quality' },
    { id: 'turbo', name: 'Turbo', description: 'Lowest response latency' },
  ],
  talkers: [
    { id: 'default', name: 'Default Talker', available: true },
  ],
  providers: [
    { id: 'local', name: 'Local Whisper', ready: true },
    { id: 'elevenlabs', name: 'ElevenLabs', ready: true },
  ],
  voicePrint: { taught: false },
};

const DEMO_VOICES = [
  { id: 'alloy', name: 'Alloy', category: 'neutral' },
  { id: 'rachel', name: 'Rachel', category: 'warm' },
];

const DEMO_TERMS: VoiceTerm[] = [
  { id: 'term-demo-1', term: 'Acorn', say: 'AY-corn', heard: ['a corn', 'acorns'] },
];

export function VoiceAdminPanel({ client, demoMode }: VoiceAdminPanelProps) {
  const [overview, setOverview] = useState<VoiceOverview | null>(null);
  const [draft, setDraft] = useState<VoiceSettings | null>(null);
  const [callWordsText, setCallWordsText] = useState('');
  const [voices, setVoices] = useState<{ id: string; name: string; category?: string }[]>([]);
  const [terms, setTerms] = useState<VoiceTerm[]>([]);
  const [testResult, setTestResult] = useState<string | null>(null);

  const [newTerm, setNewTerm] = useState('');
  const [newSay, setNewSay] = useState('');
  const [newHeard, setNewHeard] = useState('');

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadVoices = useCallback(
    async (provider?: string) => {
      if (demoMode) {
        setVoices(DEMO_VOICES);
        return;
      }
      try {
        const list = await client.getVoiceVoices(provider || undefined);
        setVoices(list);
      } catch {
        setVoices([]);
      }
    },
    [client, demoMode],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setOverview(DEMO_OVERVIEW);
      setDraft({ ...DEMO_OVERVIEW.settings });
      setCallWordsText(DEMO_OVERVIEW.settings.callWords.join(', '));
      setVoices(DEMO_VOICES);
      setTerms(DEMO_TERMS);
      setLoading(false);
      return;
    }
    try {
      const [ov, termList] = await Promise.all([
        client.getVoiceOverview(),
        client.getVoiceTerms(),
      ]);
      setOverview(ov);
      setDraft({ ...ov.settings });
      setCallWordsText((ov.settings.callWords ?? []).join(', '));
      setTerms(termList);
      await loadVoices(ov.settings.speakWith);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load voice settings.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode, loadVoices]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setBusyKey('save');
    setError(null);
    const callWords = callWordsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload: Partial<VoiceSettings> = {
      ...draft,
      callWords,
    };
    try {
      if (demoMode) {
        setOverview((prev) =>
          prev ? { ...prev, settings: { ...prev.settings, ...payload } } : prev,
        );
      } else {
        const updated = await client.patchVoiceSettings(payload);
        setDraft(updated);
        setCallWordsText((updated.callWords ?? []).join(', '));
        setOverview((prev) => (prev ? { ...prev, settings: updated } : prev));
      }
      setNotice('Voice settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save voice settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestVoice = async () => {
    setBusyKey('test');
    setError(null);
    setTestResult(null);
    try {
      if (demoMode) {
        setTestResult('Demo voice test OK (latency: 180ms).');
      } else {
        const res = await client.testVoice();
        setTestResult(JSON.stringify(res, null, 2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim()) return;
    setBusyKey('add-term');
    setError(null);
    const heard = newHeard
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (demoMode) {
        setTerms((prev) => [
          ...prev,
          { id: `term-demo-${Date.now()}`, term: newTerm.trim(), say: newSay.trim(), heard },
        ]);
      } else {
        const created = await client.createVoiceTerm({
          term: newTerm.trim(),
          say: newSay.trim() || undefined,
          heard,
        });
        setTerms((prev) => [...prev, created]);
      }
      setNewTerm('');
      setNewSay('');
      setNewHeard('');
      setNotice('Pronunciation term added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add pronunciation term.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTerm = async (id: string) => {
    setBusyKey(`del-term-${id}`);
    setError(null);
    try {
      if (!demoMode) await client.deleteVoiceTerm(id);
      setTerms((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete term.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Configure voice providers, speech output, wake words, and pronunciation hints.
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {error ? <div className="error-banner">{error}</div> : null}
      {notice ? (
        <div
          className="panel-card"
          style={{ padding: '10px 12px', fontSize: 13, borderColor: 'var(--success)', color: 'var(--success)' }}
        >
          {notice}
        </div>
      ) : null}

      {overview && draft ? (
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0 }}>
              <Volume2 size={16} color="var(--accent)" /> Voice Pipeline Settings
            </h3>
            <div className="badge-row">
              <span
                className={`risk-badge ${
                  overview.status.state === 'ok' || overview.status.state === 'ready'
                    ? 'risk-low'
                    : 'risk-medium'
                }`}
              >
                {overview.status.state}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busyKey === 'test'}
                onClick={() => void handleTestVoice()}
              >
                <Play size={12} /> Test Voice
              </button>
            </div>
          </div>

          {overview.status.message ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
              {overview.status.message}
              {overview.status.hint ? ` — ${overview.status.hint}` : ''}
            </div>
          ) : null}

          {testResult ? (
            <pre
              style={{
                margin: '0 0 12px',
                padding: 10,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
                overflowX: 'auto',
              }}
            >
              {testResult}
            </pre>
          ) : null}

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: 10,
              }}
            >
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-listen">Listen Provider (STT)</label>
                <select
                  id="voice-listen"
                  className="text-input"
                  value={draft.listenWith}
                  onChange={(e) => setDraft((p) => (p ? { ...p, listenWith: e.target.value } : p))}
                >
                  {overview.providers.map((prov) => (
                    <option key={prov.id} value={prov.id}>
                      {prov.name} {!prov.ready ? '(not ready)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-speak">Speak Provider (TTS)</label>
                <select
                  id="voice-speak"
                  className="text-input"
                  value={draft.speakWith}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDraft((p) => (p ? { ...p, speakWith: next } : p));
                    void loadVoices(next);
                  }}
                >
                  {overview.providers.map((prov) => (
                    <option key={prov.id} value={prov.id}>
                      {prov.name} {!prov.ready ? '(not ready)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-id">Voice</label>
                <select
                  id="voice-id"
                  className="text-input"
                  value={draft.voiceId}
                  onChange={(e) => {
                    const v = voices.find((item) => item.id === e.target.value);
                    setDraft((p) =>
                      p
                        ? { ...p, voiceId: e.target.value, voiceName: v?.name ?? e.target.value }
                        : p,
                    );
                  }}
                >
                  {voices.length === 0 ? (
                    <option value={draft.voiceId}>{draft.voiceName || draft.voiceId || 'Default'}</option>
                  ) : (
                    voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} {v.category ? `(${v.category})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-model">Voice Model</label>
                <select
                  id="voice-model"
                  className="text-input"
                  value={draft.model}
                  onChange={(e) => setDraft((p) => (p ? { ...p, model: e.target.value } : p))}
                >
                  {overview.models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-talker">Talker</label>
                <select
                  id="voice-talker"
                  className="text-input"
                  value={draft.talker}
                  onChange={(e) => setDraft((p) => (p ? { ...p, talker: e.target.value } : p))}
                >
                  {overview.talkers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {!t.available ? '(unavailable)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-answer">Answer Mode</label>
                <select
                  id="voice-answer"
                  className="text-input"
                  value={draft.answer}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, answer: e.target.value as VoiceSettings['answer'] } : p))
                  }
                >
                  <option value="all">Answer all speech</option>
                  <option value="name">Only when called by name</option>
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-lang">Primary Language</label>
                <input
                  id="voice-lang"
                  className="text-input"
                  placeholder="en, de, auto"
                  value={draft.language}
                  onChange={(e) => setDraft((p) => (p ? { ...p, language: e.target.value } : p))}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-lang2">Secondary Language</label>
                <input
                  id="voice-lang2"
                  className="text-input"
                  placeholder="Optional"
                  value={draft.secondLanguage}
                  onChange={(e) => setDraft((p) => (p ? { ...p, secondLanguage: e.target.value } : p))}
                />
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
                alignItems: 'center',
              }}
            >
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-speed">Speed: {draft.speed.toFixed(2)}×</label>
                <input
                  id="voice-speed"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={draft.speed}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, speed: Number(e.target.value) } : p))
                  }
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="voice-words">Call Words (comma-separated)</label>
                <input
                  id="voice-words"
                  className="text-input"
                  placeholder="acorn, hey acorn"
                  value={callWordsText}
                  onChange={(e) => setCallWordsText(e.target.value)}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={draft.interruptions}
                  onChange={(e) =>
                    setDraft((p) => (p ? { ...p, interruptions: e.target.checked } : p))
                  }
                />
                Allow barge-in interruptions
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Voice print: {overview.voicePrint?.taught ? `Taught (${overview.voicePrint.at ?? 'active'})` : 'Not enrolled'}
              </span>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busyKey === 'save'}
              >
                <Save size={13} /> Save Voice Settings
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="panel-card" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {loading ? 'Loading voice configuration…' : 'Voice settings unavailable.'}
        </div>
      )}

      {/* Pronunciation Terms */}
      <div className="panel-card">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Mic size={16} color="var(--accent)" /> Pronunciation Terms
        </h3>
        <form
          onSubmit={handleAddTerm}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            alignItems: 'end',
            marginBottom: 14,
          }}
        >
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="term-word">Term</label>
            <input
              id="term-word"
              className="text-input"
              placeholder="Acorn"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="term-say">Say As</label>
            <input
              id="term-say"
              className="text-input"
              placeholder="AY-corn"
              value={newSay}
              onChange={(e) => setNewSay(e.target.value)}
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="term-heard">Misheard As (comma-separated)</label>
            <input
              id="term-heard"
              className="text-input"
              placeholder="a corn, acorns"
              value={newHeard}
              onChange={(e) => setNewHeard(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            style={{ height: 38 }}
            disabled={busyKey === 'add-term'}
          >
            <Plus size={13} /> Add Term
          </button>
        </form>

        {terms.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No custom pronunciation terms defined.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Term</th>
                <th>Say</th>
                <th>Heard Aliases</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {terms.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.term}</strong></td>
                  <td>{t.say || '—'}</td>
                  <td style={{ color: 'var(--text-muted)' }}>
                    {t.heard.length > 0 ? t.heard.join(', ') : '—'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyKey === `del-term-${t.id}`}
                      onClick={() => void handleDeleteTerm(t.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
