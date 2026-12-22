import { useEffect, useState } from 'react';
import type {
  CopyFormat,
  DirectorRubricPillar,
  InspectorTab,
  MotionLayer,
} from '../types/studio';
import { buildFixOutput } from '../lib/motionMath';
import { CloseIcon, CopyIcon } from './Icons';

interface FixPromptModalProps {
  open: boolean;
  onClose: () => void;
  layers: MotionLayer[];
  activeSceneLabel?: string | null;
  masterPrompts?: { fullSite: string; cssTokens: string; framerMotion: string } | null;
  rubric?: DirectorRubricPillar[];
  copyFormat: CopyFormat;
  onCopyFormatChange: (fmt: CopyFormat) => void;
  inspectorTab: InspectorTab;
}

export function FixPromptModal({
  open,
  onClose,
  layers,
  activeSceneLabel,
  masterPrompts,
  rubric,
  copyFormat,
  onCopyFormatChange,
  inspectorTab,
}: FixPromptModalProps) {
  const [scope, setScope] = useState<'site' | 'scene' | 'custom'>('site');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(layers.filter((l) => l.severity !== 'clean').map((l) => l.id)));
      setScope(masterPrompts ? 'site' : 'custom');
    }
  }, [open, layers, masterPrompts]);

  if (!open) return null;

  const chosen =
    scope === 'scene' && activeSceneLabel
      ? layers.filter((l) => l.sceneLabel === activeSceneLabel && l.severity !== 'clean')
      : layers.filter((l) => selectedIds.has(l.id));

  let output: string;
  if (scope === 'site' && masterPrompts) {
    output =
      copyFormat === 'css'
        ? masterPrompts.cssTokens
        : copyFormat === 'framer'
          ? masterPrompts.framerMotion
          : masterPrompts.fullSite;
  } else {
    const targetLayers = chosen.length > 0 ? chosen : layers;
    output = buildFixOutput(targetLayers, copyFormat, inspectorTab);
  }

  const toggle = (id: string) => {
    setScope('custom');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1300);
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 13.5 }}>Director Fix Prompt</strong>
            <div className="seg" style={{ height: 28 }}>
              {masterPrompts && (
                <button
                  className={`seg-btn ${scope === 'site' ? 'active' : ''}`}
                  onClick={() => setScope('site')}
                >
                  Whole Site
                </button>
              )}
              {activeSceneLabel && (
                <button
                  className={`seg-btn ${scope === 'scene' ? 'active' : ''}`}
                  onClick={() => setScope('scene')}
                >
                  Scene
                </button>
              )}
              <button
                className={`seg-btn ${scope === 'custom' ? 'active' : ''}`}
                onClick={() => setScope('custom')}
              >
                Layers
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="seg" style={{ height: 28 }}>
              <button
                className={`seg-btn ${copyFormat === 'prompt' ? 'active' : ''}`}
                onClick={() => onCopyFormatChange('prompt')}
              >
                Prompt
              </button>
              <button
                className={`seg-btn ${copyFormat === 'css' ? 'active' : ''}`}
                onClick={() => onCopyFormatChange('css')}
              >
                CSS
              </button>
              <button
                className={`seg-btn ${copyFormat === 'framer' ? 'active' : ''}`}
                onClick={() => onCopyFormatChange('framer')}
              >
                Motion
              </button>
            </div>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {rubric && rubric.length > 0 && (
            <div className="rubric-strip">
              {rubric.map((p) => (
                <div
                  key={p.id}
                  className={`rubric-pill ${p.status}`}
                  data-tip={`${p.plainSummary} (${p.metric})`}
                >
                  <span className="rubric-name">{p.label.split(' ')[0]}</span>
                  <span className="rubric-score">{p.score}</span>
                </div>
              ))}
            </div>
          )}

          {scope === 'custom' && (
            <div className="chips-wrap">
              {layers.map((layer) => {
                const on = selectedIds.has(layer.id);
                return (
                  <label key={layer.id} className={`check-chip ${on ? 'on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(layer.id)}
                      style={{ accentColor: 'var(--blue)' }}
                    />
                    {layer.name}
                  </label>
                );
              })}
            </div>
          )}

          <pre className="code-out">{output}</pre>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-blue" onClick={() => void handleCopy()}>
              <CopyIcon />
              <span>{copied ? 'Copied' : 'Copy Block'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
