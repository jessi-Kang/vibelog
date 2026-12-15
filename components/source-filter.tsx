"use client";
/**
 * 로그 목록(/log)의 출처 거르기 — 프로젝트·채널·실험실을 구분으로 묶는다 (12/12, 시안 B안).
 *
 * 출처마다 칩을 하나씩 두던 때는 프로젝트·채널이 한 줄에 섞여 가로로 흘렀고, 실험실 주제는 빠져 있었다.
 * 출처가 수십 개로 늘어도 줄이 길어지지 않게, 좁은 화면 위 줄에는 구분 칩만 두고 구분을 누르면 그 구분의
 * 목록이 아래에서 올라온다(10개가 넘으면 찾기 칸). 넓은 화면 오른쪽 칸은 구분마다 많이 쓴 다섯 개만 펴고
 * 나머지는 "N개 더 보기"로 접는다.
 *
 * 고른 값은 출처 이름(apart) 또는 구분 전체(`g:project`)이고, 주소 ?project=에 그대로 들어간다.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { ChevronDown, XMark } from "./ui";
import { useFocusTrap } from "@/lib/use-focus-trap";

export type SourceGroup = "project" | "channel" | "lab";

export interface FilterSource {
  slug: string;
  name: string;
  nameEn?: string;
  group: SourceGroup;
}

export const GROUP_ORDER: SourceGroup[] = ["project", "channel", "lab"];
const GROUP_NAME: Record<SourceGroup, { ko: string; en: string }> = {
  project: { ko: "프로젝트", en: "Projects" },
  channel: { ko: "채널", en: "Channels" },
  lab: { ko: "실험실", en: "Lab" },
};
export const groupValue = (g: SourceGroup) => `g:${g}`;
/** 넓은 화면에서 구분마다 펴 두는 개수 */
const OPEN_ROWS = 5;
/** 목록에 찾기 칸을 붙이는 개수 */
const SEARCH_FROM = 11;

