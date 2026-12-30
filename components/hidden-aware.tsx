"use client";
/**
 * 공개된 프로젝트·채널 페이지에서, 관리자에게만 숨긴 글(글 하나만 숨긴 것)을 개수·탭·게시물·쇼츠에 더한다.
 * 방문자 페이지는 미리 만들어 두어 숨긴 글이 빠져 있다 — 글 목록에는 숨긴 글을 끼워 넣었지만
 * 탭 숫자·소개 카드 숫자·빈 화면은 공개 글만 세어, 글이 보이는데 "0편"과 "아직 채널로그가 없습니다"가
 * 같이 나왔다 (12/12). 개수가 나오는 자리는 전부 여기를 거친다.
 *
 * on=false면(채널·프로젝트째 숨긴 페이지) 이미 모든 글을 받아 그리므로 더하지 않는다.
 *
 * 채널 페이지는 live를 켠다 — 아직 채널로그 글에 들어가지 않은 새 게시물을 게시물 탭·숫자·날짜에 더한다
 * (components/live-channel-posts.tsx). 숨김과 상관없이 더한다: 숨긴 채널이면 라우트가 관리자에게만 준다.
 */
import { byOrder, useSourceView } from "./source-view";
import type { ReactNode } from "react";
import type { ChannelPostRef, ShortsMeta } from "@/lib/content";
import { fmtDate } from "@/lib/format";
import { T } from "./lang";
import { ViewTabs, type ViewTab } from "./view-tabs";
import { isYoutubePost } from "@/lib/channel-post-kind";
import { ChannelPostsGrid, POST_KINDS, postKind, type GridPost } from "./channel-posts-grid";
import { ShortsGrid } from "./shorts-grid";
import { HiddenCount, usePrivate, type PrivateDevlog } from "./private-data";
import { livePostId, useLiveChannelPosts } from "./live-channel-posts";
import { useChannelSnapshot } from "./channel-snapshot";
import { useLiveWorklog } from "./worklog-list";

export type HiddenKind = "logs" | "dayLogs" | "channelPosts" | "shorts" | "labNotes" | "labResearch" | "worklog";

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

function useHidden(repo: string, on: boolean, live = false) {
  const priv = usePrivate();
  const fresh = useLiveChannelPosts(live ? repo : undefined);
  // 작업 기록 — 아직 글에 들어가지 않은 것. 페이지에 이미 그린 기록은 받은 목록에 없다 (lib/worklog-pending.ts)
  // 받기 전 숫자는 페이지를 그릴 때 센 것 — 0에서 시작하면 탭 숫자가 1–2초 뒤에 크게 바뀌었다 (12/31)
  const snap = useChannelSnapshot();
  const worklog = useLiveWorklog(live ? repo : undefined).items?.length ?? (live ? snap?.worklog : undefined) ?? 0;
  const posts: PrivateDevlog[] = on ? (priv?.devlogs ?? []).filter((d) => d.repo === repo && d.hiddenBy === "post") : [];
  const shorts: ShortsMeta[] = on ? (priv?.shorts ?? []).filter((s) => s.repo === repo && (s.hiddenBy === "post" || s.hiddenBy === "short")) : [];
  // 하나씩 숨긴 게시물 — 글째 숨긴 것은 posts가 이미 담는다
  const hiddenPosts: GridPost[] = on
    ? (priv?.hiddenChannelPosts ?? []).filter((p) => p.repo === repo).map(({ repo: _r, ...p }) => ({ ...p, hidden: true }))
    : [];
  // 실험실 소스 — 아직 공개된 글에 들어가지 않은 메모·리서치와 하나씩 숨긴 메모 (lib/lab-sources.ts)
  const pend = on ? priv?.labPending?.[repo] : undefined;
  const labNotes = (pend?.notes.length ?? 0) + (on ? (priv?.hiddenLabNotes ?? []).filter((n) => n.repo === repo).length : 0);
  const count = (kind: HiddenKind) =>
    kind === "worklog"
      ? worklog
      : kind === "labNotes"
      ? labNotes
      : kind === "labResearch"
        ? (pend?.research.length ?? 0)
        : kind === "logs"
          ? posts.length
          : kind === "dayLogs"
            ? posts.filter((d) => !d.intro).length
            : kind === "channelPosts"
              ? posts.reduce((n, d) => n + (d.channelPosts?.length ?? 0), 0) + fresh.length + hiddenPosts.length
              : shorts.length;
  return { posts, shorts, fresh, hiddenPosts, count, admin: Boolean(priv) };
}

/** 탭 — add가 붙은 탭은 숨긴 것까지 센다 */
/** `optional` 탭은 (관리자에게 보이는 숨긴 것까지 더해) 0개면 두지 않는다 — 성과 탭처럼 값이 없으면 탭이 없다.
 *  "리서치 0" 탭을 눌러도 빈 화면만 나왔다 (12/15) */
export function HiddenAwareTabs({
  repo,
  on,
  label,
  tabs,
  live,
  initial,
  paths,
}: {
  repo: string;
  on: boolean;
  label: string;
  tabs: (ViewTab & { add?: HiddenKind; optional?: boolean; adminOnly?: boolean })[];
  live?: boolean;
  /** 처음 열 탭 — 탭 페이지(/projects/<slug>/shorts 등)가 넘긴다 */
  initial?: string;
  /** 탭마다의 페이지 주소 (lib/view-tab-routes.ts) */
  paths?: Record<string, string>;
}) {
  const h = useHidden(repo, on, live);
  const shown = tabs
    .map(({ add, ...t }) => (add && t.count != null ? { ...t, count: t.count + h.count(add) } : t))
    .filter(({ optional, count }, i) => i === 0 || !optional || (count ?? 0) > 0)
    // 숨긴 탭(디자인 가이드)은 관리자에게만 — 눈 아이콘으로 다시 공개할 자리가 그 탭 안에 있다
    .filter(({ adminOnly }) => !adminOnly || h.admin)
    .map(({ optional: _o, adminOnly: _a, ...t }) => t);
  return <ViewTabs label={label} tabs={shown} initial={initial} paths={paths} />;
}

