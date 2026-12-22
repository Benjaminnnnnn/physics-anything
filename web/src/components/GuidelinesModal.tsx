import { useEffect, useMemo, useState } from 'react';
import type { ApiGuidelinesResponse, MotionGuideline, VersionedGuidelineRule } from '../types/studio';
import { apiGetGuidelines } from '../lib/api';
import { CloseIcon, CopyIcon, PlayIcon } from './Icons';

interface GuidelinesModalProps {
  open: boolean;
  initialGuidelineId?: string | null;
  onClose: () => void;
}

function GuidelineMotionPreview({ guideline }: { guideline: MotionGuideline }) {
  const [right, setRight] = useState(false);

  useEffect(() => {
    setRight(false);
    const id = setTimeout(() => setRight(true), 120);
    return () => clearTimeout(id);
  }, [guideline.id]);

  const b = guideline.preview.beforeBezier;
  const a = guideline.preview.afterBezier;

  return (
    <div
      className="guide-stage"
      onClick={() => setRight((v) => !v)}
      data-tip="Click to replay Before vs. After motion"
    >
      <div className="guide-track-row">
        <span className="guide-track-tag bad">Before</span>
        <div className="guide-rail">
          <span
            className="guide-puck bad"
            style={{
              transform: `translate3d(${right ? 240 : 0}px, 0, 0)`,
              transition: `transform ${guideline.preview.beforeDurMs}ms cubic-bezier(${b.join(',')})`,
            }}
          />
        </div>
        <span className="guide-track-ms">{guideline.preview.beforeDurMs}ms</span>
      </div>
      <div className="guide-track-row">
        <span className="guide-track-tag good">After</span>
        <div className="guide-rail">
          <span
            className="guide-puck good"
            style={{
              transform: `translate3d(${right ? 240 : 0}px, 0, 0)`,
              transition: `transform ${guideline.preview.afterDurMs}ms cubic-bezier(${a.join(',')})`,
            }}
          />
        </div>
        <span className="guide-track-ms">{guideline.preview.afterDurMs}ms</span>
      </div>
      <button
        type="button"
        className="guide-replay-btn"
        onClick={(e) => {
          e.stopPropagation();
          setRight((v) => !v);
        }}
        aria-label="Replay motion comparison"
      >
        <PlayIcon size={12} />
      </button>
    </div>
  );
}

export function GuidelinesModal({ open, initialGuidelineId, onClose }: GuidelinesModalProps) {
  const [data, setData] = useState<ApiGuidelinesResponse | null>(null);
  const [tab, setTab] = useState<'rules' | 'presets'>('rules');
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string>('PERF-001');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!data) {
      void apiGetGuidelines().then(setData).catch(() => {});
    }
  }, [open, data]);

  useEffect(() => {
    if (!open || !initialGuidelineId || !data?.rules) return;
    const match = data.rules.find(
      (r) =>
        r.id.toLowerCase() === initialGuidelineId.toLowerCase() ||
        r.legacyId?.toLowerCase() === initialGuidelineId.toLowerCase()
    );
    if (match) {
      setActiveId(match.id);
      setTab('rules');
    }
  }, [open, initialGuidelineId, data]);

  const rules = data?.rules ?? [];
  const legacyGuidelines = data?.guidelines ?? [];
  const presets = data?.presets ?? [];

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
    );
  }, [rules, search]);

  if (!open) return null;

  const activeRule: VersionedGuidelineRule | undefined =
    filteredRules.find((r) => r.id === activeId) ?? filteredRules[0] ?? rules[0];

  const matchingLegacy = activeRule
    ? legacyGuidelines.find((g) => g.id === activeRule.legacyId)
    : undefined;

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <strong style={{ fontSize: 'var(--text-lg)' }}>
              Physics Anything Guidelines v1.0.0 ({rules.length || 13} Rules)
            </strong>
            <div className="seg">
              <button
                type="button"
                className={`seg-btn ${tab === 'rules' ? 'active' : ''}`}
                onClick={() => setTab('rules')}
              >
                All Rules ({rules.length || 13})
              </button>
              <button
                type="button"
                className={`seg-btn ${tab === 'presets' ? 'active' : ''}`}
                onClick={() => setTab('presets')}
              >
                Component Presets ({presets.length})
              </button>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <CloseIcon size={14} />
            <span>Close</span>
          </button>
        </div>

        <div className="modal-body">
          {tab === 'rules' && activeRule ? (
            <>
              <div className="guide-search-row">
                <input
                  type="search"
                  className="preset-select"
                  style={{ cursor: 'text' }}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search rules by ID, intent, or problem (e.g. INT-003, reduced motion, CLS, scroll)"
                />
              </div>

              <div className="guide-layout">
                <div className="guide-nav">
                  {filteredRules.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={`guide-nav-item ${r.id === activeRule.id ? 'active' : ''}`}
                      onClick={() => setActiveId(r.id)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.title}
                      </span>
                      <span className="rule-chip">{r.id}</span>
                    </button>
                  ))}
                </div>

                <div className="guide-detail">
                  <div className="guide-detail-head">
                    <div>
                      <div className="guide-detail-title">
                        {activeRule.id} · {activeRule.title}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                        <span className={`class-badge ${activeRule.classification}`}>
                          {activeRule.classification}
                        </span>
                        <span className="class-badge">{activeRule.evaluationMode}</span>
                        <span className="class-badge">
                          Baseline: {activeRule.browserCompatibility.baseline}
                        </span>
                      </div>
                    </div>
                  </div>

                  {matchingLegacy && <GuidelineMotionPreview guideline={matchingLegacy} />}

                  <p className="guide-plain">{activeRule.summary}</p>
                  <p className="guide-plain" style={{ color: 'var(--text)' }}>
                    <strong>Applicability:</strong> {activeRule.applicability}
                  </p>
                  <p className="guide-plain">
                    <strong>Verification:</strong> {activeRule.verification.method}
                  </p>

                  <div className="guide-code-pair">
                    <div className="guide-code bad">
                      <code>{activeRule.examples.bad.code}</code>
                    </div>
                    <div className="guide-code good">
                      <code>{activeRule.examples.good.code}</code>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--muted)' }}>
                      Citations: {activeRule.evidence.map((e) => e.source).join(' · ')}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        void copyText(
                          activeRule.id,
                          `Apply Physics Anything Guideline [${activeRule.id} v${activeRule.version}] — ${activeRule.title}:\n${activeRule.remediation.summary}\n\nSteps:\n${activeRule.remediation.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nAgent guidance: ${activeRule.remediation.agentGuidance}\nVerification: ${activeRule.verification.method}`
                        )
                      }
                    >
                      <CopyIcon />
                      <span>{copiedId === activeRule.id ? 'Copied Rule Prompt' : 'Copy Rule Prompt'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="presets-grid">
              {presets.map((p) => (
                <div key={p.component} className="preset-card">
                  <div className="preset-card-head">
                    <strong style={{ textTransform: 'capitalize' }}>{p.component}</strong>
                    <span className="preset-ms">
                      Enter {p.enterMs}ms / Exit {p.exitMs}ms
                    </span>
                  </div>
                  <div className="preset-ease">{p.enterEasing}</div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--muted)' }}>{p.notes}</div>
                  <div className="preset-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyText(`${p.component}-css`, p.cssSnippet)}
                    >
                      {copiedId === `${p.component}-css` ? 'Copied CSS' : 'Copy CSS'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyText(`${p.component}-fm`, p.framerSnippet)}
                    >
                      {copiedId === `${p.component}-fm` ? 'Copied Motion' : 'Copy Motion'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
