"use client";
/**
 * 사이트 전체 검색 (12/16) — 머리글의 돋보기 버튼이 검색 칸을 연다. 색인(/search-index.json, lib/search-index.ts)은
 * 칸을 처음 열 때 한 번 받고, 찾기는 브라우저에서 한다(lib/search.ts). 검색 서비스를 부르지 않는다.
 */
import { track } from "@/lib/track";
import Link from "@/components/intent-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLang } from "./lang";
import { useLiveHidden } from "./live-hidden";
import { GROUPS, KIND_LABEL, marks, search, terms, type Hit, type SearchDoc } from "@/lib/search";
import { cpostDoc, wlogDoc, type LiveChannel } from "@/lib/search-docs";
import type { ChannelPostRef } from "@/lib/content";
import type { WorklogItem } from "@/lib/worklog";
import { fetchNotes } from "./notify-bell";
import { EyeOff } from "./visibility-toggle";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { fmtShort } from "@/lib/format";
import { Arrow, XMark } from "./ui";

export function SearchIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="flex-none" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7" />
      <path d="M21 21l-6-6" />
    </svg>
  );
}

const json = <T,>(u: string, init?: RequestInit): Promise<T | null> =>
  fetch(u, init)
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

/** 색인 파일 + 글이 되기 전 게시물·작업 기록(채널 페이지와 같은 주소) + 관리자면 숨긴 것. 칸을 처음 열 때 한 번만 받는다 */
let indexP: Promise<SearchDoc[]> | null = null;
function loadIndex(): Promise<SearchDoc[]> {
  indexP ??= (async () => {
    const j = await json<{ docs?: SearchDoc[]; live?: LiveChannel[] }>("/search-index.json");
    if (!j || !Array.isArray(j.docs)) {
      indexP = null;
      return [];
    }
    const live = Array.isArray(j.live) ? j.live : [];
    const extra = await Promise.all([
      ...live.map((c) =>
        json<{ posts?: ChannelPostRef[] }>(`/api/channel-posts/${c.s}`).then((r) =>
          (r?.posts ?? []).map((p) => cpostDoc(c.s, p, { ko: c.n, en: c.ne })).filter((d): d is SearchDoc => Boolean(d)),
        ),
      ),
      ...live
        .filter((c) => c.w)
        .map((c) => json<{ items?: WorklogItem[] }>(`/api/channel-worklog/${c.s}`).then((r) => (r?.items ?? []).map((w) => wlogDoc(c.s, w, { ko: c.n, en: c.ne })))),
      fetchNotes().then((n) => (n?.admin ? json<{ docs?: SearchDoc[] }>("/api/private/search", { cache: "no-store" }).then((r) => r?.docs ?? []) : [])),
    ]);
    const seen = new Set<string>();
    return [...j.docs, ...extra.flat()].filter((d) => {
      const key = `${d.k}:${d.id ?? d.u}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  })();
  return indexP;
}

export function useSearch(q: string) {
  const { lang } = useLang();
  const en = lang === "en";
  const [docs, setDocs] = useState<SearchDoc[] | null>(null);
  const live = useLiveHidden();
  useEffect(() => {
    let dead = false;
    void loadIndex().then((d) => !dead && setDocs(d));
    return () => {
      dead = true;
    };
  }, []);
  const hits = useMemo(() => {
    if (!docs) return [];
    // 관리자 색인이 왔으면 관리자다 — 바로 반영 목록에 든 것은 빼지 않고 눈 아이콘을 단다
    const admin = docs.some((d) => d.h);
    const shown: SearchDoc[] = [];
    for (const d of docs) {
      const set = !d.id ? null : d.k === "short" ? live.short : d.k === "cpost" ? live.cpost : d.k === "note" ? live.lnote : d.k === "wlog" ? live.wlog : null;
      if (!set?.has(d.id!)) shown.push(d);
      else if (admin) shown.push({ ...d, h: 1 });
    }
    return search(shown, q, en);
  }, [docs, q, en, live]);
  return { ready: docs !== null, hits, en };
}

function Marked({ text, ts }: { text: string; ts: string[] }) {
  return (
    <>
      {marks(text, ts).map(([s, on], i) =>
        on ? (
          <strong key={i} className="font-semibold text-accent">
            {s}
          </strong>
        ) : (
          <span key={i}>{s}</span>
        ),
      )}
    </>
  );
}

export function ResultRow({ hit, ts, en, onGo, rank, qlen }: { hit: Hit; ts: string[]; en: boolean; onGo?: () => void; rank?: number; qlen?: number }) {
  const d = hit.doc;
  const title = (en ? d.te : undefined) ?? d.t;
  const sub = hit.snippet ?? (en ? (d.se ?? d.s) : (d.s ?? d.se));
  const src = en ? (d.srcE ?? d.src) : d.src;
  const meta = [KIND_LABEL[d.k][en ? "en" : "ko"], src, d.d ? fmtShort(d.d) : undefined].filter(Boolean).join(" · ");
  return (
    <li>
      <Link
        href={`${d.u}${en ? `${d.u.includes("?") ? "&" : "?"}lang=en` : ""}`}
        onClick={() => {
          // 검색어 원문은 보내지 않는다 — 몇 글자였는지와 몇 번째 결과를 눌렀는지만
          track("search_pick", { kind: d.k, rank: (rank ?? 0) + 1, qlen: qlen ?? 0 });
          onGo?.();
        }}
        className="group flex gap-3.5 rounded-md px-3 py-3 transition-colors duration-150 hover:bg-panel2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent max-[359px]:px-2"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-1.5 font-sans text-xs text-muted">
            {d.h && (
              <span role="img" aria-label={en ? "Hidden from visitors" : "방문자에게 숨긴 것"} title={en ? "Hidden from visitors" : "방문자에게 숨긴 것"} className="inline-flex flex-none">
                <EyeOff size={14} />
              </span>
            )}
            <span className="truncate">{meta}</span>
          </span>
          <span className="line-clamp-2 text-md font-medium text-ink [word-break:keep-all]">
            <Marked text={title} ts={ts} />
          </span>
          {sub && (
            <span className="line-clamp-2 text-sm text-ink-soft [word-break:keep-all]">
              <Marked text={sub} ts={ts} />
            </span>
          )}
        </span>
        {d.img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.img} alt="" loading="lazy" className={`mt-0.5 flex-none rounded-sm border border-line-strong bg-panel2 object-cover ${d.k === "short" ? "h-[72px] w-[40px]" : "size-14"}`} />
        )}
      </Link>
    </li>
  );
}

export function SearchField({
  q,
  setQ,
  en,
  count,
  autoFocus,
}: {
  q: string;
  setQ: (q: string) => void;
  en: boolean;
  count?: number;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <label className="flex h-[48px] items-center gap-2.5 rounded-md border border-line-strong bg-bg px-3.5 text-muted focus-within:border-accent">
      <SearchIcon size={20} />
      <input
        ref={ref}
        type="search"
        enterKeyHint="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={en ? "Search posts, shorts, notes" : "글·쇼츠·게시물·메모 찾기"}
        aria-label={en ? "Search the site" : "사이트 전체 찾기"}
        className="h-full min-w-0 flex-1 bg-transparent font-sans text-md field-input text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {count != null && (
        <span aria-live="polite" className="flex-none font-sans text-xs tabular-nums">
          {en ? `${count} found` : `${count}개`}
        </span>
      )}
      {q && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            ref.current?.focus();
          }}
          aria-label={en ? "Clear search" : "찾기 지우기"}
          className="hit -mr-1 flex size-7 flex-none cursor-pointer items-center justify-center rounded-sm hover:text-ink"
        >
          <XMark size={16} />
        </button>
      )}
    </label>
  );
}

/** 갈래별로 묶어 위에서 4개씩, 나머지는 "N개 더 보기" (12/16 시안 A안) */
export function GroupedResults({ q, onGo }: { q: string; onGo?: () => void }) {
  const { hits, en, ready } = useSearch(q);
  const ts = terms(q);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!ts.length || !ready) return null;
  if (!hits.length) return <p className="px-3 py-8 text-center text-sm text-muted">{en ? `No results for "${q.trim()}"` : `"${q.trim()}" 검색 결과가 없습니다`}</p>;
  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map((g) => {
        const list = hits.filter((h) => g.kinds.includes(h.doc.k));
        if (!list.length) return null;
        const shown = open[g.key] ? list : list.slice(0, 4);
        return (
          <section key={g.key} aria-label={en ? g.en : g.ko} className="flex flex-col gap-1">
            <h3 className="flex items-baseline gap-2 px-3 font-sans text-xs font-bold text-ink-soft">
              {en ? g.en : g.ko}
              <span className="font-medium tabular-nums text-muted">{list.length}</span>
            </h3>
            <ul className="flex flex-col">
              {shown.map((h, i) => (
                <ResultRow key={`${h.doc.k}:${h.doc.id ?? h.doc.u}`} hit={h} ts={ts} en={en} onGo={onGo} rank={i} qlen={q.trim().length} />
              ))}
            </ul>
            {list.length > shown.length && (
              <button
                type="button"
                onClick={() => setOpen((o) => ({ ...o, [g.key]: true }))}
                className="hit mx-3 mt-1 h-8 w-fit cursor-pointer rounded-sm border border-line bg-panel2 px-3 ink-center text-sm font-bold text-ink-soft hover:text-ink"
              >
                {en ? `${list.length - shown.length} more` : `${list.length - shown.length}개 더 보기`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const { hits } = useSearch(q);
  const typed = terms(q).length > 0;
  useFocusTrap(box);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    // 찾기 전에는 칸만 화면 가운데에 두고, 결과가 나오면 위로 올려 아래로 펼친다 — 빈 결과 칸을 미리 두던 때는 칸 아래가 이유 없이 비어 있었다
    // 폰은 찾기 전엔 위쪽 칸만 두어 아래 어두운 자리를 누르면 닫히고, 결과가 나오면 화면을 다 덮는다(그때는 입력칸 왼쪽 뒤로 가기 화살표로 닫는다)
    <div className={`fixed inset-0 z-50 flex items-start justify-center bg-bg-deep/80 ${typed ? "md:pt-[10vh]" : "md:items-center"}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={en ? "Search" : "찾기"}
        className={`flex w-full flex-col bg-bg md:h-auto md:max-h-[78vh] ${typed ? "h-full" : "border-b border-line-strong"} md:max-w-[760px] md:rounded-lg md:border md:border-line-strong md:bg-panel`}
      >
        <div className={`flex items-center gap-1 p-3 md:p-4 ${typed ? "border-b border-line" : ""}`}>
          {/* 폰에서 결과가 화면을 다 덮으면 누를 바깥이 없다 — 그때만 뒤로 가기 화살표로 닫는다 */}
          {typed && (
            <button type="button" onClick={onClose} aria-label={en ? "Back" : "뒤로"} className="hit flex size-9 flex-none cursor-pointer items-center justify-center rounded-md text-lg text-muted hover:bg-panel2 hover:text-ink md:hidden">
              <Arrow dir="left" bare />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <SearchField q={q} setQ={setQ} en={en} count={terms(q).length ? hits.length : undefined} autoFocus />
          </div>
        </div>
        {typed && (
          <div className="min-h-0 flex-1 overflow-y-auto px-1 py-3 md:px-2">
            <GroupedResults q={q} onGo={onClose} />
          </div>
        )}
      </div>
    </div>
  );
}

export function SearchButton({ keys = false }: { keys?: boolean }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) track("search_open");
  }, [open]);
  useEffect(() => {
    // 머리글에 버튼이 둘(폰 줄·넓은 화면 줄) 들어가므로 단축키는 한쪽만 받는다
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys]);
  const cls = "hit relative grid size-[30px] cursor-pointer place-items-center rounded-md border border-line bg-panel text-ink-soft transition-colors duration-150 hover:text-ink";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={en ? "Search" : "찾기"} aria-haspopup="dialog" className={cls}>
        <SearchIcon size={16} />
      </button>
      {open && createPortal(<SearchDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
