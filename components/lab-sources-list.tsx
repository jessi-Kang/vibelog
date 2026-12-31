"use client";
/**
 * 주제 페이지 "메모"·"리서치" 탭의 목록 — 소스 하나를 한 줄로 접어 둔다 (12/13 시안 C안). 카드로 다 펼치던 시안은
 * 소스가 쌓일수록 감당할 수 없는 길이가 됐다. 처음엔 20줄, 나머지는 "N개 더 보기"로 편다.
 * 메모 줄을 누르면 그 자리에서 상세 창이 열리고, 리서치 줄은 리서치 페이지로 간다.
 *
 * 방문자에게는 공개된 랩로그가 쓴 소스만, 관리자에게는 아직 공개되지 않은 소스와 하나씩 숨긴 메모도 숨김 칩과
 * 함께 섞는다. 공개 예약이 걸린 것(검수 중인 글이 쓴 소스)은 칩 옆에 공개 시각이 붙는다 (app/api/private).
 */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import { stripHighlights } from "@/lib/term-marker";
import { HighlightText } from "@/components/highlight-text";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useShownNotes, type LabNote } from "./lab-note-card";
import { MarkBoxes } from "./mark-boxes";
import { ResearchMark } from "./lab-research-card";
import { PublishAt, usePrivate } from "./private-data";
import { HiddenMark, VisibilityToggle } from "./visibility-toggle";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { useLang } from "./lang";
import { byOrder, useSourceView } from "./source-view";
import { Arrow, SMALL_BTN } from "./ui";
import { ShareButton, useOpenParam } from "./share";
import { useFocusTrap } from "@/lib/use-focus-trap";
import type { LabResearchCard } from "@/lib/lab-sources";

const PAGE = 20;
const day = (at: string) => new Date(new Date(at).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

type Note = LabNote & { logHref?: string };

/** 같은 소스가 두 길로 올 수 있다(숨긴 주제 페이지는 글이 쓴 메모와 관리자 자료가 겹친다) — 먼저 온 것을 쓴다 */
function dedupe<T extends { id?: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => !x.id || (!seen.has(x.id) && Boolean(seen.add(x.id))));
}

function MoreButton({ left, onClick }: { left: number; onClick: () => void }) {
  const { lang } = useLang();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${SMALL_BTN} mt-4 self-center border border-line text-ink-soft hover:border-line-strong hover:text-ink`}
    >
      {lang === "en" ? `Show ${left} more` : `${left}개 더 보기`}
    </button>
  );
}

const fullTime = (at: string) => {
  const k = new Date(new Date(at).getTime() + 9 * 3600_000);
  if (Number.isNaN(k.getTime())) return at.slice(0, 10);
  return `${k.toISOString().slice(0, 10)} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
};

/**
 * 메모 상세 (12/13 시안 B안) — 한 패널 안에 머리줄(도구·시각·숨김 표시·눈 아이콘·닫기), 메모 글, 캡처(원래 비율·테두리·출처),
 * 그 메모로 쓴 글 링크를 위에서 아래로 둔다. 폰은 화면 전체를 덮고, 넓은 화면은 가운데 창이다.
 * 처음엔 메모 카드를 화면 아래에 띄우고 닫기 버튼을 카드 밖에 따로 두어, 무엇이 열렸는지 알기 어려웠다.
 */
