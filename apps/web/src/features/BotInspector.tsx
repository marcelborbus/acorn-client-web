import { Clock, FileText, Folder, Pin, Sparkles } from 'lucide-react';
import type { Bot, Brain, FileEntry, MemoryItem, Routine } from '../api/types.ts';

export interface BotInspectorProps {
  bot: Bot | null;
  brains: Brain[];
  memories: MemoryItem[];
  routines: Routine[];
  files: FileEntry[];
  isStreaming: boolean;
  onOpenSettingsTab: (tab: 'safety' | 'brains' | 'memory' | 'routines' | 'skills' | 'usage' | 'doctor') => void;
  onEditBot?: () => void;
  onOpenBrainPicker?: () => void;
  onOpenSection?: (section: 'memory' | 'routines' | 'files') => void;
  onCompactSession: () => void;
  onFreshSession: () => void;
  onAskSide: () => void;
}

function stateLabel(state: string): { text: string; tone: 'idle' | 'busy' | 'warn' | 'fail' } {
  switch (state) {
    case 'thinking':
      return { text: 'Thinking', tone: 'busy' };
    case 'working':
      return { text: 'Working', tone: 'busy' };
    case 'speaking':
      return { text: 'Speaking', tone: 'busy' };
    case 'waiting':
    case 'waiting_approval':
      return { text: 'Waiting', tone: 'warn' };
    case 'error':
      return { text: 'Error', tone: 'fail' };
    case 'offline':
      return { text: 'Offline', tone: 'fail' };
    default:
      return { text: 'Idle', tone: 'idle' };
  }
}

export function BotInspector({
  bot,
  brains,
  memories,
  routines,
  files,
  isStreaming,
  onOpenSettingsTab,
  onEditBot,
  onOpenBrainPicker,
  onOpenSection,
  onCompactSession,
  onFreshSession,
  onAskSide,
}: BotInspectorProps) {
  if (!bot) return null;

  const activeBrain = brains.find((b) => b.id === bot.brainId) ?? brains[0];
  const botMemories = memories.filter((m) => !m.botId || m.botId === bot.id).slice(0, 4);
  const botRoutines = routines.filter((r) => r.botId === bot.id).slice(0, 3);
  const currentState = stateLabel(isStreaming ? 'thinking' : bot.state ?? 'idle');

  return (
    <aside className="inspector" aria-label="Bot inspector">
      <section className="inspector-section">
        <div className="inspector-head">
          <span>ABOUT</span>
          <button
            type="button"
            className="inspector-link"
            onClick={() => (onEditBot ? onEditBot() : onOpenSettingsTab('safety'))}
          >
            Settings
          </button>
        </div>
        <div className="inspector-about-title">{bot.description || 'Personal assistant'}</div>
        <div className="inspector-status-line">
          <span className={`inspector-dot ${currentState.tone}`} />
          <span>
            {currentState.text}
            {bot.handle ? ` · ${bot.handle}` : ''}
          </span>
        </div>
      </section>

      <section className="inspector-section">
        <div className="inspector-head">
          <span>BRAIN</span>
          <button
            type="button"
            className="inspector-link"
            onClick={() => (onOpenBrainPicker ? onOpenBrainPicker() : onOpenSettingsTab('brains'))}
          >
            Change
          </button>
        </div>
        <div className="inspector-brain-row">
          <div className="inspector-brain-icon">
            <Sparkles size={15} />
          </div>
          <div className="inspector-brain-meta">
            <strong>{bot.brainProvider || activeBrain?.name || 'Claude Agent'}</strong>
            <span>{bot.brainLabel || activeBrain?.model || 'default'}</span>
          </div>
        </div>
      </section>

      <section className="inspector-section">
        <div className="inspector-head">
          <span>SESSION</span>
        </div>
        <p className="inspector-hint">
          The size shows after the next answer, if the brain reports it.
        </p>
        <div className="inspector-session-btns">
          <button type="button" className="inspector-pill-btn" onClick={onCompactSession}>
            Compact
          </button>
          <button type="button" className="inspector-pill-btn" onClick={onFreshSession}>
            Start Fresh
          </button>
          <button type="button" className="inspector-pill-btn" onClick={onAskSide}>
            Ask on the Side...
          </button>
        </div>
      </section>

      <section className="inspector-section">
        <div className="inspector-head">
          <span>MEMORY</span>
          <button
            type="button"
            className="inspector-link"
            onClick={() => (onOpenSection ? onOpenSection('memory') : onOpenSettingsTab('memory'))}
          >
            All
          </button>
        </div>
        <div className="inspector-card-list">
          {botMemories.length === 0 ? (
            <div className="inspector-card-row muted">No memories saved yet.</div>
          ) : (
            botMemories.map((m) => (
              <div key={m.id} className="inspector-card-row">
                {m.pinned ? (
                  <Pin size={12} className="inspector-pin" />
                ) : (
                  <span className="inspector-bullet">•</span>
                )}
                <span>{m.content}</span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="inspector-section">
        <div className="inspector-head">
          <span>ROUTINES</span>
          <button
            type="button"
            className="inspector-link"
            onClick={() => (onOpenSection ? onOpenSection('routines') : onOpenSettingsTab('routines'))}
          >
            Edit
          </button>
        </div>
        {botRoutines.length === 0 ? (
          <div className="inspector-muted">No routines assigned.</div>
        ) : (
          <div className="inspector-plain-list">
            {botRoutines.map((r) => (
              <div key={r.id} className="inspector-routine-row">
                <Clock size={13} className="inspector-row-icon" />
                <div className="inspector-routine-meta">
                  <strong>{r.name}</strong>
                  <span>{r.schedule}</span>
                </div>
                <span className="inspector-row-time">{r.nextRunLabel ?? (r.enabled ? 'on' : 'off')}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="inspector-section">
        <div className="inspector-head">
          <span>FILES</span>
          <button
            type="button"
            className="inspector-link"
            onClick={() => (onOpenSection ? onOpenSection('files') : onOpenSettingsTab('safety'))}
          >
            Open
          </button>
        </div>
        <div className="inspector-plain-list">
          {(files.length > 0
            ? files
            : [
                { name: 'shared', path: 'shared', isDir: true, updatedLabel: '2m' },
                { name: 'plan.txt', path: 'plan.txt', isDir: false, updatedLabel: '1h' },
              ]
          )
            .slice(0, 5)
            .map((f) => (
              <div key={f.path} className="inspector-file-row">
                {f.isDir ? (
                  <Folder size={13} className="inspector-row-icon" />
                ) : (
                  <FileText size={13} className="inspector-row-icon" />
                )}
                <span className="inspector-file-name">{f.name}</span>
                <span className="inspector-row-time">{f.updatedLabel ?? ''}</span>
              </div>
            ))}
        </div>
      </section>
    </aside>
  );
}
