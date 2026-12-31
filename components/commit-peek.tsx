"use client";
/**
 * 글 머리 "커밋 N"의 말풍선 — 그날 커밋 제목을 위에서 몇 줄 보여 준다 (12/20 시안 A안).
 * 커밋 수만 보고는 무슨 일이 들어갔는지 알려면 글 끝 git log까지 내려가야 했다.
 *
 * - 넓은 화면은 마우스를 올리면, 폰은 누르면 열린다. 다시 누르기·바깥 누르기·Esc로 닫는다.
 * - 글 끝 git log와 겹치지 않게 위 6줄만, PR은 제목과 커밋 수만 둔다. 끝 줄을 누르면 git log로 간다.
 * - 아래로 띄우고, 아래 자리가 모자라면 위로 띄운다. 화면 가장자리 16px 안으로 밀고 꼬리만 숫자를 가리킨다.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { track } from "@/lib/track";
import { splitType, type GitLogRow } from "@/lib/git-log-rows";
import { ChevronDown, TailSpace } from "./ui";

const MAX = 6;
const EDGE = 16;
const GAP = 8;
/** 말풍선 안쪽 여백 + 테두리 — 글 시작을 숫자 첫 글자에 맞출 때 이만큼 왼쪽으로 뺀다 */
const INSET = 21;

const typeCls = (t: string) => (t === "feat" ? "text-accent" : t === "fix" ? "text-warn" : "text-muted");

/** 숫자를 누르면 뜨는 말풍선 — 커밋(CommitPeek)과 소스(components/source-log.tsx)가 같이 쓴다 */
export function Peek({
  label,
  event,
  footer,
  children,
}: {
  label: string;
  event: "commits" | "sources";
  /** 끝 줄 — 글 아래 원료 칸으로 간다 */
  footer?: { text: string; target: string; onGo?: () => void };
  children: ReactNode;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number; above: boolean } | null>(null);

  const place = useCallback(() => {
    const b = btn.current;
    const t = tip.current;
    if (!b || !t) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const left = Math.max(EDGE, Math.min(r.left - INSET, vw - EDGE - w));
    // 아래가 모자라면(글 끝 소식, 폰 아래 메뉴) 위로 띄운다. 위에도 모자라면 아래 그대로
    const navTop = document.querySelector("[data-bottom-nav]")?.getBoundingClientRect().top ?? window.innerHeight;
    const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    const above = r.bottom + GAP + h > Math.min(navTop, window.innerHeight) - 8 && r.top - GAP - h >= Math.max(headerBottom, 0) + 8;
    setPos({
      left,
      top: above ? r.top - GAP - h : r.bottom + GAP,
      arrow: Math.max(12, Math.min(r.left + r.width / 2 - left, w - 12)),
      above,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
    else setPos(null);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!btn.current?.contains(n) && !tip.current?.contains(n)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (on: boolean, how: string) => {
    if (on && !open) track(event, { how });
    setOpen(on);
  };
  // 마우스만 — 폰에서 누를 때도 pointerenter가 먼저 와서, 그대로 두면 열리자마자 click이 닫았다
  const hover = (on: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => show(on, "hover"), on ? 120 : 200);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => show(!open, "tap")}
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
            className="fixed z-40 w-[min(400px,calc(100vw-32px))] rounded-md border border-line-strong bg-panel2 px-[16px] pb-[14px] pt-[6px] font-sans md:px-[20px] shadow-[0_8px_20px_rgba(5,8,12,.5)] [overflow-wrap:anywhere] [word-break:keep-all]"
          >
            {children}
            {footer && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  footer.onGo?.();
                  // 접힌 묶음을 펼친 뒤의 자리로 가게 한 프레임 뒤에
                  requestAnimationFrame(() => document.getElementById(footer.target)?.scrollIntoView({ behavior: "smooth", block: "start" }));
                }}
                className="hit relative flex w-full cursor-pointer items-center gap-1 border-t border-line pt-[14px] text-left text-xs text-accent transition-opacity duration-150 hover:opacity-85"
              >
                {footer.text}
                <ChevronDown size={14} />
              </button>
            )}
            {/* 꼬리 — 용어 말풍선과 같은 모양(components/term-tip.tsx) */}
            <span
              aria-hidden
              style={{ left: pos?.arrow ?? 0 }}
              className={`absolute block size-2.5 -translate-x-1/2 rotate-45 bg-panel2 ${
                pos?.above ? "-bottom-[6px] border-b border-r border-line-strong" : "-top-[6px] border-l border-t border-line-strong"
              }`}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

export function CommitPeek({
  label,
  rows,
  total,
  en,
  msgOf,
  footer = true,
}: {
  label: string;
  rows: GitLogRow[];
  total: number;
  en: boolean;
  /** 커밋 메시지를 지금 언어로 */
  msgOf: (sha: string, msg: string, msgEn?: string) => string;
  /** 끝 줄(git log로 가기) — 소식 말풍선은 줄이 다 들어가면 두지 않는다 */
  footer?: boolean;
}) {
  const shown = rows.slice(0, MAX);
  const line = (msg: string) => {
    const { type, text } = splitType(msg);
    return (
      <>
        {/* 타입 규칙 전의 커밋과 병합 커밋은 타입이 없다 — 빈 칸을 두지 않고 제목을 줄 맨 앞에서 시작한다 */}
        {type && <span className={`w-[6ch] flex-none font-mono text-xs ${typeCls(type)}`}>{type}</span>}
        <span className="min-w-0 text-ink-soft">{text}</span>
      </>
    );
  };
  return (
    <Peek
      label={label}
      event="commits"
      footer={footer || rows.length > MAX ? { text: en ? `All ${total} commits in git log` : `git log에서 ${total}개 전부 보기`, target: "git-log" } : undefined}
    >
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((r, i) => (
          <li
            key={r.kind === "commit" ? r.sha : `pr-${r.pull.number}`}
            className={`flex items-baseline gap-2.5 py-[12px] text-sm font-normal not-italic leading-snug ${i < shown.length - 1 ? "border-b border-line" : ""}`}
          >
            {r.kind === "commit" ? (
              line(msgOf(r.sha, r.msg, r.msgEn))
            ) : (
              <>
                <span className="w-[6ch] flex-none font-mono text-xs text-ink">PR</span>
                <span className="min-w-0 font-medium text-ink">
                  {splitType(en ? r.pull.titleEn || r.pull.title : r.pull.title).text}
                  <TailSpace />
                  <span className="whitespace-nowrap font-mono text-xs font-normal text-muted">
                    {en ? `${r.count} commits` : `커밋 ${r.count}`}
                  </span>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </Peek>
  );
}
