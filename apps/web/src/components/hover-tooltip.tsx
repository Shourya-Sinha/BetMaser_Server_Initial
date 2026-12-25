"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function HoverTooltip({
  title,
  description,
  status,
  children,
}: {
  title: string;
  description: string;
  status?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  function showTooltip() {
    if (typeof window === "undefined" || window.innerWidth < 1024) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 288;
    setPosition({
      left: Math.max(12, Math.min(rect.right + 12, window.innerWidth - width - 12)),
      top: Math.max(12, Math.min(rect.top, window.innerHeight - 170)),
    });
    setOpen(true);
  }

  return (
    <>
      <div
        ref={triggerRef}
        className="block w-full"
        onMouseEnter={showTooltip}
        onMouseLeave={() => setOpen(false)}
        onFocus={showTooltip}
        onBlur={() => setOpen(false)}
      >
        {children}
      </div>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              id={tooltipId}
              role="tooltip"
              className="pointer-events-none fixed z-[100] w-72 rounded-xl border border-line bg-panel p-3 shadow-card"
              style={{ left: position.left, top: position.top }}
            >
              <div className="text-xs font-semibold text-ink">{title}</div>
              <p className="mt-1.5 text-xs leading-5 text-muted">{description}</p>
              {status && <div className="mt-2 text-[10px] font-medium uppercase tracking-wide text-accent">{status}</div>}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
