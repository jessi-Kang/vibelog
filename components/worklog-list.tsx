"use client";
/**
 * 채널 페이지 "작업 기록" 탭 (12/16) — 그 채널의 콘텐츠를 만들며 한 일(무슨 일이 있었나 · 그래서 무엇을 정했나 · 전후 캡처)을
 * 날짜별로 한 줄씩 둔다 (lib/worklog.ts). 시안 /channel-log/worklog-mock A안.
 *
 * 공개된 채널로그가 재료로 쓴 기록은 페이지에 미리 그려 두고, 아직 글에 들어가지 않은 기록은 브라우저가
 * /api/channel-worklog에서 받아 끼운다 — 게시물 탭처럼 받는 즉시 보인다. 관리자에게는 하나씩 숨긴 기록도
 * 눈 아이콘과 함께 섞는다. 캡처를 누르면 그 장부터 크게 본다.
 */
import Image from "next/image";
import Link from "@/components/intent-link";
import { useEffect, useMemo, useState } from "react";
import { useLang } from "./lang";
import { usePrivate } from "./private-data";
import { useLiveHidden } from "./live-hidden";
import { VisibilityToggle } from "./visibility-toggle";
import { ShareButton, useOpenParam } from "./share";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { Arrow, EmptyState } from "./ui";
import { byOrder, useSourceView } from "./source-view";
import { sharedFetch } from "@/lib/shared-fetch";
import { postPath } from "@/lib/post-id";
import { wlogId, WORKLOG_TYPE_LABEL, WORKLOG_TYPES, type WorklogItem, type WorklogType } from "@/lib/worklog";
import { ev } from "@/lib/track";

const PAGE = 20;
/** 서버가 CDN에 1분 두므로 그만큼 지나면 다시 받는다 */
const share = sharedFetch<WorklogItem[]>(60_000);

