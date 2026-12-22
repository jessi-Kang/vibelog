"use client";
/**
 * 채널 페이지 "작업 기록" 탭 (12/16) — 그 채널의 콘텐츠를 만들며 한 일(무슨 일이 있었나 · 그래서 무엇을 정했나 · 전후 캡처)을
 * 날짜별로 한 줄씩 둔다 (lib/worklog.ts). 시안 /channel-log/worklog-mock A안.
 *
 * 12/21 시안 /channel-log/worklog-find-mock A안 — 하루 25건씩 쌓이자 카드를 다 펼친 목록은 원하는 날·일을 찾기 어려웠다.
 * 위 줄에 이전 날·날짜 고르기·다음 날과 검색 칸, 그 아래 종류 칩을 두고, 기록은 한 줄(폰은 두 줄)로 접어
 * 누르면 펼친다. 공유·숨김은 펼친 줄에만 둔다. 탭 줄의 정렬 메뉴는 정렬만 맡는다(종류는 칩이 맡는다).
 *
 * 공개된 채널로그가 재료로 쓴 기록은 페이지에 미리 그려 두고, 아직 글에 들어가지 않은 기록은 브라우저가
 * /api/channel-worklog에서 받아 끼운다 — 게시물 탭처럼 받는 즉시 보인다. 관리자에게는 하나씩 숨긴 기록도
 * 눈 아이콘과 함께 섞는다. 캡처를 누르면 그 장부터 크게 본다.
 */
import Image from "next/image";
import Link from "@/components/intent-link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLang } from "./lang";
import { usePrivate } from "./private-data";
import { useLiveHidden } from "./live-hidden";
import { VisibilityToggle } from "./visibility-toggle";
import { ShareButton, useOpenParam } from "./share";
import { codeParts, labeledSections, paragraphs, type SectionTone } from "@/lib/paragraphs";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { Arrow, ChevronDown, ChevronRight, EmptyState } from "./ui";
import { byOrder, useSourceView } from "./source-view";
import { sharedFetch } from "@/lib/shared-fetch";
import { postPath } from "@/lib/post-id";
import {
  wlogId,
  WORKLOG_TYPE_LABEL,
  WORKLOG_TYPES,
  type WorklogItem,
  type WorklogType,
} from "@/lib/worklog";
import { ev, track } from "@/lib/track";

const PAGE = 40;
/** 서버가 CDN에 1분 두므로 그만큼 지나면 다시 받는다 */
const share = sharedFetch<WorklogItem[]>(60_000);

export function loadLiveWorklog(
  slug: string,
  all = false,
): Promise<WorklogItem[]> {
  return share(`${slug}${all ? "?all" : ""}`, () =>
    fetch(
      `/api/channel-worklog/${encodeURIComponent(slug)}${all ? "?all=1" : ""}`,
    )
      .then((r) =>
        r.ok ? (r.json() as Promise<{ items?: WorklogItem[] }>) : { items: [] },
      )
      .then((d) => (Array.isArray(d.items) ? d.items : []))
      .catch(() => []),
  );
}

/** 아직 글에 들어가지 않은 기록 — known(페이지에 이미 그린 것)은 뺀다. 관리자면 숨긴 기록까지 */
export function useLiveWorklog(
  slug: string | undefined,
  known: Pick<WorklogItem, "key">[] = [],
): WorklogItem[] {
  const priv = usePrivate();
  const admin = Boolean(priv);
  const [items, setItems] = useState<WorklogItem[]>([]);
  useEffect(() => {
    if (!slug) return;
    let dead = false;
    void loadLiveWorklog(slug, admin).then((d) => {
      if (!dead) setItems(d);
    });
    return () => {
      dead = true;
    };
  }, [slug, admin]);
  const seen = new Set(known.map((k) => k.key));
  return items.filter((w) => !seen.has(w.key));
}

