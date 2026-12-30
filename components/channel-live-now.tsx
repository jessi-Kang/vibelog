"use client";
/**
 * 유튜브 성과 탭의 "지금 값" 판 (12/18, 시안 B안) — 영상마다 지금 누적 조회·좋아요·댓글과 올린 뒤 몇 시간째인지.
 * 아래 "게시물별 값" 표는 YouTube Analytics가 굳힌 사흘 전 날까지라, 올린 지 며칠 안 된 영상은 표에 없었다.
 * 지금 값은 Data API에서 매시간 읽어 Blob에 두고(lib/channel-live.ts) 여기서 받는다 — 페이지는 미리 만들어 두어서다.
 * 확정값과 섞으면 한 줄에 기준 시각이 둘이 되어 판을 따로 둔다. 번호는 게시물 탭과 같은 채널 번호, 색은 아래 표와 같은 색이다.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { ChannelPostRef } from "@/lib/content";
import type { LiveStats } from "@/lib/channel-live";
import { shortcode } from "@/lib/channel-insights";
import { fmtNum } from "@/lib/format";
import { freshAfter } from "@/lib/fresh-fetch";
import { sharedFetch } from "@/lib/shared-fetch";
import { useLang } from "./lang";
import { useLiveChannelPosts } from "./live-channel-posts";
import { useLiveHidden } from "./live-hidden";
import { usePrivate } from "./private-data";

const POST_COLOR = ["var(--color-line-strong)", "var(--color-post-1)", "var(--color-post-2)", "var(--color-post-3)", "var(--color-post-4)"];
const share = sharedFetch<(Partial<LiveStats> & { stale?: boolean }) | null>(60_000);

function useLiveStats(slug: string): LiveStats | null | undefined {
  const [stats, setStats] = useState<LiveStats | null | undefined>(undefined);
  useEffect(() => {
    let dead = false;
    const load = (fresh: boolean) => {
      const path = `${encodeURIComponent(slug)}${fresh ? "?fresh=1" : ""}`;
      return share(path, () =>
        fetch(`/api/channel-live/${path}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      );
    };
    void freshAfter(load, (d) => {
      if (!dead) setStats(typeof d.at === "string" && Array.isArray(d.videos) ? (d as LiveStats) : null);
    }).then((ok) => {
      if (!dead && !ok) setStats(null);
    });
    return () => {
      dead = true;
    };
  }, [slug]);
  return stats;
}

const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000);

export function LiveNow({
  channel,
  known,
  colors = {},
  fallback,
}: {
  channel: string;
  /** 채널 기록이 있는 게시물(글에 들어간 것) — 채널 번호를 그대로 쓴다. 글이 안 된 것은 브라우저가 더 받는다 */
  known: Pick<ChannelPostRef, "permalink" | "postedAt" | "n">[];
  /** 아래 표가 준 게시물 색(코드 → 1–4) */
  colors?: Record<string, number>;
  /** 지금 값이 없을 때 그릴 것 (성과가 아직 하나도 없을 때의 "집계 중") */
  fallback?: ReactNode;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const stats = useLiveStats(channel);
  const pending = useLiveChannelPosts(channel, known);
  const hidden = useLiveHidden();
  const admin = usePrivate() != null;
  if (stats === undefined) return null;

  // 채널 번호 — 글에 들어간 것은 적힌 번호, 글이 안 된 것은 그 뒤로 올린 순서대로
  const base = Math.max(0, ...known.map((p) => p.n ?? 0));
  const numbers = new Map<string, number>();
  for (const p of known) {
    const c = shortcode(p.permalink);
    if (c && p.n) numbers.set(c, p.n);
  }
  [...pending].sort((a, b) => a.postedAt.localeCompare(b.postedAt)).forEach((p, i) => {
    const c = shortcode(p.permalink);
    if (c && !numbers.has(c)) numbers.set(c, base + i + 1);
  });

  const now = Date.now();
  const rows = (stats?.videos ?? [])
    .filter((v) => numbers.has(v.code) && (admin || !hidden.cpost.has(`${channel}/${v.code}`)))
    .map((v) => ({ ...v, n: numbers.get(v.code) ?? 0 }))
    .sort((a, b) => b.n - a.n);
  if (!stats || !rows.length) return <>{fallback}</>;

  const at = kst(stats.at);
  const asOf = en
    ? `As of ${at.getUTCMonth() + 1}/${at.getUTCDate()} ${String(at.getUTCHours()).padStart(2, "0")}:00`
    : `${at.getUTCMonth() + 1}/${at.getUTCDate()} ${at.getUTCHours()}시 기준`;
  const age = (iso: string) => {
    const h = Math.max(0, Math.floor((now - Date.parse(iso)) / 3600_000));
    if (h < 48) return en ? `${h}h` : `${h}시간째`;
    return en ? `day ${Math.floor(h / 24)}` : `${Math.floor(h / 24)}일째`;
  };
  const kind = (t: "reel" | "post") => (t === "reel" ? (en ? "Short" : "쇼츠") : en ? "Video" : "영상");
  const COLS = "grid grid-cols-[minmax(4.5rem,1.2fr)_repeat(3,minmax(0,1fr))] items-center sm:grid-cols-[minmax(6rem,1.2fr)_repeat(3,minmax(0,1fr))_minmax(0,1.2fr)]";
  const head = ["", en ? "Views" : "조회", en ? "Likes" : "좋아요", en ? "Comments" : "댓글"];

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-panel p-3 sm:p-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="m-0 text-base font-medium text-ink">{en ? "Right now" : "지금 값"}</h2>
        <span className="whitespace-nowrap text-xs tabular-nums text-muted">{asOf}</span>
      </div>
      <div role="table" aria-label={en ? "Current views, likes and comments" : "지금 조회·좋아요·댓글"} className="flex flex-col">
        <div role="row" className={`${COLS} border-b border-line pb-2 text-center text-xs text-muted`}>
          {head.map((h, i) => (
            <span key={i} role="columnheader" className={i === 0 ? "text-left" : ""}>
              {i === 0 ? (en ? "Post" : "게시물") : h}
            </span>
          ))}
          <span role="columnheader" className="hidden sm:block">{en ? "Since posting" : "올린 뒤"}</span>
        </div>
        {rows.map((r) => (
          <div key={r.code} role="row" className={`${COLS} border-b border-line py-2.5 text-center font-mono text-sm tabular-nums text-ink last:border-b-0`}>
            <span role="cell" className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-left text-xs text-ink-soft">
              <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: POST_COLOR[colors[r.code] ?? 0] }} aria-hidden />
              {`#${r.n} ${kind(r.type)}`}
            </span>
            <span role="cell">{fmtNum(r.views)}</span>
            <span role="cell">{r.likes === undefined ? "—" : fmtNum(r.likes)}</span>
            <span role="cell">{r.comments === undefined ? "—" : fmtNum(r.comments)}</span>
            <span role="cell" className="hidden font-sans text-xs text-muted sm:block">{age(r.postedAt)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
