"use client";
/**
 * 원료 목록(채널 게시물·실험실 메모·프로젝트 쇼츠)의 정렬·거르기 (12/12, 시안 A안 — 버튼 하나에 한 메뉴).
 * 버튼은 목록 위에 줄을 더하지 않고 탭 줄 오른쪽 빈자리에 둔다. 그 탭을 골랐을 때만 나타난다
 * (components/view-tabs.tsx가 그린다). 목록 위에 새 줄을 두면 그만큼 목록이 밀렸다.
 *
 * 목록(게시물 격자 등)은 자기 탭 칸 안에서 useSourceView로 거를 갈래를 알리고 지금 고른 값을 받는다.
 * 갈래가 둘 미만이면 메뉴에 거르기 묶음을 두지 않는다 — 고를 게 없는 거르기는 잡음이다.
 */
import { track } from "@/lib/track";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { useLang } from "./lang";

export type SourceOrder = "new" | "old";

export interface SourceOption {
  key: string;
  ko: string;
  en: string;
  count: number;
}

export interface SourceState {
  order: SourceOrder;
  /** "all"이면 거르지 않는다 */
  filter: string;
  options: SourceOption[];
  /** 거르기 묶음의 이름 — 형식, 도구 */
  group?: { ko: string; en: string };
}

export const INITIAL_SOURCE: SourceState = { order: "new", filter: "all", options: [] };

interface Ctx {
  state: SourceState;
  set: (patch: Partial<SourceState>) => void;
}

export const SourceViewContext = createContext<Ctx | null>(null);

/** 목록이 부른다 — 거를 갈래를 알리고 지금 고른 정렬·거르기를 받는다. 탭 밖에서 쓰면 기본값(최신순, 전체) */
export function useSourceView(options: SourceOption[] = [], group?: { ko: string; en: string }): { order: SourceOrder; filter: string } {
  const ctx = useContext(SourceViewContext);
  const sig = JSON.stringify([options, group]);
  const set = ctx?.set;
  useEffect(() => {
    set?.({ options, group });
    // options·group은 sig로 비교한다 — 렌더마다 새 배열이라 그대로 넣으면 끝없이 다시 알린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, set]);
  if (!ctx) return { order: "new", filter: "all" };
  // 고른 갈래가 사라졌으면(새 게시물이 들어와 목록이 바뀐 때 등) 전체로 본다
  const filter = ctx.state.filter !== "all" && !options.some((o) => o.key === ctx.state.filter) ? "all" : ctx.state.filter;
  return { order: ctx.state.order, filter };
}

/** 시각 문자열로 정렬 — 최신순이면 큰 값부터 */
export function byOrder<T>(list: T[], at: (x: T) => string, order: SourceOrder): T[] {
  return [...list].sort((a, b) => (order === "new" ? at(b).localeCompare(at(a)) : at(a).localeCompare(at(b))));
}

function AdjustIcon() {
  return (
    <svg width={15} height={15} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="block flex-none">
      <path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h11M19 18h1" />
      <circle cx={14} cy={6} r={2} />
      <circle cx={8} cy={12} r={2} />
      <circle cx={17} cy={18} r={2} />
    </svg>
  );
}

/** 탭 줄 오른쪽의 버튼과 메뉴 */
export function SourceMenu({ state, set: setState }: Ctx) {
  // 정렬·거르기를 바꾼 것도 방문 행동 기록에 남긴다 (lib/track.ts)
  const set = (patch: Partial<SourceState>) => {
    track("sort", { value: patch.order ?? `filter:${patch.filter ?? ""}` });
    setState(patch);
  };
  const { lang } = useLang();
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const filters = state.options.length >= 2 ? state.options : [];
  const filter = filters.some((o) => o.key === state.filter) ? state.filter : "all";
  const picked = filters.find((o) => o.key === filter);
  const orderLabel = state.order === "new" ? (en ? "Newest" : "최신순") : en ? "Oldest" : "오래된 순";
  const now = picked ? `${en ? picked.en : picked.ko} · ${orderLabel}` : orderLabel;
  const changed = state.order !== "new" || filter !== "all";

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        box.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  // 위아래 화살표로 항목 사이를 옮긴다
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const item = (key: string, label: string, on: boolean, pick: () => void, count?: number) => (
    <button
      key={key}
      type="button"
      role="menuitemradio"
      aria-checked={on}
      onClick={() => {
        pick();
        setOpen(false);
      }}
      className={`flex min-h-[44px] cursor-pointer items-center gap-4 whitespace-nowrap rounded-sm px-3 text-left text-base transition-colors duration-150 hover:bg-line focus-visible:bg-line ${on ? "bg-line/60 font-bold text-accent" : "text-ink-soft hover:text-ink"}`}
    >
      {/* 고른 줄은 바탕·굵기·강조색으로 보인다 — 체크 칸을 이름 앞에 두던 때는 고르지 않은 줄에도
          빈 칸이 남아 제목과 이름 앞이 어색하게 비었다 (12/13) */}
      {/* 이름과 숫자는 같은 기준선에 (12/16) — 각자 가운데 맞춤이면 기기마다 숫자 높이가 달라진다 */}
      <span className="flex flex-1 items-baseline gap-4">
        <span className="flex-1">{label}</span>
        {count != null && <span className="font-mono text-xs font-normal tabular-nums text-muted">{count}</span>}
      </span>
    </button>
  );

  const heading = (text: string) => <span className="px-3 pb-1 pt-2 text-2xs font-bold text-muted">{text}</span>;
  const total = state.options.reduce((n, o) => n + o.count, 0);

  return (
    <div ref={box} className="relative ml-auto flex flex-none items-center self-stretch">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={en ? `Sort and filter: ${now}` : `정렬·거르기: ${now}`}
        onClick={() => setOpen(!open)}
        className={`hit flex h-[30px] min-w-[30px] cursor-pointer items-center justify-center gap-1.5 -mr-[7px] rounded-md px-[7px] text-sm transition-colors duration-150 hover:bg-panel2 sm:-mr-2.5 sm:px-2.5 ${
          changed ? "text-accent" : "text-ink-soft hover:text-ink"
        } ${open ? "bg-panel2" : ""}`}
      >
        <AdjustIcon />
        {/* 좁은 화면은 아이콘만 — 탭 셋과 한 줄에 들어가야 한다 */}
        <span aria-hidden="true" className="hidden whitespace-nowrap sm:inline">
          {now}
        </span>
      </button>
      {/* 고른 값이 바뀌면 화면 읽기 프로그램에 알린다 */}
      <span className="sr-only" aria-live="polite">
        {now}
      </span>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={en ? "Sort and filter" : "정렬·거르기"}
          onKeyDown={move}
          className="absolute right-0 top-full z-20 flex min-w-[200px] flex-col rounded-b-md border border-line-strong bg-panel2 p-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
        >
          {heading(en ? "Sort" : "정렬")}
          {item("new", en ? "Newest" : "최신순", state.order === "new", () => set({ order: "new" }))}
          {item("old", en ? "Oldest" : "오래된 순", state.order === "old", () => set({ order: "old" }))}
          {filters.length > 0 && (
            <>
              <span className="mx-1 my-1 border-t border-line" />
              {heading(state.group ? (en ? state.group.en : state.group.ko) : en ? "Show" : "보기")}
              {item("all", en ? "All" : "전체", filter === "all", () => set({ filter: "all" }), total)}
              {filters.map((o) => item(o.key, en ? o.en : o.ko, filter === o.key, () => set({ filter: o.key }), o.count))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
