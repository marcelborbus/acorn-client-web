import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Check,
  Edit3,
  Eraser,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, MemoryImportItem, MemoryItem, MemoryReach } from '../api/types.ts';

export interface MemoryViewProps {
  client: AcornClient;
  bots: Bot[];
  memories: MemoryItem[];
  demoMode: boolean;
  initialBotId?: string;
  onMemoriesChanged: () => void;
}

export function MemoryView({
  client,
  bots,
  memories,
  demoMode,
  initialBotId,
  onMemoriesChanged,
}: MemoryViewProps) {
  const [filterBot, setFilterBot] = useState<string>(initialBotId ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MemoryItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [reach, setReach] = useState<MemoryReach | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add memory inline
  const [newContent, setNewContent] = useState('');
  const [newKind, setNewKind] = useState('fact');
  const [newShared, setNewShared] = useState(false);
  const [adding, setAdding] = useState(false);

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  // Import from ChatGPT / Claude modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importItems, setImportItems] = useState<MemoryImportItem[] | null>(null);
  const [importSelected, setImportSelected] = useState<Set<number>>(new Set());
  const [importMeta, setImportMeta] = useState<{ prose: boolean; leftOut: number } | null>(null);
  const [importing, setImporting] = useState(false);

  // Forget Everywhere modal
  const [forgetOpen, setForgetOpen] = useState(false);
  const [forgetBotId, setForgetBotId] = useState<string>(initialBotId ?? bots[0]?.id ?? '');
  const [forgetInput, setForgetInput] = useState('');
  const [forgetResult, setForgetResult] = useState<Record<string, unknown> | null>(null);
  const [forgetting, setForgetting] = useState(false);

  const botName = useCallback(
    (botId?: string) => {
      if (!botId) return 'Shared';
      return bots.find((b) => b.id === botId)?.name ?? botId;
    },
    [bots],
  );

  const loadReach = useCallback(
    async (botId: string) => {
      if (botId === 'all' || botId === 'shared') {
        setReach(null);
        return;
      }
      if (demoMode) {
        const botMems = memories.filter((m) => m.botId === botId);
        const used = botMems.reduce((sum, m) => sum + m.content.length, 0);
        setReach({
          budget: 4000,
          used,
          always: botMems.filter((m) => m.pinned).map((m) => m.id),
          leftOut: [],
          searchOnly: 0,
        });
        return;
      }
      try {
        setReach(await client.getMemoryReach(botId));
      } catch {
        setReach(null);
      }
    },
    [client, demoMode, memories],
  );

  useEffect(() => {
    void loadReach(filterBot);
  }, [filterBot, loadReach]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setError(null);
    if (demoMode) {
      const lower = q.toLowerCase();
      setSearchResults(
        memories.filter(
          (m) => m.content.toLowerCase().includes(lower) || m.key.toLowerCase().includes(lower),
        ),
      );
      return;
    }
    setSearching(true);
    try {
      const res = await client.searchMemories(q);
      setSearchResults(res.memories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async () => {
    const content = newContent.trim();
    if (!content) return;
    const targetBotId = filterBot !== 'all' && filterBot !== 'shared' ? filterBot : bots[0]?.id ?? '';
    if (!targetBotId) {
      setError('No bot available to attach memory to.');
      return;
    }
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg('Demo mode: memory would be saved.');
      setNewContent('');
      return;
    }
    setAdding(true);
    try {
      await client.createMemory(targetBotId, {
        content,
        kind: newKind,
        shared: filterBot === 'shared' || newShared,
      });
      setNewContent('');
      setStatusMsg('Memory added.');
      onMemoriesChanged();
      void loadReach(filterBot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add memory.');
    } finally {
      setAdding(false);
    }
  };

  const handleTogglePin = async (m: MemoryItem) => {
    setError(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: memory would be ${m.pinned ? 'unpinned' : 'pinned'}.`);
      return;
    }
    try {
      await client.patchMemory(m.id, { pinned: !m.pinned });
      onMemoriesChanged();
      void loadReach(filterBot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update pin state.');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const text = editingText.trim();
    if (!text) return;
    setError(null);
    if (demoMode) {
      setEditingId(null);
      setStatusMsg('Demo mode: memory edit simulated.');
      return;
    }
    try {
      await client.patchMemory(id, { content: text });
      setEditingId(null);
      setStatusMsg('Memory updated.');
      onMemoriesChanged();
      void loadReach(filterBot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update memory.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    if (demoMode) {
      setStatusMsg('Demo mode: memory deletion simulated.');
      return;
    }
    try {
      await client.deleteMemory(id);
      setStatusMsg('Memory deleted.');
      onMemoriesChanged();
      void loadReach(filterBot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete memory.');
    }
  };

  const handlePreviewImport = async () => {
    if (!importText.trim()) {
      setError('Paste exported memories from ChatGPT or Claude first.');
      return;
    }
    setError(null);
    const botId = filterBot !== 'all' && filterBot !== 'shared' ? filterBot : null;
    if (demoMode) {
      const lines = importText
        .split('\n')
        .map((l) => l.replace(/^[-*]\s*/, '').trim())
        .filter(Boolean);
      const mockItems: MemoryImportItem[] = lines.map((text) => ({ text, kind: 'fact' }));
      setImportItems(mockItems);
      setImportMeta({ prose: false, leftOut: 0 });
      setImportSelected(new Set(mockItems.map((_, idx) => idx)));
      return;
    }
    setImporting(true);
    try {
      const res = await client.previewMemoryImport(importText, botId);
      setImportItems(res.items);
      setImportMeta({ prose: res.prose, leftOut: res.leftOut });
      setImportSelected(new Set(res.items.map((_, idx) => (_.secret ? -1 : idx)).filter((i) => i >= 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview import.');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveImport = async () => {
    if (!importItems || importSelected.size === 0) return;
    setError(null);
    const botId = filterBot !== 'all' && filterBot !== 'shared' ? filterBot : null;
    const chosen = importItems
      .filter((_, idx) => importSelected.has(idx))
      .map((item) => ({ text: item.text, kind: item.kind }));
    if (demoMode) {
      setStatusMsg(`Demo mode: would import ${chosen.length} memory item(s).`);
      setImportOpen(false);
      return;
    }
    setImporting(true);
    try {
      await client.saveMemoryImport(botId, chosen);
      setStatusMsg(`Imported ${chosen.length} memory item(s).`);
      setImportOpen(false);
      setImportText('');
      setImportItems(null);
      onMemoriesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save imported memories.');
    } finally {
      setImporting(false);
    }
  };

  const handleForget = async (sure: boolean) => {
    const words = forgetInput
      .split(/[,\n]/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (!forgetBotId || words.length === 0) {
      setError('Select a bot and enter at least one word or phrase.');
      return;
    }
    setError(null);
    if (demoMode) {
      setForgetResult({ preview: !sure, words, matched: 0, note: 'Demo mode simulation.' });
      return;
    }
    setForgetting(true);
    try {
      const res = await client.forgetWords(forgetBotId, words, sure);
      setForgetResult(res);
      if (sure) {
        setStatusMsg(`Forgot references to: ${words.join(', ')}.`);
        onMemoriesChanged();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Forget operation failed.');
    } finally {
      setForgetting(false);
    }
  };

  const sourceList = searchResults ?? memories;
  const visible = sourceList.filter((m) => {
    if (filterBot === 'all') return true;
    if (filterBot === 'shared') return !m.botId;
    return m.botId === filterBot;
  });

  const reachPct = reach && reach.budget > 0 ? Math.min(100, Math.round((reach.used / reach.budget) * 100)) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <Brain size={20} color="var(--accent)" />
          <div>
            <h2>Memory</h2>
            <div className="stage-subtitle">
              {visible.length} shown • Persistent bot facts &amp; shared context
            </div>
          </div>
        </div>
        <div className="badge-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setError(null);
              setImportItems(null);
              setImportOpen(true);
            }}
          >
            <Upload size={13} /> Import from ChatGPT/Claude
          </button>
          <button
            type="button"
            className="btn-quiet-danger"
            style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => {
              setError(null);
              setForgetResult(null);
              setForgetBotId(filterBot !== 'all' && filterBot !== 'shared' ? filterBot : bots[0]?.id ?? '');
              setForgetOpen(true);
            }}
          >
            <Eraser size={13} /> Forget Everywhere
          </button>
        </div>
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {error ? <div className="error-banner" style={{ marginBottom: 0 }}>{error}</div> : null}
        {statusMsg ? (
          <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--accent-soft)', border: '1px solid var(--border)', fontSize: 12.5 }}>
            {statusMsg}
          </div>
        ) : null}

        {/* Filter & Search */}
        <div className="panel-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="badge-row">
            <button type="button" className={`chip ${filterBot === 'all' ? 'active' : ''}`} onClick={() => setFilterBot('all')}>
              All
            </button>
            <button type="button" className={`chip ${filterBot === 'shared' ? 'active' : ''}`} onClick={() => setFilterBot('shared')}>
              Shared
            </button>
            {bots.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip ${filterBot === b.id ? 'active' : ''}`}
                onClick={() => setFilterBot(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, minWidth: 260, flex: '0 1 340px' }}>
            <input
              className="text-input"
              style={{ padding: '6px 10px', fontSize: 13 }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch();
              }}
              placeholder="Search memories…"
            />
            <button type="button" className="btn btn-sm" disabled={searching} onClick={() => void handleSearch()}>
              <Search size={13} />
            </button>
            {searchResults !== null ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                }}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Memory Reach Meter */}
        {reach ? (
          <div className="panel-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>Memory Reach — {botName(filterBot)}</h3>
              <span className="stage-subtitle">
                {reach.used.toLocaleString()} / {reach.budget.toLocaleString()} ({reachPct}%)
              </span>
            </div>
            <div style={{ width: '100%', height: 10, borderRadius: 99, background: 'var(--bg-subtle)', overflow: 'hidden', border: '1px solid var(--border)' }}>
              <div
                style={{
                  width: `${reachPct}%`,
                  height: '100%',
                  background: reachPct > 90 ? 'var(--danger)' : reachPct > 70 ? 'var(--warn)' : 'var(--accent)',
                  transition: 'width 0.2s',
                }}
              />
            </div>
            <div className="badge-row" style={{ marginTop: 8 }}>
              <span className="chip">{reach.always.length} always loaded</span>
              <span className="chip">{reach.leftOut.length} left out</span>
              <span className="chip">{reach.searchOnly} search-only</span>
            </div>
          </div>
        ) : null}

        {/* Add Memory */}
        <div className="panel-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            className="text-input"
            style={{ flex: '1 1 260px', padding: '7px 10px', fontSize: 13.5 }}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAdd();
            }}
            placeholder="Add a persistent fact, preference, or instruction…"
          />
          <select
            className="text-input"
            style={{ width: 120, padding: '7px 10px', fontSize: 13 }}
            value={newKind}
            onChange={(e) => setNewKind(e.target.value)}
          >
            <option value="fact">fact</option>
            <option value="core">core</option>
            <option value="preference">preference</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={filterBot === 'shared' || newShared}
              disabled={filterBot === 'shared'}
              onChange={(e) => setNewShared(e.target.checked)}
            />
            Shared
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={adding || !newContent.trim()} onClick={() => void handleAdd()}>
            <Plus size={13} /> Add
          </button>
        </div>

        {/* Memory List */}
        <div className="panel-card" style={{ padding: 0, overflowX: 'auto' }}>
          {visible.length === 0 ? (
            <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 13.5 }}>
              No memories match the current filter.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pin</th>
                  <th>Scope</th>
                  <th>Kind</th>
                  <th>Content</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <button
                        type="button"
                        className={`chip ${m.pinned ? 'active' : ''}`}
                        onClick={() => void handleTogglePin(m)}
                        title={m.pinned ? 'Unpin' : 'Pin'}
                      >
                        <Pin size={11} />
                      </button>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{botName(m.botId)}</td>
                    <td><span className="chip">{m.key}</span></td>
                    <td style={{ minWidth: 260 }}>
                      {editingId === m.id ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            className="text-input"
                            style={{ padding: '5px 8px', fontSize: 13 }}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveEdit(m.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSaveEdit(m.id)}>
                            <Check size={12} />
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => setEditingId(null)}>
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: 13.5 }}>{m.content}</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {new Date(m.updatedAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div className="badge-row">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setEditingId(m.id);
                            setEditingText(m.content);
                          }}
                          title="Edit"
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn-quiet-danger"
                          style={{ padding: '4px 8px', fontSize: 12 }}
                          onClick={() => void handleDelete(m.id)}
                          title="Delete"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Import from ChatGPT / Claude Modal */}
      {importOpen ? (
        <div className="modal-backdrop" onClick={() => setImportOpen(false)}>
          <div className="modal-panel" style={{ width: 'min(640px, 100%)', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Import from ChatGPT / Claude</h3>
              <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="form-field">
              <label htmlFor="mem-imp-text">Paste exported memory text</label>
              <textarea
                id="mem-imp-text"
                className="text-input"
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste bullet points or paragraphs exported from ChatGPT or Claude…"
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={importing || !importText.trim()}
                onClick={() => void handlePreviewImport()}
              >
                {importing && !importItems ? 'Analyzing…' : 'Preview Items'}
              </button>
            </div>

            {importItems ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {importMeta ? (
                  <div className="stage-subtitle">
                    Found {importItems.length} item(s)
                    {importMeta.leftOut > 0 ? ` • ${importMeta.leftOut} left out` : ''}
                    {importMeta.prose ? ' • Parsed from prose' : ''}
                  </div>
                ) : null}
                <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {importItems.map((item, idx) => (
                    <label
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        padding: 8,
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-subtle)',
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={importSelected.has(idx)}
                        onChange={() => {
                          setImportSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(idx)) next.delete(idx);
                            else next.add(idx);
                            return next;
                          });
                        }}
                      />
                      <span style={{ flex: 1 }}>{item.text}</span>
                      <span className="chip">{item.kind}</span>
                      {item.secret ? <span className="chip active">secret?</span> : null}
                      {item.known ? <span className="chip">known</span> : null}
                    </label>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setImportOpen(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn-caramel"
                    disabled={importing || importSelected.size === 0}
                    onClick={() => void handleSaveImport()}
                  >
                    {importing ? 'Saving…' : `Save Selected (${importSelected.size})`}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Forget Everywhere Modal */}
      {forgetOpen ? (
        <div className="modal-backdrop" onClick={() => setForgetOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Forget Everywhere</h3>
              <button type="button" className="btn btn-sm" onClick={() => setForgetOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="form-field">
              <label htmlFor="fg-bot">Bot</label>
              <select
                id="fg-bot"
                className="text-input"
                value={forgetBotId}
                onChange={(e) => setForgetBotId(e.target.value)}
              >
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="fg-words">Words or phrases (comma or newline separated)</label>
              <textarea
                id="fg-words"
                className="text-input"
                rows={3}
                value={forgetInput}
                onChange={(e) => setForgetInput(e.target.value)}
                placeholder="project-apollo, old-email@example.com"
              />
            </div>
            {forgetResult ? (
              <div className="panel-card" style={{ marginBottom: 12, padding: 10 }}>
                <pre style={{ margin: 0, fontSize: 12, fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap' }}>
                  {JSON.stringify(forgetResult, null, 2)}
                </pre>
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" disabled={forgetting} onClick={() => void handleForget(false)}>
                Preview
              </button>
              <button type="button" className="btn btn-danger btn-sm" disabled={forgetting} onClick={() => void handleForget(true)}>
                <Eraser size={13} /> Forget Permanently
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
