/**
 * 인스타 성과 값(인사이트) — 밤 실행(scripts/channel-insights.ts)이 content/channel-insights/<채널>.json에 쌓고,
 * 채널 페이지의 "성과" 탭(components/channel-insights.tsx)이 그린다. 이 파일은 둘이 같이 쓰는 꼴과
 * 화면에 넘길 값을 만드는 순수 함수만 둔다 (브라우저로 가도 되는 것만 — 파일 읽기는 lib/channel-insights-file.ts).
 */
import type { ChannelPostRef } from "./content";

/** 게시물 하루치 값 — 값이 거절되면 그 칸만 빠진다. 평균 시청은 초, 3초 이탈은 % */
export interface PostSnap {
  views?: number;
  reach?: number;
  saved?: number;
  shares?: number;
  likes?: number;
  comments?: number;
  avgWatch?: number;
  skipRate?: number;
  follows?: number;
  profileVisits?: number;
}

export interface InsightPost {
  type: "reel" | "post";
  postedAt: string;
  /** 날짜(KST, YYYY-MM-DD)별 누적값 */
  snaps: Record<string, PostSnap>;
}

export interface ChannelInsights {
  updatedAt: string;
  account: {
    followers?: number;
    /** 날짜별 도달한 계정 수, 팔로워 수(팔로워 100명부터 Meta가 준다) */
    days: Record<string, { reach?: number; followers?: number }>;
    /** 최근 7일 합 — 읽은 날의 값 */
    week?: { views?: number; reach?: number; interactions?: number; engaged?: number; likes?: number; shares?: number; saves?: number };
  };
  /** 게시물 주소의 짧은 코드(instagram.com/reel/<코드>/)별 */
  posts: Record<string, InsightPost>;
}

export function shortcode(permalink: unknown): string | undefined {
  if (typeof permalink !== "string") return undefined;
  return permalink.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];
}


/** KST 날짜 (YYYY-MM-DD) */
const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/** 그래프에 식별색을 주는 게시물 수 — 색 4개가 어두운 판에서 색맹 검사를 통과했다 (시안 12/12) */
export const COLORED_POSTS = 4;

export interface InsightPostView {
  /** 채널에 올린 순서 (가장 먼저 올린 게시물이 1) */
  n: number;
  code: string;
  type: "reel" | "post";
  postedAt: string;
  caption: string;
  captionEn?: string;
  image?: string;
  count?: number;
  /** 최근 게시물 몇 개만 1–4 식별색을 받는다. 나머지는 색 없이 그린다 */
  color?: number;
  /** 가장 최근에 읽은 값과 그 날짜 */
  latest: PostSnap;
  latestDay: string;
  /** 올린 날을 0일째로 친 날짜별 누적값 */
  series: { age: number; views?: number; reach?: number }[];
  /** 올린 뒤 7일째(없으면 그 뒤 가장 가까운 날) 도달 — 7일이 안 됐으면 없음 */
  reach7?: number;
}

export interface InsightsView {
  updatedAt: string;
  followers?: number;
  week: NonNullable<ChannelInsights["account"]["week"]>;
  days: { date: string; reach?: number; followers?: number }[];
  /** 새 게시물부터 */
  posts: InsightPostView[];
}

/** 채널 기록(캡션·표지)이 있는 게시물만 성과와 잇는다 — 기록 없는 지난 게시물은 이름도 표지도 없어서 그리지 않는다 */
export function buildInsightsView(store: ChannelInsights, channelPosts: ChannelPostRef[]): InsightsView | undefined {
  const known = [...channelPosts].sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const posts: InsightPostView[] = [];
  known.forEach((p, i) => {
    const code = shortcode(p.permalink);
    const ins = code ? store.posts[code] : undefined;
    if (!code || !ins) return;
    const days = Object.keys(ins.snaps).sort();
    const latestDay = days.at(-1);
    if (!latestDay) return;
    const posted = kstDay(ins.postedAt);
    const series = days.map((d) => ({ age: dayDiff(posted, d), views: ins.snaps[d].views, reach: ins.snaps[d].reach })).filter((s) => s.age >= 0);
    const at7 = series.find((s) => s.age >= 7 && s.reach !== undefined);
    posts.push({
      n: i + 1,
      code,
      type: ins.type,
      postedAt: ins.postedAt,
      caption: p.caption,
      ...(p.captionEn ? { captionEn: p.captionEn } : {}),
      ...(p.image ? { image: p.image } : {}),
      ...(p.count ? { count: p.count } : {}),
      latest: ins.snaps[latestDay],
      latestDay,
      series,
      ...(at7?.reach !== undefined ? { reach7: at7.reach } : {}),
    });
  });
  if (!posts.length && !store.account.week) return undefined;
  // 최근 몇 개에만 색을 준다 — 오래된 것부터 1번 색
  posts.slice(-COLORED_POSTS).forEach((p, i) => (p.color = i + 1));
  const days = Object.entries(store.account.days)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }));
  return {
    updatedAt: store.updatedAt,
    ...(store.account.followers !== undefined ? { followers: store.account.followers } : {}),
    week: store.account.week ?? {},
    days,
    posts: posts.reverse(),
  };
}
