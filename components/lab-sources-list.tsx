"use client";
/**
 * 주제 페이지 "메모"·"리서치" 탭의 목록 — 소스 하나를 한 줄로 접어 둔다 (12/13 시안 C안). 카드로 다 펼치던 시안은
 * 소스가 쌓일수록 감당할 수 없는 길이가 됐다. 처음엔 20줄, 나머지는 "N개 더 보기"로 편다.
 * 메모 줄을 누르면 그 자리에서 상세 팝업이 열리고, 리서치 줄은 리서치 페이지로 간다.
 *
 * 방문자에게는 공개된 랩로그가 쓴 소스만, 관리자에게는 아직 공개되지 않은 소스와 하나씩 숨긴 메모도 숨김 칩과
 * 함께 섞는다. 공개 예약이 걸린 것(검수 중인 글이 쓴 소스)은 칩 옆에 공개 시각이 붙는다 (app/api/private).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LabNoteCard, useShownNotes, type LabNote } from "./lab-note-card";
import { ResearchMark } from "./lab-research-card";
import { HiddenChip, usePrivate } from "./private-data";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { useLang } from "./lang";
import { byOrder, useSourceView } from "./source-view";
import { Arrow } from "./ui";
import { useOpenParam } from "./share";
import type { LabResearchCard } from "@/lib/lab-sources";

const PAGE = 20;
const day = (at: string) => at.slice(5, 10).replace("-", ".");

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
      className="hit relative mt-4 min-h-11 cursor-pointer self-center rounded-md border border-line px-4 font-sans text-sm text-ink-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
    >
      {lang === "en" ? `Show ${left} more` : `${left}개 더 보기`}
    </button>
  );
}

/** 메모 상세 팝업 — 메모 카드를 그대로 띄운다. 그림을 누르면 그 위에 크게 보기가 열린다 */
function NoteDialog({ note, topic, onClose }: { note: Note; topic: string; onClose: () => void }) {
  const { lang } = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const mediaOpen = useRef(false);
  mediaOpen.current = media != null;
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
  const en = lang === "en";
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-bg-deep/80 md:items-center md:p-8" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={en ? "Note" : "메모"}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full flex-col items-end gap-2 overflow-y-auto p-3 outline-none md:max-w-2xl md:p-0"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={en ? "Close" : "닫기"}
          className="flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-md border border-line bg-panel text-muted transition-colors duration-150 hover:text-ink"
        >
          <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <div className="w-full">
          <LabNoteCard note={note} topic={topic} en={en} href={note.logHref} onOpen={(src, label) => setMedia({ kind: "image", src, label, fit: "screen" })} />
        </div>
      </div>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
  );
}

/** 메모 탭 */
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
  return (
    <div className="flex flex-col">
      <ul className="m-0 list-none border-t border-line p-0">
        {shown.slice(0, limit).map((n) => (
          <li key={n.id ?? n.at} className="border-b border-line">
            <button type="button" onClick={() => setOpen(n)} className="group flex min-h-12 w-full cursor-pointer items-center gap-3 py-2 text-left">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-3">
                {(n.tool || n.hidden) && (
                  <span className="flex flex-none items-center gap-2">
                    {n.tool && <span className="font-sans text-xs font-bold text-ink">{n.tool}</span>}
                    {n.hidden && <HiddenChip by="lnote" until={n.until} />}
                  </span>
                )}
                <span className="min-w-0 truncate font-sans text-sm text-ink-soft transition-colors duration-150 group-hover:text-ink">{en ? (n.textEn ?? n.text) : n.text}</span>
              </span>
              {n.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={n.image} alt="" loading="lazy" className="hidden h-8 w-12 flex-none rounded-xs bg-panel2 object-cover object-top md:block" />
              )}
              <span className="flex-none font-mono text-2xs tabular-nums text-muted">{day(n.at)}</span>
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
          <li key={r.id} className="border-b border-line">
            <Link href={r.href} className="group flex min-h-14 items-center gap-3 py-2.5">
              <span className="flex-none text-accent">
                <ResearchMark />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 truncate font-sans text-sm font-bold text-ink transition-colors duration-150 group-hover:text-accent">{en ? (r.titleEn ?? r.title) : r.title}</span>
                  {r.hidden && <HiddenChip by="research" until={r.until} />}
                </span>
                <span className="min-w-0 truncate font-sans text-xs text-muted">{en ? (r.summaryEn ?? r.summary) : r.summary}</span>
              </span>
              <span className="hidden flex-none font-sans text-2xs text-muted md:inline">
                {en ? `${r.sources} source${r.sources === 1 ? "" : "s"} · ${r.minutes} min` : `출처 ${r.sources}곳 · ${r.minutes}분`}
              </span>
              <span className="flex-none font-mono text-2xs tabular-nums text-muted">{day(r.at)}</span>
              <span className="flex-none text-muted">
                <Arrow bare />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length > limit && <MoreButton left={shown.length - limit} onClick={() => setLimit((l) => l + PAGE)} />}
    </div>
  );
}
