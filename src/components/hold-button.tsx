"use client";

import { useEffect, useRef, useState } from "react";

const holdMs = 850;

// Commit on release so moving away, scrolling or cancelling never deletes.
export function HoldButton({ action, onConfirm, disabled }: {
  action: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const started = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => setReady(true), holdMs);
    return () => window.clearTimeout(timer);
  }, [holding]);

  function cancel() {
    started.current = null;
    setHolding(false);
    setReady(false);
  }

  return <button type="button" disabled={disabled} className="hold-button"
    style={{ animationDuration: holdMs + "ms" }} data-holding={holding}
    onContextMenu={event => event.preventDefault()}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      started.current = performance.now();
      setHolding(true);
    }}
    onPointerMove={event => {
      if (!holding || !event.isPrimary) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) cancel();
    }}
    onPointerUp={event => {
      if (!event.isPrimary) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
        event.clientY >= rect.top && event.clientY <= rect.bottom;
      const held = started.current !== null && performance.now() - started.current >= holdMs;
      cancel();
      if (held && inside && !event.currentTarget.matches(":disabled")) onConfirm();
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel} onBlur={cancel}
    onKeyDown={event => { if (event.key === "Escape") cancel(); }}
    onClick={event => {
      // Keyboard and assistive technology can confirm without a timed gesture.
      if (event.detail === 0 && window.confirm(action + "?")) onConfirm();
    }}>
    <span className={ready ? "invisible" : ""}>Hold to {action.toLowerCase()}</span>
    {ready && <span className="release-label">Release now</span>}
  </button>;
}
