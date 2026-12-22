import { useState } from 'react';
import type { StudioMode } from '../types/studio';
import { BookIcon, CopyIcon, CurveLogoIcon, SlidersIcon } from './Icons';

interface TopBarProps {
  mode: StudioMode;
  onModeChange: (mode: StudioMode) => void;
  url: string;
  onUrlChange: (url: string) => void;
  selector: string;
  onSelectorChange: (sel: string) => void;
  onRunUrl: () => void;
  onOpenGuidelines: () => void;
  onCopyAll: () => Promise<void>;
}

export function TopBar({
  mode,
  onModeChange,
  url,
  onUrlChange,
  selector,
  onSelectorChange,
  onRunUrl,
  onOpenGuidelines,
  onCopyAll,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [showSelectorInput, setShowSelectorInput] = useState(false);

  const handleCopy = async () => {
    await onCopyAll();
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <CurveLogoIcon />
        </div>
        <span>Physics Anything</span>
      </div>

      <div className="seg" role="tablist" aria-label="Workspace mode">
        <button
          className={`seg-btn ${mode === 'live-demo' ? 'active' : ''}`}
          role="tab"
          aria-selected={mode === 'live-demo'}
          onClick={() => onModeChange('live-demo')}
        >
          Compare Demo
        </button>
        <button
          className={`seg-btn ${mode === 'audit-url' ? 'active' : ''}`}
          role="tab"
          aria-selected={mode === 'audit-url'}
          onClick={() => onModeChange('audit-url')}
        >
          Audit URL
        </button>
        <button
          className={`seg-btn ${mode === 'steal-url' ? 'active' : ''}`}
          role="tab"
          aria-selected={mode === 'steal-url'}
          onClick={() => onModeChange('steal-url')}
        >
          Extract Spec
        </button>
      </div>

      <form
        className="url-group"
        onSubmit={(e) => {
          e.preventDefault();
          onRunUrl();
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: 'var(--dim)', flexShrink: 0 }}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20 L 16.2 16.2" />
        </svg>
        <input
          id="url-input"
          className="url-input"
          type="text"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="Paste any URL (e.g. localhost:3000 or linear.app)"
          aria-label="Website URL to audit or extract"
        />
        {showSelectorInput && (
          <input
            id="sel-input"
            className="sel-input"
            type="text"
            value={selector}
            onChange={(e) => onSelectorChange(e.target.value)}
            placeholder="CSS selector"
            aria-label="Optional focus CSS selector"
          />
        )}
        <button
          id="toggle-sel-btn"
          type="button"
          className={`icon-btn ${showSelectorInput || selector ? 'active' : ''}`}
          onClick={() => setShowSelectorInput((v) => !v)}
          data-tip="Optional: focus a specific CSS selector"
          aria-label="Toggle optional CSS selector input"
        >
          <SlidersIcon />
        </button>
        <button id="run-url-btn" type="submit" className="btn btn-blue btn-sm">
          {mode === 'steal-url' ? 'Extract' : 'Audit Site'}
        </button>
      </form>

      <div className="top-right">
        <button id="guidelines-btn" type="button" className="btn" onClick={onOpenGuidelines}>
          <BookIcon />
          <span>Guidelines</span>
        </button>
        <button id="top-copy-btn" type="button" className="btn btn-primary" onClick={() => void handleCopy()}>
          <CopyIcon />
          <span>{copied ? 'Copied All' : 'Copy All Fixes'}</span>
        </button>
      </div>
    </header>
  );
}
