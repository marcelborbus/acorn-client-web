import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileCode2,
  FolderInput,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Skill, SkillDetail, SkillImport } from '../api/types.ts';

export interface SkillsViewProps {
  client: AcornClient;
  skills: Skill[];
  demoMode: boolean;
  onSkillsChanged: () => void;
}

const DEFAULT_SKILL_MD = `---
name: my-skill
description: Short description of what this skill helps bots do.
---

# Instructions

Describe the steps and tools for this skill.
`;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SkillsView({ client, skills, demoMode, onSkillsChanged }: SkillsViewProps) {
  const [selectedName, setSelectedName] = useState<string>(skills[0]?.name ?? '');
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [editorText, setEditorText] = useState('');
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'content' | 'url'>('content');
  const [createContent, setCreateContent] = useState(DEFAULT_SKILL_MD);
  const [createUrl, setCreateUrl] = useState('');
  const [creating, setCreating] = useState(false);

  // Import Folder/Repo modal
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importPreview, setImportPreview] = useState<SkillImport | null>(null);
  const [selectedImports, setSelectedImports] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  // Update check preview
  const [updatePreview, setUpdatePreview] = useState<SkillImport | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // Skill file preview
  const [previewedFile, setPreviewedFile] = useState<{ path: string; content: string } | null>(null);
  const [loadingFilePreview, setLoadingFilePreview] = useState(false);

  // Import file preview
  const [importFilePreview, setImportFilePreview] = useState<{ path: string; content: string } | null>(null);
  const [loadingImportFile, setLoadingImportFile] = useState(false);

  const loadDetail = useCallback(
    async (name: string) => {
      if (!name) {
        setDetail(null);
        setEditorText('');
        return;
      }
      setError(null);
      setUpdatePreview(null);
      setPreviewedFile(null);
      if (demoMode) {
        const s = skills.find((x) => x.name === name);
        if (!s) return;
        const content = `---\nname: ${s.name}\ndescription: ${s.description}\n---\n\n# ${s.name}\n\n${s.description}\n`;
        setDetail({
          ...s,
          content,
          files: [{ path: 'SKILL.md', size: content.length, text: true }],
        });
        setEditorText(content);
        return;
      }
      setLoadingDetail(true);
      try {
        const d = await client.getSkill(name);
        setDetail(d);
        setEditorText(d.content);
      } catch (err) {
        setError(err instanceof Error ? err.message : `Failed to load skill "${name}".`);
      } finally {
        setLoadingDetail(false);
      }
    },
    [client, demoMode, skills],
  );

  useEffect(() => {
    if (!selectedName && skills[0]?.name) {
      setSelectedName(skills[0].name);
    }
  }, [selectedName, skills]);

  useEffect(() => {
    if (selectedName) {
      void loadDetail(selectedName);
    }
  }, [selectedName, loadDetail]);

  const handleSave = async () => {
    if (!detail) return;
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setDetail({ ...detail, content: editorText });
      setStatusMsg(`Demo mode: saved "${detail.name}" locally.`);
      return;
    }
    setSaving(true);
    try {
      await client.updateSkill(detail.name, editorText);
      setDetail({ ...detail, content: editorText });
      setStatusMsg(`Saved SKILL.md for "${detail.name}".`);
      onSkillsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save skill.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: "${detail.name}" would be deleted.`);
      return;
    }
    try {
      await client.deleteSkill(detail.name);
      setStatusMsg(`Deleted skill "${detail.name}".`);
      setDetail(null);
      setEditorText('');
      const remaining = skills.filter((s) => s.name !== detail.name);
      setSelectedName(remaining[0]?.name ?? '');
      onSkillsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete skill.');
    }
  };

  const handleCheckUpdate = async () => {
    if (!detail) return;
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: "${detail.name}" is up to date.`);
      return;
    }
    setCheckingUpdate(true);
    try {
      const preview = await client.checkSkillUpdate(detail.name);
      setUpdatePreview(preview);
      if (preview.skills.every((s) => s.same)) {
        setStatusMsg(`"${detail.name}" is already up to date.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check for updates.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!updatePreview || !detail) return;
    setError(null);
    try {
      const names = updatePreview.skills.map((s) => s.name);
      await client.installSkillImport(updatePreview.id, names, names);
      setUpdatePreview(null);
      setStatusMsg(`Updated "${detail.name}".`);
      onSkillsChanged();
      await loadDetail(detail.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to install update.');
    }
  };

  const handleCreate = async () => {
    setError(null);
    setStatusMsg(null);
    if (createMode === 'url' && !createUrl.trim()) {
      setError('Please enter a URL.');
      return;
    }
    if (createMode === 'content' && !createContent.trim()) {
      setError('SKILL.md content cannot be empty.');
      return;
    }
    if (demoMode) {
      setStatusMsg('Demo mode: skill creation simulated.');
      setCreateOpen(false);
      return;
    }
    setCreating(true);
    try {
      const created = await client.createSkill(
        createMode === 'url' ? { url: createUrl.trim() } : { content: createContent },
      );
      setCreateOpen(false);
      setCreateUrl('');
      setCreateContent(DEFAULT_SKILL_MD);
      setStatusMsg(`Created skill "${created.name}".`);
      onSkillsChanged();
      setSelectedName(created.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create skill.');
    } finally {
      setCreating(false);
    }
  };

  const handlePreviewSkillFile = async (filePath: string) => {
    if (!detail) return;
    setError(null);
    if (demoMode) {
      setPreviewedFile({
        path: filePath,
        content: filePath === 'SKILL.md' ? detail.content : `Demo preview for ${filePath}`,
      });
      return;
    }
    setLoadingFilePreview(true);
    try {
      const content = await client.getSkillFile(detail.name, filePath);
      setPreviewedFile({ path: filePath, content });
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load file "${filePath}".`);
    } finally {
      setLoadingFilePreview(false);
    }
  };

  const handlePreviewImportFile = async (filePath: string) => {
    if (!importPreview) return;
    setError(null);
    if (demoMode) {
      setImportFilePreview({
        path: filePath,
        content: `Demo preview for imported file ${filePath}`,
      });
      return;
    }
    setLoadingImportFile(true);
    try {
      const content = await client.getSkillImportFile(importPreview.id, filePath);
      setImportFilePreview({ path: filePath, content });
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to preview import file "${filePath}".`);
    } finally {
      setLoadingImportFile(false);
    }
  };

  const handlePreviewImport = async () => {
    if (!importUrl.trim()) {
      setError('Enter a repository or folder URL.');
      return;
    }
    setError(null);
    setImportFilePreview(null);
    if (demoMode) {
      const mock: SkillImport = {
        id: 'demo-import',
        origin: { url: importUrl.trim() },
        skills: [
          {
            name: 'demo-imported-skill',
            description: 'Previewed skill from demo mode import.',
            folder: 'skills/demo',
            files: [{ path: 'SKILL.md', size: 420, text: true }],
            installed: false,
            same: false,
            edited: false,
          },
        ],
        problems: [],
      };
      setImportPreview(mock);
      setSelectedImports(new Set(mock.skills.map((s) => s.name)));
      return;
    }
    setImporting(true);
    try {
      const preview = await client.importSkillUrl(importUrl.trim());
      setImportPreview(preview);
      setSelectedImports(new Set(preview.skills.filter((s) => !s.same).map((s) => s.name)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect URL.');
    } finally {
      setImporting(false);
    }
  };

  const handleInstallImport = async () => {
    if (!importPreview || selectedImports.size === 0) return;
    setError(null);
    setImportFilePreview(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: would install ${Array.from(selectedImports).join(', ')}.`);
      setImportOpen(false);
      setImportPreview(null);
      return;
    }
    setImporting(true);
    try {
      const chosen = Array.from(selectedImports);
      const replace = importPreview.skills.filter((s) => s.installed && selectedImports.has(s.name)).map((s) => s.name);
      await client.installSkillImport(importPreview.id, chosen, replace);
      setStatusMsg(`Installed ${chosen.length} skill(s).`);
      setImportOpen(false);
      setImportPreview(null);
      setImportUrl('');
      onSkillsChanged();
      if (chosen[0]) setSelectedName(chosen[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to install skills.');
    } finally {
      setImporting(false);
    }
  };

  const toggleImportItem = (name: string) => {
    setSelectedImports((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const isDirty = detail !== null && editorText !== detail.content;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <Wrench size={20} color="var(--accent)" />
          <div>
            <h2>Skills</h2>
            <div className="stage-subtitle">
              {skills.length} installed • Reusable SKILL.md playbooks
            </div>
          </div>
        </div>
        <div className="badge-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setError(null);
              setImportPreview(null);
              setImportFilePreview(null);
              setImportOpen(true);
            }}
          >
            <FolderInput size={13} /> Import Folder/Repo
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setError(null);
              setCreateOpen(true);
            }}
          >
            <Plus size={14} /> New Skill
          </button>
        </div>
      </header>

      {error ? (
        <div style={{ padding: '10px 20px 0' }}>
          <div className="error-banner" style={{ marginBottom: 0 }}>{error}</div>
        </div>
      ) : null}
      {statusMsg ? (
        <div style={{ padding: '8px 20px', fontSize: 12.5, background: 'var(--accent-soft)', borderBottom: '1px solid var(--border)' }}>
          {statusMsg}
        </div>
      ) : null}

      <div className="split-view">
        <div className="split-list">
          {skills.length === 0 ? (
            <div className="stage-subtitle" style={{ padding: 10 }}>No skills installed.</div>
          ) : (
            skills.map((s) => (
              <button
                key={s.name}
                type="button"
                className={`chat-row ${selectedName === s.name ? 'active' : ''}`}
                onClick={() => setSelectedName(s.name)}
              >
                <div className="chat-row-meta">
                  <div className="chat-row-name">{s.name}</div>
                  <div className="chat-row-preview">{s.description || s.source || 'SKILL.md'}</div>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="split-detail">
          {loadingDetail ? (
            <div className="stage-subtitle">Loading skill…</div>
          ) : detail ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ margin: 0 }}>{detail.name}</h2>
                  <div className="stage-subtitle">{detail.description}</div>
                  {detail.origin?.url ? (
                    <div className="stage-subtitle" style={{ marginTop: 4 }}>
                      Origin: {detail.origin.url}
                      {detail.origin.commit ? ` (${detail.origin.commit.slice(0, 7)})` : ''}
                    </div>
                  ) : null}
                </div>
                <div className="badge-row">
                  {detail.origin?.url ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={checkingUpdate}
                      onClick={() => void handleCheckUpdate()}
                    >
                      <RefreshCw size={12} /> {checkingUpdate ? 'Checking…' : 'Check Update'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-caramel"
                    style={{ padding: '5px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    disabled={saving || !isDirty}
                    onClick={() => void handleSave()}
                  >
                    <Save size={12} /> {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    className="btn-quiet-danger"
                    style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>

              {updatePreview && updatePreview.skills.some((s) => !s.same) ? (
                <div className="panel-card" style={{ borderColor: 'var(--accent)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <strong>Update available</strong>
                      <div className="stage-subtitle">
                        {updatePreview.skills.map((s) => s.name).join(', ')} has remote changes.
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleApplyUpdate()}>
                      <Download size={12} /> Install Update
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="panel-card">
                <h3>Files ({detail.files.length})</h3>
                {detail.files.length === 0 ? (
                  <div className="stage-subtitle">No files listed.</div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Path</th>
                        <th>Size</th>
                        <th>Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.files.map((f) => {
                        const isActive = previewedFile?.path === f.path;
                        return (
                          <tr key={f.path} style={{ background: isActive ? 'var(--accent-soft)' : undefined }}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>
                              <button
                                type="button"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  border: 'none',
                                  background: 'transparent',
                                  padding: 0,
                                  cursor: 'pointer',
                                  color: 'var(--accent)',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: 12.5,
                                  textDecoration: 'underline',
                                }}
                                onClick={() => void handlePreviewSkillFile(f.path)}
                              >
                                <FileCode2 size={13} />
                                {f.path}
                              </button>
                            </td>
                            <td style={{ color: 'var(--text-muted)' }}>{formatSize(f.size)}</td>
                            <td>
                              <div className="badge-row">
                                {f.program ? <span className="chip">program</span> : null}
                                {f.text ? <span className="chip">text</span> : null}
                                {f.change ? <span className="chip active">{f.change}</span> : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {loadingFilePreview ? (
                  <div className="stage-subtitle" style={{ marginTop: 10 }}>Loading file preview…</div>
                ) : previewedFile ? (
                  <div
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{previewedFile.path}</strong>
                      <button type="button" className="btn btn-sm" onClick={() => setPreviewedFile(null)}>
                        <X size={12} /> Close
                      </button>
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        maxHeight: 280,
                        overflow: 'auto',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12,
                        lineHeight: 1.45,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {previewedFile.content}
                    </pre>
                  </div>
                ) : null}
              </div>

              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0 }}>SKILL.md</h3>
                  {isDirty ? <span className="chip active">unsaved changes</span> : null}
                </div>
                <textarea
                  className="text-input"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: 1.5, minHeight: 300, resize: 'vertical' }}
                  value={editorText}
                  onChange={(e) => setEditorText(e.target.value)}
                />
              </div>
            </>
          ) : (
            <div className="stage-subtitle">Select a skill from the list or create a new one.</div>
          )}
        </div>
      </div>

      {/* Create Skill Modal */}
      {createOpen ? (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>New Skill</h3>
              <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="badge-row" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`chip ${createMode === 'content' ? 'active' : ''}`}
                onClick={() => setCreateMode('content')}
              >
                From SKILL.md
              </button>
              <button
                type="button"
                className={`chip ${createMode === 'url' ? 'active' : ''}`}
                onClick={() => setCreateMode('url')}
              >
                From URL
              </button>
            </div>
            {createMode === 'content' ? (
              <div className="form-field">
                <label htmlFor="sk-md">SKILL.md Content</label>
                <textarea
                  id="sk-md"
                  className="text-input"
                  rows={10}
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
                  value={createContent}
                  onChange={(e) => setCreateContent(e.target.value)}
                />
              </div>
            ) : (
              <div className="form-field">
                <label htmlFor="sk-url">SKILL.md URL</label>
                <input
                  id="sk-url"
                  className="text-input"
                  value={createUrl}
                  onChange={(e) => setCreateUrl(e.target.value)}
                  placeholder="https://example.com/SKILL.md"
                />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="button" className="btn-caramel" disabled={creating} onClick={() => void handleCreate()}>
                {creating ? 'Creating…' : 'Create Skill'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Import Folder / Repo Modal */}
      {importOpen ? (
        <div className="modal-backdrop" onClick={() => setImportOpen(false)}>
          <div className="modal-panel" style={{ width: 'min(620px, 100%)', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Import Folder / Repository</h3>
              <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <input
                className="text-input"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="https://github.com/org/skills-repo"
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={importing}
                onClick={() => void handlePreviewImport()}
              >
                {importing && !importPreview ? 'Loading…' : 'Preview'}
              </button>
            </div>
            {importPreview ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {importPreview.problems.length > 0 ? (
                  <div className="error-banner" style={{ marginBottom: 0 }}>
                    {importPreview.problems.map((p, i) => (
                      <div key={i}>
                        <strong>{p.folder}:</strong> {p.reason}
                      </div>
                    ))}
                  </div>
                ) : null}
                {importPreview.skills.length === 0 ? (
                  <div className="stage-subtitle">No skills found at that URL.</div>
                ) : (
                  importPreview.skills.map((item) => (
                    <label
                      key={item.name}
                      className="panel-card"
                      style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: 12, cursor: 'pointer' }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedImports.has(item.name)}
                        onChange={() => toggleImportItem(item.name)}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                          {item.name}
                          {item.installed ? <span className="chip">installed</span> : null}
                          {item.same ? <span className="chip">same</span> : null}
                          {item.edited ? <span className="chip active">edited</span> : null}
                        </div>
                        <div className="stage-subtitle">{item.description}</div>
                        <div className="stage-subtitle" style={{ fontSize: 11.5 }}>
                          {item.folder} • {item.files.length} file(s)
                        </div>
                        {item.files.length > 0 ? (
                          <div className="badge-row" style={{ marginTop: 6 }}>
                            {item.files.map((f) => (
                              <button
                                key={f.path}
                                type="button"
                                className={`chip ${importFilePreview?.path === f.path ? 'active' : ''}`}
                                style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handlePreviewImportFile(f.path);
                                }}
                              >
                                {f.path}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </label>
                  ))
                )}
                {loadingImportFile ? (
                  <div className="stage-subtitle">Loading file preview…</div>
                ) : importFilePreview ? (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{importFilePreview.path}</strong>
                      <button type="button" className="btn btn-sm" onClick={() => setImportFilePreview(null)}>
                        <X size={12} /> Close
                      </button>
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        maxHeight: 240,
                        overflow: 'auto',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {importFilePreview.content}
                    </pre>
                  </div>
                ) : null}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setImportOpen(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn-caramel"
                    disabled={importing || selectedImports.size === 0}
                    onClick={() => void handleInstallImport()}
                  >
                    {importing ? 'Installing…' : `Install Selected (${selectedImports.size})`}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