/** 종류 뱃지 색 — git log 커밋 타입과 같다: 고침 주황(fix), 새로 만듦 민트(feat), 나머지 회색 */
// 뱃지 글자는 줄 상자 가운데보다 아래에 잉크가 앉는다 — 3배 화면에서 한글 위 20·아래 15, 영어 위 23·아래 17로 재서 1px 올렸다가 글자가 위로 떠 보여 반 단계(pb-px)로 내렸는데 이번엔 처져 보여 그 사이(pb-[1.5px])로 맞췄다.
const TYPE_TONE: Record<WorklogType, string> = {
  fix: "bg-warn-soft text-warn",
  feat: "bg-accent-soft text-accent",
  // 회색 판은 펼친 줄 바탕(panel2)과 같아 보이지 않았다 — 접은 줄·펼친 줄 어디서나 색 판과 같은 대비(1.3–1.5)로
  check: "bg-line-strong/70 text-ink-soft",
  flow: "bg-line-strong/70 text-ink-soft",
};

/** 문단 안 파일 이름·코드 값은 고정폭 글자 판으로 — 줄 끝에서 갈라지지 않고 문장 단어와 갈려 보인다 (lib/paragraphs.ts codeParts) */
function Prose({ text }: { text: string }) {
  return (
    <>
      {codeParts(text).map((p, i) =>
        p.code ? (
          <code
            key={i}
            className="whitespace-nowrap rounded-sm bg-line px-1 py-px font-mono text-xs text-ink"
          >
            {p.text}
          </code>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

/** 증상·원인·해결 라벨 색 — 증상은 고침 뱃지와 같은 주황, 해결은 민트, 원인은 본문 보조색 */
const SECTION_TONE: Record<SectionTone, string> = {
  symptom: "text-warn",
  cause: "text-ink-soft",
  fix: "text-accent",
};

/**
 * 펼친 기록 본문. 증상·원인·해결 머리말이 있으면 왼쪽 라벨 칸 + 묶음마다 가는 선으로 나누고(12/21 시안 B안),
 * 없으면 문단만 나눈다. 라벨 칸 폭은 가장 긴 라벨에 맞춰 묶음끼리 같은 세로줄에서 시작한다.
 */
function WorklogBody({ text, en }: { text: string; en: boolean }) {
  const sections = labeledSections(text);
  if (!sections) {
    return (
      <div className="flex flex-col gap-2.5 font-sans text-sm leading-relaxed text-ink">
        {paragraphs(text, en).map((t, i) => (
          <p key={i} className="m-0">
            <Prose text={t} />
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 font-sans text-sm leading-relaxed text-ink md:gap-x-4">
      {sections.map((sec, i) => (
        <div
          key={i}
          className={`col-span-2 grid grid-cols-subgrid ${i > 0 ? "mt-3 border-t border-line pt-3" : ""}`}
        >
          <span
            className={`min-w-8 pt-[3px] text-xs font-bold leading-snug md:min-w-10 ${sec.tone ? SECTION_TONE[sec.tone] : ""}`}
          >
            {sec.label}
          </span>
          <div className="flex flex-col gap-2.5">
            {paragraphs(sec.text, en).map((t, j) => (
              <p key={j} className="m-0">
                <Prose text={t} />
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const kst = (at: string) => new Date(new Date(at).getTime() + 9 * 3600_000);
const dayKey = (at: string) => kst(at).toISOString().slice(0, 10);
const dayLabel = (day: string, en: boolean) => {
  const [y, m, d] = day.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return en
    ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]}, ${m}/${d}`
    : `${m}/${d} ${"일월화수목금토"[w]}`;
};
const timeOf = (at: string) => {
  const k = kst(at);
  return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
};

function Svg({
  size = 16,
  children,
}: {
  size?: number;
  children: React.ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className="block flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}
/** Tabler calendar */
const CalendarIcon = () => (
  <Svg>
    <rect x="4" y="5" width="16" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M4 11h16" />
  </Svg>
);
/** Tabler search */
const SearchIcon = () => (
  <Svg size={18}>
    <circle cx="10" cy="10" r="7" />
    <path d="m21 21l-6-6" />
  </Svg>
);
/** Tabler photo — 접은 줄의 캡처 수 */
const PhotoIcon = () => (
  <Svg size={14}>
    <path d="M15 8h.01" />
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="m3 16l5-5c.9-.9 2.1-.9 3 0l5 5M14 14l1-1c.9-.9 2.1-.9 3 0l3 3" />
  </Svg>
);

/** 날짜 고르기 — 고르면 그날 머리로 내려간다. 고른 줄은 바탕·굵기·강조색 (정렬 메뉴와 같은 모양, components/source-view.tsx) */
function DayPicker({
  days,
  current,
  en,
  onPick,
}: {
  days: [string, number][];
  current: string;
  en: boolean;
  onPick: (d: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const i = days.findIndex(([d]) => d === current);
  // 이전 날은 더 오래된 날, 다음 날은 더 최근 날 — 정렬과 상관없이 달력 방향
  const sorted = [...days].sort((a, b) => a[0].localeCompare(b[0]));
  const at = sorted.findIndex(([d]) => d === current);
  const older = at > 0 ? sorted[at - 1][0] : null;
  const newer = at >= 0 && at < sorted.length - 1 ? sorted[at + 1][0] : null;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        box.current
          ?.querySelector<HTMLButtonElement>("[aria-haspopup]")
          ?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    menu.current
      ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
      ?.focus();
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ) ?? []),
    ];
    const k = items.indexOf(document.activeElement as HTMLButtonElement);
    items[
      (k + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
    ]?.focus();
  };
  const nav = (to: string | null, label: string, dir: "left" | "right") => (
    <button
      type="button"
      disabled={!to}
      onClick={() => to && onPick(to)}
      aria-label={label}
      className="flex w-[44px] flex-none cursor-pointer items-center justify-center text-ink-soft focus-visible:outline-offset-[-2px] transition-colors duration-150 hover:bg-panel2 hover:text-ink disabled:cursor-default disabled:text-muted/40 disabled:hover:bg-transparent"
    >
      <ChevronRight size={18} className={dir === "left" ? "rotate-180" : ""} />
    </button>
  );
  const cur = days[i];
  return (
    <div
      ref={box}
      className="relative flex min-w-0 flex-1 md:w-[360px] md:flex-none"
    >
      <div className="flex h-[46px] min-w-0 flex-1 overflow-hidden rounded-md border border-line bg-panel">
        {nav(older, en ? "Previous day" : "이전 날", "left")}
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={id}
          aria-label={
            en
              ? `Pick a day: ${cur ? dayLabel(cur[0], en) : ""}`
              : `날짜 고르기: ${cur ? dayLabel(cur[0], en) : ""}`
          }
          onClick={() => setOpen(!open)}
          className={`flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2.5 border-x border-line px-3 font-sans text-sm font-bold text-ink transition-colors duration-150 hover:bg-panel2 ${open ? "bg-panel2" : ""}`}
        >
          <span className="text-ink-soft">
            <CalendarIcon />
          </span>
          {cur && (
            <span className="flex items-baseline gap-2.5 whitespace-nowrap">
              {dayLabel(cur[0], en)}
              <span className="font-mono text-xs font-medium tabular-nums text-muted">
                {cur[1]}
              </span>
            </span>
          )}
          <ChevronDown className="-mr-[3.33px] ml-2.5 text-ink-soft" />
        </button>
        {nav(newer, en ? "Next day" : "다음 날", "right")}
      </div>
      <span className="sr-only" aria-live="polite">
        {cur ? dayLabel(cur[0], en) : ""}
      </span>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={en ? "Pick a day" : "날짜 고르기"}
          onKeyDown={move}
          className="absolute left-0 top-full z-20 mt-2 flex max-h-[min(60vh,420px)] w-full min-w-[220px] max-w-[320px] flex-col overflow-y-auto rounded-md border border-line-strong bg-panel2 p-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
        >
          {days.map(([d, n]) => {
            const on = d === current;
            return (
              <button
                key={d}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  setOpen(false);
                  onPick(d);
                }}
                className={`flex min-h-[44px] flex-none cursor-pointer items-baseline gap-4 whitespace-nowrap rounded-sm px-3 py-3 text-left text-base transition-colors duration-150 hover:bg-line focus-visible:bg-line ${on ? "bg-line/60 font-bold text-accent" : "text-ink-soft hover:text-ink"}`}
              >
                <span className="flex-1">{dayLabel(d, en)}</span>
                <span className="font-mono text-xs font-normal tabular-nums text-muted">
                  {n}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function WorklogList({
  slug,
  items: published,
  privateView = false,
}: {
  slug: string;
  items: WorklogItem[];
  privateView?: boolean;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  const admin = Boolean(priv) || privateView;
  const live = useLiveHidden();
  const fresh = useLiveWorklog(slug, published);
  const all = useMemo(() => {
    const byKey = new Map<string, WorklogItem>();
    for (const w of [...published, ...fresh])
      if (!byKey.has(w.key)) byKey.set(w.key, w);
    return [...byKey.values()]
      .map((w) =>
        live.wlog.has(wlogId(slug, w.key)) ? { ...w, hidden: true } : w,
      )
      .filter((w) => admin || !w.hidden)
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [published, fresh, live, slug, admin]);
  // 정렬은 탭 줄 오른쪽 메뉴, 종류는 목록 위 칩 — 메뉴에는 거르기 갈래를 넘기지 않는다
  const { order } = useSourceView([]);
  const [type, setType] = useState<WorklogType | "all">("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const kinds = WORKLOG_TYPES.map((t) => ({
    key: t,
    ...WORKLOG_TYPE_LABEL[t],
    count: all.filter((w) => w.type === t).length,
  })).filter((k) => k.count > 0);
  const q = query.trim().toLowerCase();
  const matches = (w: WorklogItem) =>
    !q ||
    [w.text, w.why, w.textEn, w.whyEn].some((t) =>
      t?.toLowerCase().includes(q),
    );
  const pickType =
    type !== "all" && kinds.some((k) => k.key === type) ? type : "all";
  const shown = byOrder(
    all.filter(
      (w) => (pickType === "all" || w.type === pickType) && matches(w),
    ),
    (w) => w.at,
    order,
  );
  const [limit, setLimit] = useState(PAGE);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  // 한 번에 하나만 펼친다 — 여러 개가 펼쳐져 있으면 목록이 길어져 어느 기록을 보던 중인지 놓친다.
  // 위쪽 기록이 접히면 누른 줄이 위로 밀려 올라가므로, 누른 줄이 화면에서 있던 자리를 지킨다.
  const toggle = (key: string) => {
    const before = document.getElementById(`w-${key}`)?.getBoundingClientRect().top;
    setOpen((s) => (s.has(key) ? new Set() : new Set([key])));
    if (before === undefined) return;
    requestAnimationFrame(() => {
      const after = document.getElementById(`w-${key}`)?.getBoundingClientRect().top;
      if (after !== undefined && after !== before) window.scrollBy(0, after - before);
    });
  };
  // 공유 주소(app/s/w)로 들어오면 그 기록을 펼치고 그리로 내려가 잠깐 테두리를 둔다 — 값은 기록 열쇠
  useOpenParam(
    all,
    (w, v) => w.key === v && !w.hidden,
    (w) => {
      const i = shown.indexOf(w);
      if (i >= limit) setLimit(i + 1);
      setOpen(new Set([w.key]));
      setMark(w.key);
      requestAnimationFrame(() =>
        document
          .getElementById(`w-${w.key}`)
          ?.scrollIntoView({ block: "center" }),
      );
      setTimeout(() => setMark(null), 2400);
    },
  );

  // 날짜별 수 — 더 보기로 접힌 것까지 그날 기록 전부 (거르기·검색을 하면 그만큼만)
  const perDay = new Map<string, number>();
  for (const w of shown)
    perDay.set(dayKey(w.at), (perDay.get(dayKey(w.at)) ?? 0) + 1);
  const dayList = [...perDay.entries()];
  const [current, setCurrent] = useState<string>("");
  const cur = perDay.has(current) ? current : (dayList[0]?.[0] ?? "");
  const listRef = useRef<HTMLElement>(null);
  // 지금 읽는 날 — 화면 위쪽(머리글·탭 줄 아래)을 지난 마지막 날짜 머리
  const sync = useCallback(() => {
    const heads = [
      ...(listRef.current?.querySelectorAll<HTMLElement>("[data-day]") ?? []),
    ];
    let d = heads[0]?.dataset.day ?? "";
    for (const h of heads)
      if (h.getBoundingClientRect().top <= 180) d = h.dataset.day ?? d;
    setCurrent(d);
  }, []);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sync);
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, [sync]);
  const jump = (d: string) => {
    // 그날 마지막 기록까지 그리도록 더 보기를 늘린다
    let last = -1;
    shown.forEach((w, i) => {
      if (dayKey(w.at) === d) last = i;
    });
    if (last >= limit) setLimit(last + 1);
    setCurrent(d);
    track("sort", { tab: "worklog", value: `day:${d}` });
    requestAnimationFrame(() => {
      const el = document.getElementById(`wd-${d}`);
      if (!el) return;
      // 머리글과 붙은 고르기 줄 아래에 날짜 머리가 오게
      const y = el.getBoundingClientRect().top + window.scrollY - 136;
      window.scrollTo({
        top: y,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
  };

  if (all.length === 0) {
    return (
      <EmptyState
        fill
        title={en ? "No work log yet" : "아직 작업 기록이 없습니다"}
      />
    );
  }
  const page = shown.slice(0, limit);
  const days: [string, WorklogItem[]][] = [];
  for (const w of page) {
    const d = dayKey(w.at);
    const last = days.at(-1);
    if (last?.[0] === d) last[1].push(w);
    else days.push([d, [w]]);
  }
  const chip = (key: WorklogType | "all", label: string, count: number) => {
    const on = pickType === key;
    return (
      <button
        key={key}
        type="button"
        aria-pressed={on}
        onClick={() => {
          setType(key);
          track("sort", { tab: "worklog", value: `filter:${key}` });
        }}
        className={`hit relative inline-flex h-8 flex-none cursor-pointer items-baseline gap-1.5 whitespace-nowrap rounded-full border px-3 pt-[4.5px] font-sans text-xs font-bold transition-colors duration-150 ${
          on
            ? "border-accent bg-accent-soft text-ink"
            : "border-line text-ink-soft hover:border-line-strong hover:text-ink"
        }`}
      >
        {label}
        <span className="font-mono text-2xs font-medium tabular-nums text-muted">
          {count}
        </span>
      </button>
    );
  };
  const searchField = (
    <label className="flex h-[46px] min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-panel px-3.5 text-muted focus-within:border-line-strong">
      <SearchIcon />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(PAGE);
        }}
        placeholder={en ? "Search log" : "기록 찾기"}
        aria-label={en ? "Search work log" : "작업 기록 찾기"}
        className="min-w-0 flex-1 bg-transparent font-sans text-sm text-ink placeholder:text-muted focus:outline-none"
      />
    </label>
  );
  return (
    <section ref={listRef} className="flex flex-col">
      {/* 날짜를 골라 내려가도 고르기 줄이 보이게 머리글(폰 52px·넓은 화면 57px) 아래에 붙인다 */}
      <div className="sticky top-[52px] z-10 -mt-3 bg-bg pb-3 pt-3 md:top-[57px]">
        <div className="flex items-center gap-3">
          <DayPicker days={dayList} current={cur} en={en} onPick={jump} />
          {/* 넓은 화면은 검색 칸, 좁은 화면은 단추를 누르면 아래에 칸이 열린다 */}
          <div className="hidden min-w-0 flex-1 md:flex">
            {searchField}
          </div>
          <button
            type="button"
            aria-expanded={searchOpen}
            aria-label={en ? "Search work log" : "작업 기록 찾기"}
            onClick={() => setSearchOpen(!searchOpen)}
            className={`flex h-[46px] w-[46px] flex-none cursor-pointer items-center justify-center rounded-md border transition-colors duration-150 md:hidden ${
              searchOpen || q
                ? "border-line-strong bg-panel2 text-ink"
                : "border-line bg-panel text-ink-soft"
            }`}
          >
            <SearchIcon />
          </button>
        </div>
        {searchOpen && <div className="mt-3 flex md:hidden">{searchField}</div>}
      </div>
      {kinds.length >= 2 && (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
          {chip("all", en ? "All" : "전체", all.filter(matches).length)}
          {kinds.map((k) =>
            chip(
              k.key,
              en ? k.en : k.ko,
              all.filter((w) => w.type === k.key && matches(w)).length,
            ),
          )}
        </div>
      )}
      {shown.length === 0 && (
        <p
          className="m-0 mt-10 text-center font-sans text-sm text-muted"
          aria-live="polite"
        >
          {en ? "No matching records" : "찾는 기록이 없습니다"}
        </p>
      )}
      <div className="mt-7 flex flex-col gap-8">
        {days.map(([d, rows]) => (
          <div key={d} className="flex flex-col gap-3">
            <h3
              id={`wd-${d}`}
              data-day={d}
              className="m-0 scroll-mt-24 font-sans text-sm font-bold text-ink"
            >
              {dayLabel(d, en)}
              <span className="ml-1.5 font-mono text-xs font-medium tabular-nums text-muted">
                {perDay.get(d)}
              </span>
            </h3>
            <ul className="m-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-md border border-line bg-panel p-0">
              {rows.map((w) => {
                const text = (en && w.textEn) || w.text;
                const why = (en && w.whyEn) || w.why;
                const imgs = w.images ?? [];
                const label = text.slice(0, 40);
                const isOpen = open.has(w.key);
                const badge = w.type && (
                  <span
                    className={`inline-flex h-6 flex-none items-center rounded-sm px-2 font-sans text-2xs font-bold pb-[1.5px] ${TYPE_TONE[w.type]}`}
                  >
                    {WORKLOG_TYPE_LABEL[w.type][en ? "en" : "ko"]}
                  </span>
                );
                const time = (
                  <span className="flex-none font-mono text-2xs tabular-nums text-muted">
                    {timeOf(w.at)}
                  </span>
                );
                if (!isOpen) {
                  return (
                    <li key={w.key} id={`w-${w.key}`}>
                      <button
                        type="button"
                        aria-expanded={false}
                        onClick={() => toggle(w.key)}
                        className={`grid w-full cursor-pointer grid-cols-[auto_auto_1fr] items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left transition-colors duration-150 hover:bg-panel2 md:min-h-[52px] md:grid-cols-[auto_60px_minmax(0,1fr)_auto] md:px-5 md:py-2 ${mark === w.key ? "bg-panel2" : ""}`}
                      >
                        {time}
                        <span className="flex">{badge}</span>
                        <span className="col-span-3 row-start-2 line-clamp-2 font-sans text-sm leading-relaxed text-ink md:col-span-1 md:col-start-3 md:row-start-1 md:line-clamp-1">
                          {text}
                        </span>
                        <span className="col-start-3 row-start-1 flex items-center justify-self-end gap-1 font-mono text-2xs tabular-nums text-muted md:col-start-4">
                          {imgs.length > 0 && (
                            <>
                              <PhotoIcon />
                              <span
                                aria-label={
                                  en
                                    ? `${imgs.length} captures`
                                    : `캡처 ${imgs.length}장`
                                }
                              >
                                {imgs.length}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                }
                return (
                  <li
                    key={w.key}
                    id={`w-${w.key}`}
                    className={`flex flex-col gap-3 px-4 pb-5 pt-4 transition-colors duration-300 md:px-5 ${mark === w.key ? "bg-line/60" : "bg-panel2"}`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-expanded
                        aria-label={
                          en ? `Collapse: ${label}` : `접기: ${label}`
                        }
                        onClick={() => toggle(w.key)}
                        className="hit relative -my-2 flex flex-1 cursor-pointer items-center gap-3 self-stretch py-2 text-left"
                      >
                        {time}
                        {badge}
                      </button>
                      {/* 공유·숨김은 리서치 줄과 같은 크기·간격으로 — 숨김 상태는 눈 아이콘이 보여 준다 */}
                      <span className="-mr-[7px] ml-auto flex flex-none items-center gap-0.5 hit-pair">
                        {!w.hidden && (
                          <ShareButton path={`/s/w/${slug}/${w.key}`} />
                        )}
                        <VisibilityToggle
                          kind="wlog"
                          id={wlogId(slug, w.key)}
                          hidden={Boolean(w.hidden)}
                          name={{ ko: label }}
                        />
                      </span>
                    </div>
                    {/* 받은 기록은 줄바꿈 없이 와서 화면에서만 문장 두세 개씩 문단으로 나눈다 (lib/paragraphs.ts) */}
                    <WorklogBody text={text} en={Boolean(en && w.textEn)} />
                    {why && (
                      <div className="flex flex-col gap-2.5 border-l-2 border-line-strong pl-3 font-sans text-sm leading-relaxed text-ink-soft">
                        {paragraphs(why, Boolean(en && w.whyEn)).map((t, i) => (
                          <p key={i} className="m-0">
                            <Prose text={t} />
                          </p>
                        ))}
                      </div>
                    )}
                    {imgs.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {imgs.map((src, i) => (
                          <button
                            key={src}
                            type="button"
                            onClick={() =>
                              setMedia({
                                kind: "image",
                                src,
                                label: en
                                  ? `View capture ${i + 1}: ${label}`
                                  : `캡처 ${i + 1} 크게 보기: ${label}`,
                                fit: "screen",
                                ...(imgs.length > 1
                                  ? {
                                      slides: imgs.map((image) => ({ image })),
                                      start: i,
                                    }
                                  : {}),
                              })
                            }
                            aria-label={
                              en
                                ? `View capture ${i + 1}`
                                : `캡처 ${i + 1} 크게 보기`
                            }
                            className="block max-w-full flex-none cursor-zoom-in overflow-hidden rounded-sm border border-line bg-panel2 p-0 transition-colors duration-150 hover:border-line-strong"
                          >
                            {/* 캡처는 원래 비율 그대로 — 정사각형으로 자르면 화면 대부분이 잘리고 옆이 비었다 */}
                            <Image
                              src={src}
                              alt=""
                              width={0}
                              height={0}
                              sizes="(min-width: 768px) 480px, 90vw"
                              className="block h-auto max-h-40 w-auto max-w-full md:max-h-52"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                    {w.logDate && (
                      <Link
                        href={`${privateView ? "/private" : ""}${postPath({ repo: slug, date: w.logDate })}`}
                        {...ev("worklog-log", w.logDate, false)}
                        className="hit relative inline-flex items-center gap-1 self-start font-sans text-xs text-muted transition-colors duration-150 hover:text-ink-soft"
                      >
                        {en
                          ? "Channel log that used this"
                          : "이 기록을 쓴 채널로그"}
                        <Arrow />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="hit relative mt-8 min-h-11 cursor-pointer self-center rounded-md border border-line px-4 font-sans text-sm text-ink-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
        >
          {en
            ? `Show ${shown.length - limit} more`
            : `${shown.length - limit}개 더 보기`}
        </button>
      )}
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </section>
  );
}
