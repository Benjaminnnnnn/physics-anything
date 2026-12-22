import { useEffect, useRef, useState } from 'react';

interface TipState {
  text: string;
  x: number;
  y: number;
}

export function TooltipLayer() {
  const [tip, setTip] = useState<TipState | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onOver = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tip]');
      if (!target || target === activeTargetRef.current) return;
      const text = target.getAttribute('data-tip');
      if (!text) return;
      activeTargetRef.current = target;
      const r = target.getBoundingClientRect();
      const approxW = Math.min(280, Math.max(120, text.length * 6.5));
      const approxH = 34;
      const x = Math.min(window.innerWidth - approxW - 10, Math.max(10, e.clientX - approxW / 2));
      const y = r.bottom + 8 + approxH > window.innerHeight - 10 ? r.top - approxH - 8 : r.bottom + 8;
      setTip({ text, x, y });
    };

    const clearTip = () => {
      activeTargetRef.current = null;
      setTip(null);
    };

    const onOut = (e: PointerEvent) => {
      const cur = activeTargetRef.current;
      if (cur && !cur.contains(e.relatedTarget as Node | null)) {
        clearTip();
      }
    };

    const mo = new MutationObserver(() => {
      const cur = activeTargetRef.current;
      if (cur && !cur.isConnected) {
        clearTip();
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('pointerdown', clearTip);
    document.addEventListener('keydown', clearTip);
    return () => {
      mo.disconnect();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('pointerdown', clearTip);
      document.removeEventListener('keydown', clearTip);
    };
  }, []);

  if (!tip) return null;
  return (
    <div className="aml-tip" style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  );
}
