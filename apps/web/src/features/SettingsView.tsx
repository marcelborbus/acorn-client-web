import { useEffect, useState } from 'react';
import {
  Archive,
  Brain as BrainIcon,
  KeyRound,
  Mail,
  OctagonAlert,
  Play,
  Plug,
  Server,
  Settings as SettingsIcon,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { AcornClient } from '../api/client.ts';
import type { AgentStatus, AudioDevice, Bot } from '../api/types.ts';
import { AccessSecretsPanel } from './AccessSecretsPanel.tsx';
import { ApprovalsAdminPanel } from './ApprovalsAdminPanel.tsx';
import { BrainsSetupView } from './BrainsSetupView.tsx';
import { ChannelsMailPanel, ConnectionsPanel } from './IntegrationsPanel.tsx';
import { BackupsPanel, ServerAdminPanel } from './ServerOpsPanel.tsx';
import { VoiceAdminPanel } from './VoiceAdminPanel.tsx';

export type SettingsSectionKey =
  | 'brains'
  | 'access'
  | 'approvals'
  | 'connections'
  | 'channels'
  | 'voice'
  | 'backups'
  | 'server'
  | 'safety';

export interface SettingsViewProps {
  client: AcornClient;
  bots: Bot[];
  agentStatus: AgentStatus;
  audioDevices: AudioDevice[];
  demoMode: boolean;
  initialSection?: SettingsSectionKey;
  onBrainsChanged?: () => void;
  onFeaturesChanged?: () => void;
  onToggleAgentEnabled: (enabled: boolean) => void;
  onToggleAllowedAction: (action: string) => void;
  onStopAgent: () => void;
  onResumeAgent: () => void;
  onSignOut: () => void;
}

const ALL_ACTIONS = [
  'screenshot',
  'click',
  'move',
  'scroll',
  'type',
  'key',
  'shell',
  'read_file',
  'write_file',
];

const NAV_SECTIONS: {
  key: SettingsSectionKey;
  label: string;
  description: string;
  icon: typeof BrainIcon;
}[] = [
  { key: 'brains', label: 'Brains & Agents', description: 'ACP agents, API providers & models', icon: BrainIcon },
  { key: 'access', label: 'Access & Secrets', description: 'Vault, bot matrix, features & limits', icon: KeyRound },
  { key: 'approvals', label: 'Approvals & Safety', description: 'Rules, preview, AI reviewer & logs', icon: ShieldAlert },
  { key: 'connections', label: 'Connections (MCP)', description: 'MCP tool servers & OAuth', icon: Plug },
  { key: 'channels', label: 'Channels, Mail & Calendars', description: 'Telegram, Slack, IMAP & CalDAV', icon: Mail },
  { key: 'voice', label: 'Voice Settings', description: 'STT/TTS providers & pronunciation', icon: Volume2 },
  { key: 'backups', label: 'Backups & Storage', description: 'Snapshots, offsite & disk usage', icon: Archive },
  { key: 'server', label: 'Server, Devices & Trash', description: 'Pairing, updates, doctor & ntfy', icon: Server },
  { key: 'safety', label: 'Linux Companion', description: 'Kill switch, audio & action log', icon: ShieldCheck },
];

export function SettingsView({
  client,
  bots,
  agentStatus,
  audioDevices,
  demoMode,
  initialSection,
  onBrainsChanged,
  onFeaturesChanged,
  onToggleAgentEnabled,
  onToggleAllowedAction,
  onStopAgent,
  onResumeAgent,
  onSignOut,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSectionKey>(initialSection ?? 'brains');

  useEffect(() => {
    if (initialSection) {
      setSection(initialSection);
    }
  }, [initialSection]);

  const activeMeta = NAV_SECTIONS.find((s) => s.key === section) ?? NAV_SECTIONS[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="stage-header">
        <div className="stage-title-group">
          <SettingsIcon size={20} color="var(--accent)" />
          <div>
            <h2>Settings &amp; Admin</h2>
            <div className="stage-subtitle">
              {demoMode
                ? 'Demo Mode — simulated server admin & companion settings'
                : 'Connected to live Acorn server & companion'}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onSignOut}>
          {demoMode ? 'Exit Demo / Pair Server' : 'Disconnect Device'}
        </button>
      </header>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: '248px 1fr',
          overflow: 'hidden',
        }}
      >
        {/* React-controlled vertical Settings rail (no Shoelace upgrade race) */}
        <nav
          aria-label="Settings sections"
          style={{
            borderRight: '1px solid var(--border)',
            background: 'var(--bg-sidebar, var(--bg-glass))',
            padding: '12px 10px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {NAV_SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(item.key)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  width: '100%',
                  textAlign: 'left',
                  padding: '9px 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: active ? '1px solid var(--border-strong, var(--accent))' : '1px solid transparent',
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--text)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  transition: 'background 0.12s, border-color 0.12s',
                }}
              >
                <Icon
                  size={16}
                  color={active ? 'var(--accent)' : 'currentColor'}
                  style={{ flexShrink: 0, marginTop: 2 }}
                />
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 13,
                      fontWeight: active ? 700 : 600,
                      color: active ? 'var(--text)' : 'var(--text)',
                    }}
                  >
                    {item.label}
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                      marginTop: 1,
                    }}
                  >
                    {item.description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Section Content */}
        <section
          aria-label={activeMeta.label}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>{activeMeta.label}</h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              {activeMeta.description}
            </div>
          </div>

          {section === 'brains' ? (
            <BrainsSetupView
              client={client}
              demoMode={demoMode}
              onBrainsChanged={onBrainsChanged}
            />
          ) : null}

          {section === 'access' ? (
            <AccessSecretsPanel
              client={client}
              bots={bots}
              demoMode={demoMode}
              onFeaturesChanged={onFeaturesChanged}
            />
          ) : null}

          {section === 'approvals' ? (
            <ApprovalsAdminPanel
              client={client}
              bots={bots}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'connections' ? (
            <ConnectionsPanel
              client={client}
              bots={bots}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'channels' ? (
            <ChannelsMailPanel
              client={client}
              bots={bots}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'voice' ? (
            <VoiceAdminPanel
              client={client}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'backups' ? (
            <BackupsPanel
              client={client}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'server' ? (
            <ServerAdminPanel
              client={client}
              demoMode={demoMode}
            />
          ) : null}

          {section === 'safety' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="panel-card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div>
                    <h3 style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <ShieldCheck size={16} color="var(--accent)" />
                      Linux Computer Use Companion
                    </h3>
                    <div className="badge-row">
                      <span className={`risk-badge ${agentStatus.online ? 'risk-low' : 'risk-high'}`}>
                        {agentStatus.online ? 'Online' : 'Offline'}
                      </span>
                      <span className="approval-status-pill">{agentStatus.platform}</span>
                      <span className="approval-status-pill">{agentStatus.displayServer ?? 'wayland'}</span>
                      {agentStatus.pid ? (
                        <span className="approval-status-pill">PID {agentStatus.pid}</span>
                      ) : null}
                      {agentStatus.cooldownRemainingMs > 0 ? (
                        <span className="risk-badge risk-high">
                          Cooldown: {Math.ceil(agentStatus.cooldownRemainingMs / 1000)}s
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={agentStatus.isEnabled}
                        onChange={(e) => onToggleAgentEnabled(e.target.checked)}
                      />
                      Kill Switch Enabled
                    </label>
                    {agentStatus.cooldownRemainingMs > 0 ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={onResumeAgent}>
                        <Play size={13} /> Resume
                      </button>
                    ) : (
                      <button type="button" className="btn btn-danger btn-sm" onClick={onStopAgent}>
                        <OctagonAlert size={14} /> Emergency Stop (30s)
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="panel-card">
                <h3>Allowed Actions</h3>
                <div className="badge-row">
                  {ALL_ACTIONS.map((action) => {
                    const enabled = agentStatus.allowedActions.includes(action);
                    return (
                      <button
                        key={action}
                        type="button"
                        className={`chip ${enabled ? 'active' : ''}`}
                        onClick={() => onToggleAllowedAction(action)}
                      >
                        {action}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="panel-card">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Volume2 size={15} color="var(--accent)" />
                  PipeWire Audio Devices
                </h3>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Device</th>
                      <th>Type</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audioDevices.map((dev) => (
                      <tr key={dev.id}>
                        <td>
                          <strong>{dev.name}</strong>{' '}
                          {dev.isDefault ? (
                            <span className="risk-badge risk-medium">default</span>
                          ) : null}
                        </td>
                        <td>{dev.kind}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{dev.description ?? dev.id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="panel-card">
                <h3>Bounded Action Log (max 300 entries, typed text redacted)</h3>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Summary</th>
                      <th>Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agentStatus.recentLog.map((entry) => (
                      <tr key={entry.id}>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </td>
                        <td><code>{entry.action}</code></td>
                        <td>{entry.summary}</td>
                        <td>
                          <span
                            className={`risk-badge ${
                              entry.outcome === 'allowed'
                                ? 'risk-low'
                                : entry.outcome === 'blocked'
                                  ? 'risk-medium'
                                  : 'risk-high'
                            }`}
                          >
                            {entry.outcome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
