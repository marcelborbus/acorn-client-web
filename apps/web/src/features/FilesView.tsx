import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  Download,
  File as FileIcon,
  FileText,
  Folder,
  FolderPlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { Bot, FileEntry, FileHit } from '../api/types.ts';

export interface FilesViewProps {
  client: AcornClient;
  bots: Bot[];
  demoMode: boolean;
}

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif',
  'mp3', 'wav', 'ogg', 'flac', 'm4a', 'mp4', 'webm', 'mov',
  'zip', 'tar', 'gz', '7z', 'pdf', 'woff', 'woff2', 'ttf', 'wasm',
]);

function normalizePath(p: string): string {
  const cleaned = `/${p}`.replace(/\/+/g, '/');
  return cleaned.length > 1 ? cleaned.replace(/\/+$/, '') : '/';
}

function joinPath(dir: string, name: string): string {
  const base = normalizePath(dir);
  return base === '/' ? `/${name}` : `${base}/${name}`;
}

function parentPath(p: string): string {
  const norm = normalizePath(p);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return idx <= 0 ? '/' : norm.slice(0, idx);
}

function formatBytes(size?: number): string {
  if (typeof size !== 'number' || !Number.isFinite(size)) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function isLikelyBinary(entry: FileEntry): boolean {
  if (entry.mimeType) {
    if (
      entry.mimeType.startsWith('image/') ||
      entry.mimeType.startsWith('audio/') ||
      entry.mimeType.startsWith('video/') ||
      entry.mimeType === 'application/pdf' ||
      entry.mimeType === 'application/zip' ||
      entry.mimeType === 'application/octet-stream'
    ) {
      return true;
    }
  }
  const dot = entry.name.lastIndexOf('.');
  if (dot >= 0) {
    const ext = entry.name.slice(dot + 1).toLowerCase();
    return BINARY_EXTENSIONS.has(ext);
  }
  return false;
}

interface DemoNode {
  isDir: boolean;
  content?: string;
  updatedLabel: string;
}

function createInitialDemoFs(bots: Bot[]): Record<string, Record<string, DemoNode>> {
  const now = new Date().toLocaleDateString();
  const fs: Record<string, Record<string, DemoNode>> = {
    shared: {
      '/notes': { isDir: true, updatedLabel: now },
      '/notes/welcome.md': {
        isDir: false,
        content: '# Shared Workspace\n\nFiles here are accessible to all bots.\n',
        updatedLabel: now,
      },
      '/roadmap.md': {
        isDir: false,
        content: '## Q1 Goals\n- Ship Inbox, Tasks, and Files views\n- Polish inline editing\n',
        updatedLabel: now,
      },
    },
  };
  for (const bot of bots) {
    fs[`bot:${bot.id}`] = {
      '/drafts': { isDir: true, updatedLabel: now },
      '/README.md': {
        isDir: false,
        content: `# ${bot.name} Workspace\n\nPrivate files for ${bot.name}.\n`,
        updatedLabel: now,
      },
    };
  }
  return fs;
}

function listDemoEntries(
  rootMap: Record<string, DemoNode>,
  dir: string,
): FileEntry[] {
  const targetDir = normalizePath(dir);
  const prefix = targetDir === '/' ? '/' : `${targetDir}/`;
  const seen = new Set<string>();
  const entries: FileEntry[] = [];

  for (const [path, node] of Object.entries(rootMap)) {
    if (!path.startsWith(prefix) || path === targetDir) continue;
    const rest = path.slice(prefix.length);
    const slash = rest.indexOf('/');
    const name = slash >= 0 ? rest.slice(0, slash) : rest;
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const childPath = joinPath(targetDir, name);
    const childNode = slash >= 0 ? { isDir: true, updatedLabel: node.updatedLabel } : node;
    entries.push({
      name,
      path: childPath,
      isDir: childNode.isDir,
      size: childNode.isDir ? undefined : new TextEncoder().encode(childNode.content ?? '').length,
      updatedLabel: childNode.updatedLabel,
    });
  }

  return entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function FilesView({ client, bots, demoMode }: FilesViewProps) {
  const [root, setRoot] = useState<string>('shared');
  const [currentPath, setCurrentPath] = useState<string>('/');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Demo filesystem state
  const demoFsRef = useRef<Record<string, Record<string, DemoNode>>>(createInitialDemoFs(bots));

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchContents, setSearchContents] = useState(false);
  const [searchHits, setSearchHits] = useState<FileHit[] | null>(null);
  const [searchTruncated, setSearchTruncated] = useState(false);
  const [searching, setSearching] = useState(false);

  // New folder / upload / rename state
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  // Find Paths helper (for bot:<id> roots)
  const [showFindPaths, setShowFindPaths] = useState(false);
  const [findPathsInput, setFindPathsInput] = useState('');
  const [findPathsBusy, setFindPathsBusy] = useState(false);
  const [findPathsResult, setFindPathsResult] = useState<Record<string, unknown> | null>(null);

  // Selected file editor state
  const [selectedFile, setSelectedFile] = useState<FileEntry | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileBinary, setFileBinary] = useState(false);
  const [originalContent, setOriginalContent] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);

  const isDirty = selectedFile !== null && !fileBinary && draftContent !== originalContent;

  const breadcrumbs = useMemo(() => {
    const norm = normalizePath(currentPath);
    if (norm === '/') return [];
    const parts = norm.slice(1).split('/').filter(Boolean);
    return parts.map((name, idx) => ({
      name,
      path: `/${parts.slice(0, idx + 1).join('/')}`,
    }));
  }, [currentPath]);

  const loadDirectory = useCallback(async (targetRoot: string, targetPath: string) => {
    setError(null);
    const norm = normalizePath(targetPath);
    if (demoMode) {
      const rootMap = demoFsRef.current[targetRoot] ?? {};
      demoFsRef.current[targetRoot] = rootMap;
      setEntries(listDemoEntries(rootMap, norm));
      return;
    }
    setLoading(true);
    try {
      const list = await client.listFiles(targetRoot, norm);
      const sorted = [...list].sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      setEntries(sorted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list files.');
    } finally {
      setLoading(false);
    }
  }, [client, demoMode]);

  useEffect(() => {
    void loadDirectory(root, currentPath);
  }, [currentPath, loadDirectory, root]);

  const openFilePreview = async (entry: FileEntry) => {
    setSelectedFile(entry);
    setError(null);
    setStatusMsg(null);
    if (isLikelyBinary(entry)) {
      setFileBinary(true);
      setOriginalContent('');
      setDraftContent('');
      return;
    }
    setFileBinary(false);
    if (demoMode) {
      const node = demoFsRef.current[root]?.[entry.path];
      const text = node?.content ?? '';
      setOriginalContent(text);
      setDraftContent(text);
      return;
    }
    setFileLoading(true);
    try {
      const text = await client.getFileText(root, entry.path);
      setOriginalContent(text);
      setDraftContent(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read file.');
      setOriginalContent('');
      setDraftContent('');
    } finally {
      setFileLoading(false);
    }
  };

  const handleSelectRoot = (nextRoot: string) => {
    setRoot(nextRoot);
    setCurrentPath('/');
    setSearchHits(null);
    setSearchQuery('');
    setSelectedFile(null);
    setRenamingPath(null);
    setStatusMsg(null);
    setShowFindPaths(false);
    setFindPathsResult(null);
  };

  const handleDownloadZip = async () => {
    setError(null);
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg(`Demo mode: would download ZIP for ${root}:${currentPath}.`);
      return;
    }
    setDownloadingZip(true);
    try {
      const blob = await client.downloadFilesZip(root, currentPath);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const seg = currentPath === '/' ? root.replace(/:/g, '-') : currentPath.slice(currentPath.lastIndexOf('/') + 1);
      a.href = url;
      a.download = `${seg || 'files'}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(`Downloaded ZIP for ${currentPath}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download folder ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleFindPaths = async () => {
    if (!root.startsWith('bot:')) return;
    const paths = findPathsInput
      .split(/[\n,]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paths.length === 0) {
      setError('Enter one or more paths to locate.');
      return;
    }
    const botId = root.slice(4);
    setError(null);
    setFindPathsResult(null);
    if (demoMode) {
      const rootMap = demoFsRef.current[root] ?? {};
      const found = paths.filter((p) => normalizePath(p) in rootMap);
      setFindPathsResult({ botId, found, missing: paths.filter((p) => !found.includes(p)) });
      return;
    }
    setFindPathsBusy(true);
    try {
      setFindPathsResult(await client.findFiles(botId, paths));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to find paths.');
    } finally {
      setFindPathsBusy(false);
    }
  };

  const handleNavigate = (nextPath: string) => {
    setCurrentPath(normalizePath(nextPath));
    setSearchHits(null);
    setRenamingPath(null);
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchHits(null);
      return;
    }
    setError(null);
    if (demoMode) {
      const rootMap = demoFsRef.current[root] ?? {};
      const lower = q.toLowerCase();
      const hits: FileHit[] = [];
      for (const [path, node] of Object.entries(rootMap)) {
        const name = path.slice(path.lastIndexOf('/') + 1);
        const nameMatch = name.toLowerCase().includes(lower) || path.toLowerCase().includes(lower);
        let snippet: string | undefined;
        let line: number | undefined;
        if (searchContents && !node.isDir && node.content) {
          const lines = node.content.split('\n');
          const idx = lines.findIndex((l) => l.toLowerCase().includes(lower));
          if (idx >= 0) {
            line = idx + 1;
            snippet = lines[idx];
          }
        }
        if (nameMatch || snippet !== undefined) {
          hits.push({
            root,
            name,
            path,
            isDir: node.isDir,
            size: node.isDir ? undefined : new TextEncoder().encode(node.content ?? '').length,
            updatedLabel: node.updatedLabel,
            line,
            snippet,
          });
        }
      }
      setSearchHits(hits);
      setSearchTruncated(false);
      return;
    }
    setSearching(true);
    try {
      const res = await client.searchFiles(root, q, searchContents);
      setSearchHits(res.hits);
      setSearchTruncated(res.truncated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim().replace(/^\/+|\/+$/g, '');
    if (!name) return;
    setError(null);
    const fullPath = joinPath(currentPath, name);
    try {
      if (demoMode) {
        const rootMap = demoFsRef.current[root] ?? {};
        demoFsRef.current[root] = rootMap;
        rootMap[fullPath] = { isDir: true, updatedLabel: new Date().toLocaleDateString() };
      } else {
        await client.createFolder(root, fullPath);
      }
      setNewFolderName('');
      setShowNewFolder(false);
      setStatusMsg(`Created folder ${name}.`);
      await loadDirectory(root, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder.');
    }
  };

  const handleUploadFile = async (file: File) => {
    setError(null);
    const fullPath = joinPath(currentPath, file.name);
    try {
      if (demoMode) {
        const text = await file.text().catch(() => '');
        const rootMap = demoFsRef.current[root] ?? {};
        demoFsRef.current[root] = rootMap;
        rootMap[fullPath] = {
          isDir: false,
          content: text,
          updatedLabel: new Date().toLocaleDateString(),
        };
      } else {
        await client.putFileContent(root, fullPath, file);
      }
      setStatusMsg(`Uploaded ${file.name}.`);
      await loadDirectory(root, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload file.');
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile || fileBinary) return;
    setError(null);
    setSaving(true);
    try {
      if (demoMode) {
        const rootMap = demoFsRef.current[root] ?? {};
        demoFsRef.current[root] = rootMap;
        rootMap[selectedFile.path] = {
          isDir: false,
          content: draftContent,
          updatedLabel: new Date().toLocaleDateString(),
        };
      } else {
        await client.putFileContent(root, selectedFile.path, draftContent);
      }
      setOriginalContent(draftContent);
      setStatusMsg(`Saved ${selectedFile.name}.`);
      await loadDirectory(root, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save file.');
    } finally {
      setSaving(false);
    }
  };

  const handleRenameSubmit = async (entry: FileEntry) => {
    const rawTarget = renameTarget.trim();
    if (!rawTarget) return;
    const toPath = rawTarget.startsWith('/')
      ? normalizePath(rawTarget)
      : joinPath(parentPath(entry.path), rawTarget);
    if (toPath === entry.path) {
      setRenamingPath(null);
      return;
    }
    setError(null);
    try {
      if (demoMode) {
        const rootMap = demoFsRef.current[root] ?? {};
        const nextMap: Record<string, DemoNode> = {};
        for (const [k, v] of Object.entries(rootMap)) {
          if (k === entry.path) {
            nextMap[toPath] = v;
          } else if (entry.isDir && k.startsWith(`${entry.path}/`)) {
            nextMap[`${toPath}${k.slice(entry.path.length)}`] = v;
          } else {
            nextMap[k] = v;
          }
        }
        demoFsRef.current[root] = nextMap;
      } else {
        await client.moveFiles(root, [{ from: entry.path, to: toPath }]);
      }
      setRenamingPath(null);
      if (selectedFile?.path === entry.path) {
        setSelectedFile({
          ...selectedFile,
          path: toPath,
          name: toPath.slice(toPath.lastIndexOf('/') + 1),
        });
      }
      setStatusMsg(`Moved to ${toPath}.`);
      await loadDirectory(root, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename or move item.');
    }
  };

  const handleDeleteEntry = async (entry: FileEntry) => {
    setError(null);
    try {
      if (demoMode) {
        const rootMap = demoFsRef.current[root] ?? {};
        for (const key of Object.keys(rootMap)) {
          if (key === entry.path || (entry.isDir && key.startsWith(`${entry.path}/`))) {
            delete rootMap[key];
          }
        }
      } else {
        await client.deleteFile(root, entry.path);
      }
      if (selectedFile?.path === entry.path) {
        setSelectedFile(null);
      }
      if (searchHits) {
        setSearchHits(searchHits.filter((h) => h.path !== entry.path));
      }
      setStatusMsg(`Deleted ${entry.name}.`);
      await loadDirectory(root, currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item.');
    }
  };

  const displayedRows: (FileEntry & { line?: number; snippet?: string })[] =
    searchHits ?? entries;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <Folder size={20} color="var(--accent)" />
          <div>
            <h2>Files</h2>
            <div className="stage-subtitle">Browse, search, upload &amp; edit workspace files</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={downloadingZip}
            onClick={() => void handleDownloadZip()}
          >
            <Download size={14} /> {downloadingZip ? 'Zipping…' : 'Download Folder ZIP'}
          </button>
          {root.startsWith('bot:') ? (
            <button
              type="button"
              className={`btn btn-sm ${showFindPaths ? 'btn-primary' : ''}`}
              onClick={() => setShowFindPaths((v) => !v)}
            >
              <Search size={14} /> Find Paths
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowNewFolder((v) => !v)}
          >
            <FolderPlus size={14} /> New Folder
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload size={14} /> Upload File
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUploadFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadDirectory(root, currentPath)}
            disabled={loading}
          >
            <RefreshCw size={13} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          padding: '10px 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-glass)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            className="text-input"
            style={{ width: 170, padding: '5px 10px', fontSize: 12.5 }}
            aria-label="Workspace root"
            value={root}
            onChange={(e) => handleSelectRoot(e.target.value)}
          >
            <option value="shared">shared</option>
            {bots.map((b) => (
              <option key={b.id} value={`bot:${b.id}`}>
                {b.name} (bot:{b.id})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-sm"
            disabled={currentPath === '/'}
            onClick={() => handleNavigate(parentPath(currentPath))}
            title="Go up one folder"
          >
            <ArrowUp size={13} /> Up
          </button>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12.5,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              className={`chip ${currentPath === '/' && !searchHits ? 'active' : ''}`}
              onClick={() => handleNavigate('/')}
            >
              /
            </button>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.path} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ChevronRight size={12} color="var(--text-muted)" />
                <button
                  type="button"
                  className={`chip ${crumb.path === currentPath && !searchHits ? 'active' : ''}`}
                  onClick={() => handleNavigate(crumb.path)}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </div>
        </div>

        <form
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
          onSubmit={(e) => {
            e.preventDefault();
            void handleSearch();
          }}
        >
          <input
            type="text"
            className="text-input"
            style={{ width: 200, padding: '5px 10px', fontSize: 12.5 }}
            placeholder="Search files…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={searchContents}
              onChange={(e) => setSearchContents(e.target.checked)}
            />
            Contents
          </label>
          <button type="submit" className="btn btn-sm" disabled={searching}>
            <Search size={13} /> {searching ? 'Searching…' : 'Search'}
          </button>
          {searchHits ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSearchHits(null);
                setSearchQuery('');
              }}
            >
              <X size={13} /> Clear
            </button>
          ) : null}
        </form>
      </div>

      {showFindPaths && root.startsWith('bot:') ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '10px 20px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <form
            style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              void handleFindPaths();
            }}
          >
            <textarea
              className="text-input"
              rows={2}
              style={{ flex: 1, minWidth: 260, fontFamily: 'var(--font-mono)', fontSize: 12, padding: '6px 10px' }}
              placeholder="Enter paths separated by commas or new lines (e.g. /README.md, /drafts/notes.md)"
              value={findPathsInput}
              onChange={(e) => setFindPathsInput(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="submit" className="btn btn-primary btn-sm" disabled={findPathsBusy || !findPathsInput.trim()}>
                <Search size={13} /> {findPathsBusy ? 'Finding…' : 'Find'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setShowFindPaths(false);
                  setFindPathsResult(null);
                }}
              >
                Close
              </button>
            </div>
          </form>
          {findPathsResult ? (
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                fontFamily: 'var(--font-mono)',
                fontSize: 11.5,
                maxHeight: 180,
                overflow: 'auto',
              }}
            >
              {JSON.stringify(findPathsResult, null, 2)}
            </pre>
          ) : null}
        </div>
      ) : null}

      {showNewFolder ? (
        <form
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 20px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateFolder();
          }}
        >
          <input
            type="text"
            className="text-input"
            style={{ width: 240, padding: '6px 10px', fontSize: 13 }}
            placeholder="New folder name…"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!newFolderName.trim()}>
            Create
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowNewFolder(false)}>
            Cancel
          </button>
        </form>
      ) : null}

      {statusMsg ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 20px',
            fontSize: 12.5,
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 6px' }}
            onClick={() => setStatusMsg(null)}
          >
            <X size={12} />
          </button>
        </div>
      ) : null}

      {error ? (
        <div style={{ padding: '10px 20px 0' }}>
          <div className="error-banner" style={{ marginBottom: 0 }}>
            {error}
          </div>
        </div>
      ) : null}

      <div
        className="split-view"
        style={{
          flex: 1,
          minHeight: 0,
          gridTemplateColumns: 'minmax(420px, 1.15fr) minmax(320px, 1fr)',
        }}
      >
        <div className="split-list" style={{ padding: '10px 14px' }}>
          {searchHits ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '4px 6px 8px' }}>
              {searchHits.length} result{searchHits.length === 1 ? '' : 's'} for &ldquo;{searchQuery}&rdquo;
              {searchTruncated ? ' (truncated)' : ''}
            </div>
          ) : null}

          {displayedRows.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: 'var(--text-muted)' }}>
              {searchHits ? 'No matching files found.' : 'This folder is empty.'}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th style={{ width: 82 }}>Size</th>
                  <th style={{ width: 112 }}>Modified</th>
                  <th style={{ width: 120 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((entry) => {
                  const isRenaming = renamingPath === entry.path;
                  const isSelected = selectedFile?.path === entry.path;

                  return (
                    <tr
                      key={entry.path}
                      style={{
                        background: isSelected ? 'var(--accent-soft)' : undefined,
                      }}
                    >
                      <td>
                        {isRenaming ? (
                          <form
                            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleRenameSubmit(entry);
                            }}
                          >
                            <input
                              type="text"
                              className="text-input"
                              style={{ padding: '4px 8px', fontSize: 12.5 }}
                              value={renameTarget}
                              onChange={(e) => setRenameTarget(e.target.value)}
                              autoFocus
                            />
                            <button type="submit" className="btn btn-primary btn-sm">
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setRenamingPath(null)}
                            >
                              <X size={12} />
                            </button>
                          </form>
                        ) : (
                          <div>
                            <button
                              type="button"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 7,
                                border: 'none',
                                background: 'transparent',
                                padding: 0,
                                cursor: 'pointer',
                                fontSize: 13,
                                fontWeight: entry.isDir ? 600 : 500,
                                color: 'var(--text)',
                                textAlign: 'left',
                              }}
                              onClick={() => {
                                if (entry.isDir) {
                                  handleNavigate(entry.path);
                                } else {
                                  void openFilePreview(entry);
                                }
                              }}
                            >
                              {entry.isDir ? (
                                <Folder size={14} color="var(--accent)" />
                              ) : isLikelyBinary(entry) ? (
                                <FileIcon size={14} color="var(--text-muted)" />
                              ) : (
                                <FileText size={14} color="var(--accent)" />
                              )}
                              <span>{searchHits ? entry.path : entry.name}</span>
                            </button>
                            {entry.snippet ? (
                              <div
                                style={{
                                  marginTop: 3,
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: 11,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {entry.line ? `L${entry.line}: ` : ''}
                                {entry.snippet}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {entry.isDir ? '—' : formatBytes(entry.size)}
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {entry.updatedLabel ?? '—'}
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '4px 6px' }}
                            title="Rename or move"
                            onClick={() => {
                              setRenamingPath(entry.path);
                              setRenameTarget(entry.path);
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          {!entry.isDir && !demoMode ? (
                            <a
                              className="btn btn-sm"
                              style={{ padding: '4px 6px', textDecoration: 'none' }}
                              href={client.fileDownloadUrl(root, entry.path)}
                              download={entry.name}
                              title="Download"
                            >
                              <Download size={12} />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            className="btn-quiet-danger"
                            style={{ padding: '4px 6px' }}
                            title="Delete"
                            onClick={() => void handleDeleteEntry(entry)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="split-detail">
          {selectedFile ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: 15, wordBreak: 'break-all' }}>
                    {selectedFile.name}
                  </h3>
                  <div className="stage-subtitle">
                    {root}:{selectedFile.path} • {formatBytes(selectedFile.size)}
                    {isDirty ? ' • Unsaved changes' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {!demoMode ? (
                    <a
                      className="btn btn-sm"
                      style={{ textDecoration: 'none' }}
                      href={client.fileDownloadUrl(root, selectedFile.path)}
                      download={selectedFile.name}
                    >
                      <Download size={13} /> Download
                    </a>
                  ) : null}
                  {!fileBinary ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!isDirty || saving}
                        onClick={() => setDraftContent(originalContent)}
                      >
                        <RotateCcw size={13} /> Revert
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!isDirty || saving}
                        onClick={() => void handleSaveFile()}
                      >
                        <Save size={13} /> {saving ? 'Saving…' : 'Save'}
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              {fileBinary ? (
                <div className="panel-card" style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  Binary file preview is not editable inline. Use Download to inspect this file.
                </div>
              ) : fileLoading ? (
                <div className="panel-card" style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  Loading file contents…
                </div>
              ) : (
                <div
                  className="panel-card"
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: 10, minHeight: 280 }}
                >
                  <textarea
                    aria-label={`Edit ${selectedFile.name}`}
                    className="text-input"
                    style={{
                      flex: 1,
                      minHeight: 260,
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      resize: 'none',
                    }}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="panel-card" style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
              Select a text file from the list to preview and edit it inline.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
