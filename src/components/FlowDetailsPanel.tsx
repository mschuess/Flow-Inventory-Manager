import { useEffect, useRef } from 'react';
import type { FlowInventoryItem } from '../models/flow';
import FlowDetails from './FlowDetails';

interface Props { flow: FlowInventoryItem; origin: HTMLElement | null; onClose: () => void; compatibilityMode?: boolean; onRetryAnalysis?: () => void; onRetryMetadata?: () => void }

export default function FlowDetailsPanel({ flow, origin, onClose, compatibilityMode = false, onRetryAnalysis, onRetryMetadata }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = panel.current?.querySelector<HTMLButtonElement>('.details-close');
    close?.focus();
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Tab' && panel.current) {
        const focusable = [...panel.current.querySelectorAll<HTMLElement>('button,[href],[tabindex]:not([tabindex="-1"])')].filter((item) => !item.hasAttribute('disabled'));
        if (!focusable.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); origin?.focus(); };
  }, [onClose, origin]);
  return <div className="details-backdrop"><div className="details-panel" role="dialog" aria-modal="true" aria-labelledby="details-title" ref={panel}>
    <header><div><p className="eyebrow">Flow details</p><h2 id="details-title">{flow.name}</h2></div><button className="details-close" type="button" aria-label="Close flow details" onClick={onClose}>×</button></header>
    <FlowDetails flow={flow} compatibilityMode={compatibilityMode} onRetryAnalysis={onRetryAnalysis} onRetryMetadata={onRetryMetadata} />
  </div></div>;
}