export function SourceFilter({
  sources,
  counts,
  value,
  onChange,
  label,
}: {
  sources: FilterSource[];
  /** 출처 slug별 글 수 ("all" 포함) */
  counts: Record<string, number>;
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const [sheet, setSheet] = useState<SourceGroup | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});

  const groups = useMemo(
    () =>
      GROUP_ORDER.map((g) => {
        const items = sources
          .filter((s) => s.group === g)
          .sort((a, b) => (counts[b.slug] ?? 0) - (counts[a.slug] ?? 0) || a.name.localeCompare(b.name));
        return { g, items, total: items.reduce((n, s) => n + (counts[s.slug] ?? 0), 0) };
      }).filter((x) => x.items.length > 0),
    [sources, counts],
  );
  if (sources.length < 2) return null;

  const nameOf = (s: { name: string; nameEn?: string }) => (en ? (s.nameEn ?? s.name) : s.name);
  const gName = (g: SourceGroup) => (en ? GROUP_NAME[g].en : GROUP_NAME[g].ko);
  const picked = sources.find((s) => s.slug === value);

  const chip = (on: boolean) =>
    `hit inline-flex min-h-8 flex-none cursor-pointer items-center whitespace-nowrap rounded-sm border px-3 font-sans text-xs transition-colors duration-150 ${
      on ? "border-line-strong bg-panel2 font-bold text-ink" : "border-line bg-transparent font-medium text-muted"
    }`;
  const dot = (slug: string) => (
    <span aria-hidden className="mr-1.5 text-[8px] align-[1px]" style={{ color: projectColor(slug) }}>
      ●
    </span>
  );
  const num = (n?: number) => (n != null ? <span className="ml-1.5 tabular-nums text-muted">{n}</span> : null);

  // 넓은 화면의 한 줄 — 프로젝트 칩을 세로로 쌓던 모양 그대로
  const row = (v: string, text: React.ReactNode, n: number | undefined, slug?: string) => {
    const on = value === v;
    return (
      <button
        key={v}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(v)}
        className={`hit flex min-h-11 w-full cursor-pointer items-center border-b border-line text-left font-sans text-sm transition-colors duration-150 ${
          on ? "font-bold text-ink" : "font-medium text-muted hover:text-ink-soft"
        }`}
      >
        {slug && dot(slug)}
        <span className="min-w-0 truncate">{text}</span>
        {n != null && <span className="ml-auto pl-3 tabular-nums text-muted">{n}</span>}
      </button>
    );
  };

  return (
    <>
      {/* 좁은 화면: 전체 + 구분 칩. 출처를 고르면 그 구분 칩이 출처 이름으로 바뀐다 */}
      <div
        role="group"
        aria-label={label}
        className="-mx-1 flex gap-1.5 overflow-x-auto overflow-y-hidden px-1 py-[8px] [scrollbar-width:none] lg:hidden"
      >
        <button type="button" aria-pressed={value === "all"} onClick={() => onChange("all")} className={chip(value === "all")}>
          {en ? "All" : "전체"}
          {num(counts.all)}
        </button>
        {groups.map(({ g, total }) => {
          const mine = picked?.group === g ? picked : undefined;
          const whole = value === groupValue(g);
          if (mine) {
            return (
              <span key={g} className="flex flex-none">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`${gName(g)}: ${nameOf(mine)}`}
                  onClick={() => setSheet(g)}
                  className={`${chip(true)} rounded-r-none border-r-0 pr-2`}
                >
                  {dot(mine.slug)}
                  {nameOf(mine)}
                  {num(counts[mine.slug])}
                </button>
                <button
                  type="button"
                  aria-label={en ? `Clear ${nameOf(mine)}` : `${nameOf(mine)} 거르기 풀기`}
                  onClick={() => onChange("all")}
                  className={`${chip(true)} rounded-l-none border-l-0 pl-1.5 pr-2.5 text-muted`}
                >
                  <XMark />
                </button>
              </span>
            );
          }
          return (
            <button
              key={g}
              type="button"
              aria-haspopup="dialog"
              aria-pressed={whole}
              onClick={() => setSheet(g)}
              className={chip(whole)}
            >
              {gName(g)}
              {num(total)}
              <ChevronDown size={16} className="-mr-1 ml-1.5 text-muted" />
            </button>
          );
        })}
      </div>

      {/* 넓은 화면: 구분마다 묶은 세로 목록 */}
      <div role="group" aria-label={label} className="hidden lg:flex lg:flex-col">
        <div className="border-t border-line">{row("all", en ? "All" : "전체", counts.all)}</div>
        {groups.map(({ g, items, total }) => {
          const open = more[g] || items.length <= OPEN_ROWS + 1;
          const shown = open ? items : items.slice(0, OPEN_ROWS);
          // 접힌 쪽에 든 것을 골랐으면 그것도 보이게 둔다
          if (!open && picked?.group === g && !shown.includes(picked)) shown.push(picked);
          const rest = items.length - shown.length;
          return (
            <div key={g} className="mt-5">
              <button
                type="button"
                aria-pressed={value === groupValue(g)}
                onClick={() => onChange(groupValue(g))}
                className={`hit flex min-h-8 w-full cursor-pointer items-center border-b border-line pb-1.5 text-left font-sans text-xs transition-colors duration-150 ${
                  value === groupValue(g) ? "font-bold text-ink" : "text-muted hover:text-ink-soft"
                }`}
              >
                {gName(g)}
                <span className="ml-1.5 tabular-nums">· {items.length}</span>
                <span className="ml-auto tabular-nums">{total}</span>
              </button>
              {shown.map((s) => row(s.slug, nameOf(s), counts[s.slug], s.slug))}
              {rest > 0 && (
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setMore((m) => ({ ...m, [g]: true }))}
                  className="hit flex min-h-11 cursor-pointer items-center font-sans text-xs text-accent"
                >
                  {en ? `${rest} more` : `${rest}개 더 보기`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {sheet && (
        <SourceSheet
          title={gName(sheet)}
          items={groups.find((x) => x.g === sheet)?.items ?? []}
          total={groups.find((x) => x.g === sheet)?.total ?? 0}
          wholeValue={groupValue(sheet)}
          value={value}
          counts={counts}
          nameOf={nameOf}
          en={en}
          onPick={(v) => {
            onChange(v);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}

/** 좁은 화면에서 구분 칩을 누르면 아래에서 올라오는 목록 */
function SourceSheet({
  title,
  items,
  total,
  wholeValue,
  value,
  counts,
  nameOf,
  en,
  onPick,
  onClose,
}: {
  title: string;
  items: FilterSource[];
  total: number;
  wholeValue: string;
  value: string;
  counts: Record<string, number>;
  nameOf: (s: FilterSource) => string;
  en: boolean;
  onPick: (v: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useFocusTrap(box, false);

  useEffect(() => {
    opener.current = document.activeElement;
    const first = box.current?.querySelector<HTMLElement>("[data-first]");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);

  const needle = q.trim().toLowerCase();
  const list = needle
    ? items.filter((s) => s.name.toLowerCase().includes(needle) || (s.nameEn ?? "").toLowerCase().includes(needle))
    : items;
  const search = items.length >= SEARCH_FROM;

  const item = (v: string, text: string, n: number | undefined, first?: boolean, slug?: string) => {
    const on = value === v;
    return (
      <button
        key={v}
        type="button"
        role="option"
        aria-selected={on}
        {...(first ? { "data-first": "" } : {})}
        onClick={() => onPick(v)}
        className={`flex min-h-[44px] w-full cursor-pointer items-center border-b border-line text-left font-sans text-sm ${
          on ? "font-bold text-accent" : "text-ink"
        }`}
      >
        {slug && (
          <span aria-hidden className="mr-2 text-[8px]" style={{ color: projectColor(slug) }}>
            ●
          </span>
        )}
        <span className="min-w-0 truncate">{text}</span>
        {n != null && <span className="ml-auto pl-3 tabular-nums text-muted">{n}</span>}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button
        type="button"
        aria-label={en ? "Close" : "닫기"}
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-bg-deep/70"
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-x-0 bottom-0 flex max-h-[75dvh] flex-col rounded-t-xl border-t border-line-strong bg-panel px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3.5"
      >
        <div className="flex items-center justify-between pb-2.5">
          <span className="font-sans text-base font-bold text-ink">{title}</span>
          <button type="button" onClick={onClose} className="hit min-h-8 cursor-pointer font-sans text-sm text-muted">
            {en ? "Close" : "닫기"}
          </button>
        </div>
        {search && (
          <label className="mb-1.5 block">
            <span className="sr-only">{en ? `Find in ${title}` : `${title} 찾기`}</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={en ? `Find in ${title}` : `${title} 찾기`}
              className="h-[44px] w-full rounded-md border border-line bg-bg px-3 font-sans text-base text-ink placeholder:text-muted focus:border-accent"
            />
          </label>
        )}
        <div role="listbox" aria-label={title} className="min-h-0 overflow-y-auto overscroll-contain">
          {!needle && item(wholeValue, en ? `All ${title.toLowerCase()}` : `${title} 전체`, total, true)}
          {list.map((s, i) => item(s.slug, nameOf(s), counts[s.slug], needle ? i === 0 : false, s.slug))}
          {needle && list.length === 0 && (
            <p className="py-4 font-sans text-sm text-muted">{en ? "No match" : "맞는 것이 없습니다"}</p>
          )}
        </div>
      </div>
    </div>
  );
}
