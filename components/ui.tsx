"use client";

import type { ReactNode } from "react";

export const btn = "cursor-pointer rounded bg-line px-3.5 py-2 text-sm font-semibold text-ink enabled:hover:bg-[#ffd95f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper disabled:cursor-default disabled:opacity-35";
export const ghost = "cursor-pointer rounded border border-paper/25 px-3.5 py-2 text-sm font-medium text-paper enabled:hover:border-paper/60 focus-visible:outline-2 focus-visible:outline-line disabled:opacity-35";

export function Window({ title, sub, onClose, children, wide }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <section aria-label={title} className={`scroll pointer-events-auto absolute top-1/2 left-1/2 max-h-[86vh] w-[min(94vw,var(--w))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-panel/95 p-6`} style={{ "--w": wide ? "820px" : "560px" } as React.CSSProperties}>
      <header className="mb-4 flex items-start justify-between gap-4">
        <div><h2 className="font-display text-xl font-extrabold">{title}</h2>{sub && <div className="mt-1 text-sm text-paper/75">{sub}</div>}</div>
        <button type="button" className={ghost} onClick={onClose}>Закрыть</button>
      </header>
      {children}
    </section>
  );
}
export function Row({ title, text, children }: { title: ReactNode; text?: ReactNode; children?: ReactNode }) {
  return <li className="flex items-center justify-between gap-4 border-t border-paper/12 py-3 first:border-0"><div className="min-w-0"><p className="font-semibold">{title}</p>{text && <p className="text-sm text-paper/70">{text}</p>}</div><div className="flex shrink-0 items-center gap-2">{children}</div></li>;
}