/** "N편" — 숨긴 것이 있으면 옆에 눈 아이콘과 숨긴 글 수 */
export function HiddenAwareCount({ repo, on, base, add, unit }: { repo: string; on: boolean; base: number; add: HiddenKind; unit: "posts" | "items" }) {
  const n = useHidden(repo, on).count(add);
  const total = base + n;
  return (
    <>
      <T ko={`${total}${unit === "posts" ? "편" : "개"}`} en={`${total}`} />
      <HiddenCount n={n} />
    </>
  );
}

/** 채널 게시물 수 — 릴스·사진 갈래까지 숨긴 글의 게시물을 더해 다시 센다 */
export function ChannelPostsFact({ repo, on, posts }: { repo: string; on: boolean; posts: Pick<ChannelPostRef, "type" | "permalink">[] }) {
  const h = useHidden(repo, on, true);
  const all = [...posts, ...h.posts.flatMap((d) => d.channelPosts ?? []), ...h.fresh, ...h.hiddenPosts];
  // 유튜브는 쇼츠·영상, 인스타는 릴스·사진으로 센다
  if (all.some(isYoutubePost)) {
    const shorts = all.filter((p) => p.type === "reel").length;
    const videos = all.length - shorts;
    return (
      <T
        ko={`${all.length}개 (쇼츠 ${shorts} · 영상 ${videos})`}
        en={`${all.length} (${shorts} short${shorts === 1 ? "" : "s"} · ${videos} video${videos === 1 ? "" : "s"})`}
      />
    );
  }
  const reels = all.filter((p) => p.type === "reel").length;
  const photos = all.filter((p) => p.type === "post").length;
  return (
    <T
      ko={`${all.length}개${reels || photos ? ` (릴스 ${reels} · 사진 ${photos})` : ""}`}
      en={`${all.length}${reels || photos ? ` (${reels} reel${reels === 1 ? "" : "s"} · ${photos} photo post${photos === 1 ? "" : "s"})` : ""}`}
    />
  );
}

/** 첫·마지막 날짜 — 프로젝트는 글 날짜(dayLogs), 채널은 게시물 시각(channelPosts) */
export function HiddenAwareDate({
  repo,
  on,
  dates,
  source,
  pick,
}: {
  repo: string;
  on: boolean;
  dates: string[];
  source: "dayLogs" | "channelPosts";
  pick: "first" | "last";
}) {
  const h = useHidden(repo, on, source === "channelPosts");
  const extra =
    source === "dayLogs"
      ? h.posts.filter((d) => !d.intro).map((d) => d.date)
      : [...h.posts.flatMap((d) => d.channelPosts ?? []), ...h.fresh, ...h.hiddenPosts].map((p) => p.postedAt);
  const days = [...dates, ...extra].map((x) => (x.length > 10 ? kstDay(x) : x)).sort();
  const day = pick === "first" ? days[0] : days.at(-1);
  return day ? <T ko={fmtDate(day)} en={fmtDate(day, "en")} /> : <>—</>;
}

/** 빈 화면 — 숨긴 글이 하나라도 있으면 그리지 않는다 */
export function EmptyUnlessHidden({ repo, on, add, children }: { repo: string; on: boolean; add: HiddenKind; children: ReactNode }) {
  return useHidden(repo, on).count(add) > 0 ? null : <>{children}</>;
}

/** 채널 게시물 탭 — 숨긴 글에 딸린 게시물과 아직 글이 안 된 새 게시물도 올린 순서에 섞는다 */
export function HiddenAwareChannelGrid({ repo, on, posts, empty }: { repo: string; on: boolean; posts: GridPost[]; empty: ReactNode }) {
  const h = useHidden(repo, on, true);
  const known = [...posts, ...h.posts.flatMap((d) => (d.channelPosts ?? []).map((p) => ({ ...p, logHref: d.href }))), ...h.hiddenPosts];
  const ids = new Set(known.map(livePostId));
  const all: GridPost[] = [...known, ...h.fresh.filter((p) => !ids.has(livePostId(p)))];
  // 형식 갈래 — 릴스·사진 한 장·여러 장. 하나도 없는 갈래는 메뉴에 두지 않는다
  const kinds = POST_KINDS.map((k) => ({ ...k, count: all.filter((p) => postKind(p) === k.key).length })).filter((k) => k.count > 0);
  const { order, filter } = useSourceView(kinds, { ko: "형식", en: "Type" });
  const shown = byOrder(filter === "all" ? all : all.filter((p) => postKind(p) === filter), (p) => p.postedAt, order);
  return all.length > 0 ? <ChannelPostsGrid channel={repo} posts={shown} /> : <>{empty}</>;
}

/** 프로젝트 쇼츠 탭 — 숨긴 글의 쇼츠도 날짜순에 섞는다 */
export function HiddenAwareShortsGrid({ repo, on, shorts, empty }: { repo: string; on: boolean; shorts: ShortsMeta[]; empty: ReactNode }) {
  const h = useHidden(repo, on);
  const { order } = useSourceView();
  const all = byOrder([...shorts, ...h.shorts], (s) => s.date, order);
  return all.length > 0 ? <ShortsGrid shorts={all} /> : <>{empty}</>;
}
