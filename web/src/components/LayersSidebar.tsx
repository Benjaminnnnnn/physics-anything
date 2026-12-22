import { useMemo, useState } from 'react';
import type { MotionLayer } from '../types/studio';
import { BoltIcon, CheckIcon } from './Icons';

interface LayersSidebarProps {
  layers: MotionLayer[];
  selectedId: string;
  scoreLabel: string;
  scoreTip: string;
  onOpenScoreModal: () => void;
  onSelect: (layer: MotionLayer) => void;
  onToggleFixed?: (layer: MotionLayer) => void;
  onVerifyCdp: () => void;
}

export function LayersSidebar({
  layers,
  selectedId,
  scoreLabel,
  scoreTip,
  onOpenScoreModal,
  onSelect,
  onToggleFixed,
  onVerifyCdp,
}: LayersSidebarProps) {
  const [filter, setFilter] = useState<'all' | 'issues' | 'done'>('all');
  const [collapsedScenes, setCollapsedScenes] = useState<Set<string>>(new Set());

  const hasScenes = useMemo(() => {
    const names = new Set(layers.map((l) => l.sceneLabel).filter(Boolean));
    return names.size > 1;
  }, [layers]);

  const counts = useMemo(() => {
    const done = layers.filter(
      (l) => l.status === 'fixed' || l.status === 'verified' || l.severity === 'clean'
    ).length;
    const open = layers.length - done;
    return { all: layers.length, open, done };
  }, [layers]);

  const filtered = useMemo(() => {
    if (filter === 'all') return layers;
    if (filter === 'done') {
      return layers.filter(
        (l) => l.status === 'fixed' || l.status === 'verified' || l.severity === 'clean'
      );
    }
    return layers.filter(
      (l) => l.severity !== 'clean' && l.status !== 'fixed' && l.status !== 'verified'
    );
  }, [layers, filter]);

  const grouped = useMemo(() => {
    if (!hasScenes) return [{ scene: '', items: filtered }];
    const map = new Map<string, MotionLayer[]>();
    for (const item of filtered) {
      const key = item.sceneLabel || 'Page';
      const arr = map.get(key) ?? [];
      arr.push(item);
      map.set(key, arr);
    }
    return Array.from(map.entries()).map(([scene, items]) => ({ scene, items }));
  }, [filtered, hasScenes]);

  const toggleScene = (scene: string) => {
    setCollapsedScenes((prev) => {
      const next = new Set(prev);
      if (next.has(scene)) next.delete(scene);
      else next.add(scene);
      return next;
    });
  };

  return (
    <aside className="layers-panel" aria-label="Motion findings">
      <div className="layers-head">
        <div className="rail-title-row">
          <h1 className="rail-title">Motion Findings</h1>
          <button
            id="score-badge"
            type="button"
            className="score-badge"
            onClick={onOpenScoreModal}
            data-tip={`${scoreTip} · Click for full-site prompt & rubric`}
          >
            {scoreLabel}
          </button>
        </div>

        <div className="layer-filters" role="group" aria-label="Filter findings">
          <button
            type="button"
            className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({counts.all})
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'issues' ? 'active' : ''}`}
            onClick={() => setFilter('issues')}
          >
            Open ({counts.open})
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'done' ? 'active' : ''}`}
            onClick={() => setFilter('done')}
          >
            Fixed ({counts.done})
          </button>
        </div>
      </div>

      <div className="layers-list" id="layers-list">
        {grouped.map((group) => {
          const isCollapsed = group.scene ? collapsedScenes.has(group.scene) : false;
          return (
            <div key={group.scene || 'root'} className="layer-group">
              {group.scene && (
                <button
                  type="button"
                  className="scene-group-head"
                  onClick={() => toggleScene(group.scene)}
                >
                  <span>{group.scene}</span>
                  <span className="scene-count">{group.items.length}</span>
                </button>
              )}
              {!isCollapsed &&
                group.items.map((layer) => {
                  const isDone =
                    layer.status === 'fixed' || layer.status === 'verified' || layer.severity === 'clean';
                  const dotClass = isDone
                    ? 'done'
                    : layer.severity === 'critical'
                      ? 'crit'
                      : 'warn';

                  return (
                    <div
                      key={layer.id}
                      className={`layer-row ${layer.id === selectedId ? 'active' : ''} ${isDone && layer.severity !== 'clean' ? 'is-done' : ''}`}
                      data-id={layer.id}
                      onClick={() => onSelect(layer)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(layer);
                        }
                      }}
                    >
                      <div className="layer-top">
                        <span className="layer-left">
                          <span className={`sev-dot ${dotClass}`} />
                          <span className="layer-name">{layer.name}</span>
                        </span>
                        <span className="layer-right">
                          {onToggleFixed && layer.severity && layer.severity !== 'clean' && (
                            <button
                              type="button"
                              className={`mark-btn ${isDone ? 'done' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFixed(layer);
                              }}
                              data-tip={isDone ? 'Marked fixed — click to reopen' : 'Mark fixed'}
                              aria-label="Toggle fixed"
                            >
                              <CheckIcon size={12} />
                            </button>
                          )}
                          {layer.ruleId && <span className="rule-chip">{layer.ruleId}</span>}
                        </span>
                      </div>

                      <div className="layer-desc">
                        {layer.shortDesc || `${layer.propBefore} → ${layer.propAfter}`}
                      </div>

                      <div className="layer-bottom">
                        <span className="layer-selector">{layer.selector}</span>
                        <span>
                          {layer.beforeDur}ms → {layer.afterDur}ms
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>

      <div className="rail-footer">
        <button
          id="cdp-verify-btn"
          type="button"
          className="btn btn-sm"
          onClick={onVerifyCdp}
          data-tip="Run live Playwright + CDP verification"
        >
          <BoltIcon />
          <span>Verify CDP</span>
        </button>
        <span className="kbd-hint">
          <kbd>↑</kbd>
          <kbd>↓</kbd>
        </span>
      </div>
    </aside>
  );
}