function NoteDialog({ note: n, topic, onClose }: { note: Note; topic: string; onClose: () => void }) {
  const { lang } = useLang();
  const en = lang === "en";
  const ref = useRef<HTMLDivElement>(null);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const mediaOpen = useRef(false);
  mediaOpen.current = media != null;
  useFocusTrap(ref, false);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !mediaOpen.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = prev;
      back?.focus();
    };
  }, [onClose]);
  const text = en ? (n.textEn ?? n.text) : n.text;
  const ratio = n.width && n.height ? `${n.width} / ${n.height}` : "16 / 10";
  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-bg-deep/85 md:items-center md:p-8" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={n.tool ? `${n.tool} ${en ? "note" : "메모"}` : en ? "Note" : "메모"}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden bg-panel outline-none md:h-auto md:max-h-[88vh] md:max-w-3xl md:rounded-lg md:border md:border-line"
      >
        <div className="flex min-h-14 flex-none items-center gap-2 border-b border-line py-2 pl-4 pr-2 md:pl-5">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-baseline gap-2.5">
              {n.tool && <span className="whitespace-nowrap font-sans text-sm font-bold text-ink">{n.tool}</span>}
              <span className="whitespace-nowrap font-mono text-2xs tabular-nums text-muted">{fullTime(n.at)}</span>
            </span>
            {n.hidden && n.until && <PublishAt at={n.until} />}
          </span>
          {/* 눈 칸(30px)의 44px 누르는 칸이 닫기 버튼 위로 7px 넘어가지 않게 hit-pair로 왼쪽으로만 넓힌다 */}
          <span className="flex flex-none items-center hit-pair [--pair-gap:0px]">
            {n.id && <VisibilityToggle kind="lnote" id={`${topic}/${n.id}`} hidden={Boolean(n.hidden)} name={{ ko: stripHighlights(n.text), en: n.textEn && stripHighlights(n.textEn) }} />}
            <button
              type="button"
              onClick={onClose}
              aria-label={en ? "Close" : "닫기"}
              className="flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-md text-muted transition-colors duration-150 hover:text-ink"
            >
              <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:p-6">
          <p className="m-0 font-sans text-base leading-relaxed text-ink"><HighlightText text={text} /></p>
          {n.image && (
            <figure className="m-0 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setMedia({ kind: "image", src: n.image!, label: text, fit: "screen", marks: n.marks, width: n.width, height: n.height })}
                aria-label={n.imageCredit ? (en ? "View image" : "그림 크게 보기") : en ? "View screenshot" : "캡처 크게 보기"}
                className="relative block w-full cursor-zoom-in overflow-hidden rounded-sm bg-panel2 p-0 ring-1 ring-line-strong"
                style={{ aspectRatio: ratio }}
              >
                <Image src={n.image} alt="" fill sizes="(min-width: 768px) 720px, 100vw" className="object-contain" />
                {n.marks && <MarkBoxes marks={n.marks} />}
              </button>
              {n.imageCredit && (
                <figcaption className="font-sans text-2xs text-muted">
                  {en ? "Source " : "출처 "}
                  {n.imageCredit.url ? (
                    <a href={n.imageCredit.url} target="_blank" rel="noopener noreferrer nofollow" className="hit relative underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-ink-soft">
                      {n.imageCredit.name}
                    </a>
                  ) : (
                    n.imageCredit.name
                  )}
                </figcaption>
              )}
            </figure>
          )}
        </div>
        {n.logHref && (
          <div className="flex min-h-14 flex-none items-center border-t border-line px-4 md:px-5">
            <Link href={n.logHref} {...ev("note-log", n.logHref, false)} className="hit relative font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85">
              {en ? "Read the log" : "이 메모로 쓴 글"}
              <Arrow />
            </Link>
          </div>
        )}
      </div>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
  );
}

/**
 * 메모 탭 (12/13 시안 1안) — 도구별로 묶어 도구 이름은 묶음 머리에 한 번만 쓴다. 줄마다 도구 이름과 숨김 칩이 되풀이되던 목록은
 * 무엇이 다른지 읽히지 않았다. 숨긴 메모는 목록 위 한 줄에 개수(와 공개 예약이 하나면 그 시각)를 쓰고, 줄에는 작은 눈 아이콘만 둔다.
 * 캡처가 있는 메모는 줄 끝에 작은 그림을 둔다.
 */
