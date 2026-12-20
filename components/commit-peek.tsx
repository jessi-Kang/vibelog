"use client";
/** 시안용 — 글 머리 "커밋 N"에서 그 커밋 제목 보기. A: 말풍선(호버·누르기), B: 아래로 펼치기 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GitLogRow as LogRow } from "@/lib/git-log-rows";
import { splitType } from "@/lib/git-log-rows";
import { ChevronDown } from "./ui";

const MAX = 6;
const EDGE = 16;
const GAP = 8;

function typeCls(t: string) {
  return t === "feat" ? "text-accent" : t === "fix" ? "text-warn" : "text-muted";
}

function Rows({ rows, en, total }: { rows: LogRow[]; en: boolean; total: number }) {
  const shown = rows.slice(0, MAX);
  const rest = rows.slice(MAX).reduce((n, r) => n + (r.kind === "pull" ? r.count : 1), 0);
  const line = (msg: string, kid = false) => {
    const { type, text } = splitType(msg);
    return (
      <div className={`flex gap-2.5 text-sm leading-snug ${kid ? "py-0.5" : ""}`}>
        <span className={`w-[6ch] flex-none pt-0.5 font-mono text-xs ${typeCls(type)}`}>{type}</span>
        <span className="min-w-0 text-ink-soft [word-break:keep-all] [overflow-wrap:anywhere]">{text}</span>
      </div>
    );
  };
  return (
    <>
      <div className="flex flex-col">
        {shown.map((r, i) => (
          <div key={i} className={`py-2 ${i < shown.length - 1 ? "border-b border-line" : ""}`}>
            {r.kind === "commit" ? (
              line(r.msg)
            ) : (
              <>
                <div className="flex gap-2.5 text-sm leading-snug">
                  <span className="w-[6ch] flex-none pt-0.5 font-mono text-xs text-ink">PR</span>
                  <span className="min-w-0 font-medium text-ink [word-break:keep-all]">
                    {splitType(r.pull.title).text}
                    <span className="ml-1.5 whitespace-nowrap font-mono text-xs text-muted">
                      {en ? `${r.count} commits` : `커밋 ${r.count}`}
                    </span>
                  </span>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => document.getElementById("git-log")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        className="hit relative mt-1 flex w-full cursor-pointer items-center gap-1 border-t border-line pt-2.5 text-left font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85"
      >
        {rest > 0
          ? en
            ? `All ${total} commits in git log`
            : `git log에서 ${total}개 전부 보기`
          : en
            ? "Go to git log"
            : "git log로 가기"}
        <ChevronDown size={14} />
      </button>
    </>
  );
}

/** A안 — 말풍선. 마우스를 올리면 열리고, 누르면(폰) 열고 닫는다 */
export function CommitPeekA({ label, rows, en, total }: { label: string; rows: LogRow[]; en: boolean; total: number }) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const place = () => {
    const b = btn.current;
    const t = tip.current;
    if (!b || !t) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const w = t.offsetWidth;
    const left = Math.max(EDGE, Math.min(r.left - 13, vw - EDGE - w));
    setPos({ left, top: r.bottom + GAP, arrow: Math.max(12, Math.min(r.left + r.width / 2 - left, w - 12)) });
  };
  useLayoutEffect(() => {
    if (open) place();
    else setPos(null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!btn.current?.contains(n) && !tip.current?.contains(n)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place);
    };
  }, [open]);

  const hover = (on: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(on), on ? 120 : 180);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
        className={`hit relative cursor-pointer underline decoration-dotted decoration-1 underline-offset-[3px] transition-colors duration-150 ${
          open ? "text-accent decoration-accent" : "decoration-muted hover:text-ink hover:decoration-ink"
        }`}
      >
        {label}
      </button>
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="dialog"
            aria-label={label}
            onPointerEnter={hover(true)}
            onPointerLeave={hover(false)}
            style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
            className="fixed z-40 w-[min(400px,calc(100vw-32px))] rounded-md border border-line-strong bg-panel2 px-3.5 pb-2.5 pt-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
          >
            <Rows rows={rows} en={en} total={total} />
            <span
              aria-hidden
              style={{ left: pos?.arrow ?? 0 }}
              className="absolute -top-[6px] block size-2.5 -translate-x-1/2 rotate-45 border-l border-t border-line-strong bg-panel2"
            />
          </div>,
          document.body,
        )}
    </>
  );
}

/** B안 — 펼치기. 누르면 메타 줄 바로 아래에 목록이 펼쳐진다 (호버 없음, 폰과 같은 동작) */
export function CommitPeekB({
  label,
  open,
  onToggle,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={`hit relative inline-flex cursor-pointer items-center gap-0.5 transition-colors duration-150 ${open ? "text-accent" : "hover:text-ink"}`}
    >
      {label}
      <ChevronDown size={13} className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

export function CommitPeekPanel({ rows, en, total }: { rows: LogRow[]; en: boolean; total: number }) {
  return (
    <div className="rounded-md border border-line bg-panel px-3.5 pb-2.5 pt-1">
      <Rows rows={rows} en={en} total={total} />
    </div>
  );
}
