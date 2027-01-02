"use client";
/**
 * 홈 통계와 잔디의 기간 고르기 (2027-01-02, 시안 2안) — 평소에는 "최근 30일" 한 줄이고 누르면 세 기간이 펼쳐진다.
 * 기간 셋을 늘 늘어놓으면 숫자보다 먼저 눈에 들어왔다. 여닫기와 키보드는 정렬·거르기 메뉴(source-view.tsx)와 같다.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { HOME_PERIODS, type HomePeriod } from "@/lib/commit-hours";
import { track } from "@/lib/track";
import { useLang } from "./lang";
import { ChevronDown } from "./ui";
import { useDismiss } from "./use-dismiss";

const NAME: Record<HomePeriod, { ko: string; en: string }> = {
  7: { ko: "최근 7일", en: "Last 7 days" },
  30: { ko: "최근 30일", en: "Last 30 days" },
  91: { ko: "최근 3개월", en: "Last 3 months" },
};

export function PeriodMenu({ period, onPick }: { period: HomePeriod; onPick: (p: HomePeriod) => void }) {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  const inside = useCallback((t: Element) => !!box.current?.contains(t), []);
  useDismiss(open, close, inside);

  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") button.current?.focus();
    if (e.key === "Tab") close();
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div ref={box} className="relative self-start">
      <h2 className="m-0 flex text-sm leading-none">
        <button
          ref={button}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="hit -m-1 inline-flex cursor-pointer items-center gap-1 rounded-sm p-1 font-alnum text-sm font-normal leading-none text-ink-soft transition-colors duration-150 hover:text-ink"
        >
          {NAME[period][lang]}
          <ChevronDown className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {/* 고른 기간이 바뀌면 화면 읽기 프로그램에 알린다 */}
      <span className="sr-only" aria-live="polite">
        {NAME[period][lang]}
      </span>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={lang === "ko" ? "기간" : "Period"}
          onKeyDown={onKeyDown}
          className="absolute left-0 top-full z-20 mt-2.5 flex w-max min-w-[140px] flex-col rounded-md border border-line-strong bg-panel2 p-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
        >
          {HOME_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              role="menuitemradio"
              aria-checked={p === period}
              onClick={() => {
                if (p !== period) track("sort", { tab: "home", value: `period:${p}` });
                onPick(p);
                close();
                button.current?.focus({ preventScroll: true });
              }}
              className={`flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-sm px-3 text-left font-alnum text-sm transition-colors duration-150 hover:bg-line focus-visible:bg-line ${p === period ? "bg-line/60 font-bold text-accent" : "text-ink-soft hover:text-ink"}`}
            >
              {NAME[p][lang]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