export function LabNotesList({ topic, notes: publicNotes }: { topic: string; notes: Note[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  const notes = useShownNotes(
    topic,
    dedupe<Note>([
      ...publicNotes,
      ...(priv?.hiddenLabNotes ?? []).filter((n) => n.repo === topic).map(({ repo: _r, ...n }) => ({ ...n, hidden: true })),
      ...(priv?.labPending?.[topic]?.notes ?? []).map((n): Note => ({ ...n, pending: true })),
    ]),
  );
  const tools = [...new Set(notes.map((n) => n.tool).filter((t): t is string => Boolean(t)))];
  const { order, filter } = useSourceView(
    tools.map((t) => ({ key: t, ko: t, en: t, count: notes.filter((n) => n.tool === t).length })),
    { ko: "도구", en: "Tool" },
  );
  const shown = byOrder(filter === "all" ? notes : notes.filter((n) => n.tool === filter), (n) => n.at, order);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Note | null>(null);
  // 메모 공유 주소(app/s/n)로 들어오면 그 메모를 바로 연다 — 값은 메모 id
  useOpenParam(notes, (n, v) => n.id === v && !n.pending && !n.hidden, setOpen);
  if (shown.length === 0) return null;
  const page = shown.slice(0, limit);
  // 도구가 하나뿐이면 카드마다 같은 이름이 되풀이되므로 둘 이상일 때만 단다
  const showTool = tools.length > 1;
  return (
    <div className="flex flex-col gap-6">
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
        {page.map((n) => (
          <li key={n.id ?? n.at} {...ev("note-row", n.id ?? n.at)}>
            <button
              type="button"
              onClick={() => setOpen(n)}
              className="group flex h-full w-full cursor-pointer flex-col gap-3 rounded-md border border-line bg-panel p-4 text-left transition-colors duration-150 hover:border-line-strong"
            >
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
                {showTool && n.tool && <span className="font-sans text-xs font-bold text-ink-soft">{n.tool}</span>}
                {/* 눈은 날짜와 한 덩어리 — 따로 두면 좁은 카드에서 눈만 다음 줄로 떨어진다 */}
                <span className="whitespace-nowrap text-2xs">
                  <span className="font-mono tabular-nums">{day(n.at)}</span>
                  {n.hidden && <HiddenMark label={en ? "hidden note" : "숨긴 메모"} className="ml-2" />}
                </span>
                {n.hidden && n.until && <PublishAt at={n.until} />}
              </span>
              <span className="line-clamp-4 font-sans text-sm leading-relaxed text-ink-soft transition-colors duration-150 group-hover:text-ink">
                <HighlightText text={en ? (n.textEn ?? n.text) : n.text} />
              </span>
              {n.image && (
                <span className="relative mt-auto block aspect-[16/9] w-full overflow-hidden rounded-sm bg-panel2 ring-1 ring-line-strong">
                  <Image src={n.image} alt="" fill sizes="(min-width: 1280px) 300px, (min-width: 768px) 45vw, 100vw" className="object-cover object-top" />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {shown.length > limit && <MoreButton left={shown.length - limit} onClick={() => setLimit((l) => l + PAGE)} />}
      {open && <NoteDialog note={open} topic={topic} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** 리서치 탭 — 줄을 누르면 리서치 페이지로 간다 */
export function LabResearchList({ topic, research: publicResearch }: { topic: string; research: LabResearchCard[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  const research = dedupe([...publicResearch, ...(priv?.labPending?.[topic]?.research ?? [])]);
  const { order } = useSourceView();
  const shown = byOrder(research, (r) => r.at, order);
  const [limit, setLimit] = useState(PAGE);
  if (shown.length === 0) return null;
  return (
    <div className="flex flex-col">
      <ul className="m-0 list-none border-t border-line p-0">
        {shown.slice(0, limit).map((r) => (
          <li key={r.id} {...ev("research-row", r.id)} className="flex items-start gap-2 border-b border-line">
            <Link href={r.href} className="group flex min-h-14 min-w-0 flex-1 items-start gap-3 py-3">
              <span className="flex-none pt-[3px] text-accent">
                <ResearchMark />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 font-sans text-sm font-bold leading-snug text-ink transition-colors duration-150 group-hover:text-accent">{en ? (r.titleEn ?? r.title) : r.title}</span>
                <span className="line-clamp-2 font-sans text-xs leading-relaxed text-muted">{en ? (r.summaryEn ?? r.summary) : r.summary}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-2xs text-muted">
                  <span className="font-mono tabular-nums">{day(r.at)}</span>
                  <span aria-hidden>·</span>
                  <span>{en ? `${r.sources} source${r.sources === 1 ? "" : "s"} · ${r.minutes} min` : `출처 ${r.sources}곳 · ${r.minutes}분`}</span>
                  {r.hidden && r.until && <PublishAt at={r.until} />}
                </span>
              </span>
            </Link>
            {/* 공유·숨김은 줄 링크 밖에 둔다 — 링크 안의 버튼은 누르면 페이지로 넘어간다. 숨김 상태는 눈 아이콘이 보여 준다 */}
            <span className="-mr-[7px] flex flex-none items-center gap-0.5 hit-pair pt-3">
              {!r.hidden && <ShareButton path={r.href} />}
              <VisibilityToggle kind="research" id={`${topic}/${r.id}`} hidden={Boolean(r.hidden)} name={{ ko: r.title, en: r.titleEn }} />
            </span>
          </li>
        ))}
      </ul>
      {shown.length > limit && <MoreButton left={shown.length - limit} onClick={() => setLimit((l) => l + PAGE)} />}
    </div>
  );
}