export function loadLiveWorklog(slug: string, all = false): Promise<WorklogItem[]> {
  return share(`${slug}${all ? "?all" : ""}`, () =>
    fetch(`/api/channel-worklog/${encodeURIComponent(slug)}${all ? "?all=1" : ""}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: WorklogItem[] }>) : { items: [] }))
      .then((d) => (Array.isArray(d.items) ? d.items : []))
      .catch(() => []),
  );
}

/** 아직 글에 들어가지 않은 기록 — known(페이지에 이미 그린 것)은 뺀다. 관리자면 숨긴 기록까지 */
export function useLiveWorklog(slug: string | undefined, known: Pick<WorklogItem, "key">[] = []): WorklogItem[] {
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
const TYPE_TONE: Record<WorklogType, string> = {
  fix: "bg-warn-soft text-warn",
  feat: "bg-accent-soft text-accent",
  check: "bg-panel2 text-ink-soft",
  flow: "bg-panel2 text-ink-soft",
};

const kst = (at: string) => new Date(new Date(at).getTime() + 9 * 3600_000);
const dayKey = (at: string) => kst(at).toISOString().slice(0, 10);
const dayLabel = (day: string, en: boolean) => {
  const [y, m, d] = day.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return en ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]}, ${m}/${d}` : `${m}/${d} ${"일월화수목금토"[w]}`;
};
const timeOf = (at: string) => {
  const k = kst(at);
  return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
};

export function WorklogList({ slug, items: published, privateView = false }: { slug: string; items: WorklogItem[]; privateView?: boolean }) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  const admin = Boolean(priv) || privateView;
  const live = useLiveHidden();
  const fresh = useLiveWorklog(slug, published);
  const all = useMemo(() => {
    const byKey = new Map<string, WorklogItem>();
    for (const w of [...published, ...fresh]) if (!byKey.has(w.key)) byKey.set(w.key, w);
    return [...byKey.values()]
      .map((w) => (live.wlog.has(wlogId(slug, w.key)) ? { ...w, hidden: true } : w))
      .filter((w) => admin || !w.hidden)
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [published, fresh, live, slug, admin]);
  // 정렬·거르기는 게시물·메모 탭과 같은 메뉴(탭 줄 오른쪽) — 거르기 갈래는 종류 뱃지, 하나도 없는 종류는 두지 않는다
  const kinds = WORKLOG_TYPES.map((t) => ({ key: t, ...WORKLOG_TYPE_LABEL[t], count: all.filter((w) => w.type === t).length })).filter((k) => k.count > 0);
  const { order, filter } = useSourceView(kinds, { ko: "종류", en: "Type" });
  const shown = byOrder(filter === "all" ? all : all.filter((w) => w.type === filter), (w) => w.at, order);
  const [limit, setLimit] = useState(PAGE);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  // 공유 주소(app/s/w)로 들어오면 그 기록으로 내려가 잠깐 테두리를 둔다 — 값은 기록 열쇠
  useOpenParam(all, (w, v) => w.key === v && !w.hidden, (w) => {
    const i = shown.indexOf(w);
    if (i >= limit) setLimit(i + 1);
    setMark(w.key);
    requestAnimationFrame(() => document.getElementById(`w-${w.key}`)?.scrollIntoView({ block: "center" }));
    setTimeout(() => setMark(null), 2400);
  });

  if (all.length === 0) {
    return <EmptyState fill title={en ? "No work log yet" : "아직 작업 기록이 없습니다"} />;
  }
  const page = shown.slice(0, limit);
  // 날짜 머리의 수는 더 보기로 접힌 것까지 그날 기록 전부 (거르기를 고르면 그 종류만)
  const perDay = new Map<string, number>();
  for (const w of shown) perDay.set(dayKey(w.at), (perDay.get(dayKey(w.at)) ?? 0) + 1);
  const days: [string, WorklogItem[]][] = [];
  for (const w of page) {
    const d = dayKey(w.at);
    const last = days.at(-1);
    if (last?.[0] === d) last[1].push(w);
    else days.push([d, [w]]);
  }
  return (
    <section className="flex flex-col gap-8">
      {days.map(([d, rows]) => (
        <div key={d} className="flex flex-col gap-3">
          <h3 className="m-0 font-sans text-sm font-bold text-ink">
            {dayLabel(d, en)}
            <span className="ml-1.5 font-mono text-xs font-medium tabular-nums text-muted">{perDay.get(d)}</span>
          </h3>
          <ul className="m-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-md border border-line bg-panel p-0">
            {rows.map((w) => {
              const text = (en && w.textEn) || w.text;
              const why = (en && w.whyEn) || w.why;
              const imgs = w.images ?? [];
              const label = text.slice(0, 40);
              return (
                <li
                  key={w.key}
                  id={`w-${w.key}`}
                  className={`flex flex-col gap-3 px-4 py-4 transition-colors duration-300 md:px-5 ${mark === w.key ? "bg-panel2" : ""}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-2xs tabular-nums text-muted">{timeOf(w.at)}</span>
                    {w.type && (
                      <span className={`inline-flex h-6 items-center rounded-sm px-2 font-sans text-2xs font-bold ${TYPE_TONE[w.type]}`}>
                        {WORKLOG_TYPE_LABEL[w.type][en ? "en" : "ko"]}
                      </span>
                    )}
                    {/* 공유·숨김은 리서치 줄과 같은 크기·간격으로 — 숨김 상태는 눈 아이콘이 보여 준다 */}
                    <span className="-mr-[7px] ml-auto flex flex-none items-center gap-0.5 hit-pair">
                      {!w.hidden && <ShareButton path={`/s/w/${slug}/${w.key}`} />}
                      <VisibilityToggle kind="wlog" id={wlogId(slug, w.key)} hidden={Boolean(w.hidden)} name={{ ko: label }} />
                    </span>
                  </div>
                  <p className="m-0 font-sans text-sm leading-relaxed text-ink">{text}</p>
                  {why && <p className="m-0 border-l-2 border-line-strong pl-3 font-sans text-sm leading-relaxed text-ink-soft">{why}</p>}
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
                              label: en ? `View capture ${i + 1}: ${label}` : `캡처 ${i + 1} 크게 보기: ${label}`,
                              fit: "screen",
                              ...(imgs.length > 1 ? { slides: imgs.map((image) => ({ image })), start: i } : {}),
                            })
                          }
                          aria-label={en ? `View capture ${i + 1}` : `캡처 ${i + 1} 크게 보기`}
                          className="relative h-24 w-24 flex-none cursor-zoom-in overflow-hidden rounded-sm border border-line bg-panel2 p-0 transition-colors duration-150 hover:border-line-strong md:h-28 md:w-28"
                        >
                          <Image src={src} alt="" fill sizes="112px" className="object-cover object-top" />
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
                      {en ? "Channel log that used this" : "이 기록을 쓴 채널로그"}
                      <Arrow />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="hit relative min-h-11 cursor-pointer self-center rounded-md border border-line px-4 font-sans text-sm text-ink-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
        >
          {en ? `Show ${shown.length - limit} more` : `${shown.length - limit}개 더 보기`}
        </button>
      )}
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </section>
  );
}
