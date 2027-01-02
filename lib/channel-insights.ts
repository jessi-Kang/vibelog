/**
 * 인스타 성과 값(인사이트) — 밤 실행(scripts/channel-insights.ts)이 content/channel-insights/<채널>.json에 쌓고,
 * 채널 페이지의 "성과" 탭(components/channel-insights.tsx)이 그린다. 이 파일은 둘이 같이 쓰는 꼴과
 * 화면에 넘길 값을 만드는 순수 함수만 둔다 (브라우저로 가도 되는 것만 — 파일 읽기는 lib/channel-insights-file.ts).
 */
import type { ChannelSearch } from "./channel-search";
import type { CarouselSlide, ChannelPostRef } from "./content";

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
  /** 유튜브만 — 참여 조회(첫 장면을 넘겨 본 조회), 평균 시청 비율(%) */
  engaged?: number;
  avgPct?: number;
  /** 읽은 시각(ISO) — 12/16부터. 날짜만으로는 0일째가 올린 뒤 몇 시간째에 읽은 값인지 알 수 없었다 */
  at?: string;
}

export interface InsightPost {
  type: "reel" | "post";
  postedAt: string;
  /** 날짜(KST, YYYY-MM-DD)별 누적값 */
  snaps: Record<string, PostSnap>;
}

export interface WeekSums {
  views?: number;
  reach?: number;
  interactions?: number;
  engaged?: number;
  likes?: number;
  shares?: number;
  saves?: number;
  /** 유튜브만 — 참여 조회, 시청 시간(분), 구독 늘고 준 수, 댓글 */
  engagedViews?: number;
  minutes?: number;
  subsGained?: number;
  subsLost?: number;
  comments?: number;
}

/** 성과를 읽는 곳 — 없으면 인스타그램(처음 만든 꼴). 유튜브는 값 이름·판정 지표·7일 값을 고르는 날이 다르다 */
export type InsightPlatform = "instagram" | "youtube";

export interface ChannelInsights {
  updatedAt: string;
  platform?: InsightPlatform;
  account: {
    /** 인스타는 팔로워, 유튜브는 구독자 */
    followers?: number;
    /** 날짜별 도달한 계정 수, 팔로워 수(팔로워 100명부터 Meta가 준다). 유튜브는 도달 대신 조회(views) */
    days: Record<string, { reach?: number; views?: number; followers?: number }>;
    /** 최근 7일 합 — 읽은 날의 값 */
    week?: WeekSums;
    /** 읽은 날(KST)별 7일 합 — week는 밤마다 덮이므로 지난 주와 비교하려고 날짜째 쌓는다 (12/14부터) */
    weeks?: Record<string, WeekSums>;
    /** 최근 30일 합 — 읽은 날의 값 (12/19부터). 성과 탭의 기간 버튼이 고른다 */
    month?: WeekSums;
  };
  /** 게시물 주소의 짧은 코드(instagram.com/reel/<코드>/)별 */
  posts: Record<string, InsightPost>;
}

/** 게시물 주소의 짧은 코드 — 인스타는 /p·/reel 뒤, 유튜브는 영상 id(11자). 숨김·공유·지운 게시물 목록이 이것으로 가리킨다 */
export function shortcode(permalink: unknown): string | undefined {
  if (typeof permalink !== "string") return undefined;
  return permalink.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? youtubeId(permalink);
}

/** 유튜브 영상 주소(watch?v=·shorts/·youtu.be/)의 영상 id. 유튜브 주소가 아니면 undefined */
export function youtubeId(permalink: unknown): string | undefined {
  if (typeof permalink !== "string") return undefined;
  return permalink.match(/^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:shorts\/|watch\?(?:[^#]*&)?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)?.[1];
}


/** 여러 장 게시물의 형식 이름 — 낱장이 전부 영상이면 "영상 N개", 섞였으면 "N장", 사진뿐이면 "사진 N장" */
export function multiKind(n: number, videos: number | undefined, en: boolean): string {
  if (videos && videos === n) return en ? `${n} videos` : `영상 ${n}개`;
  if (videos) return en ? `${n} slides` : `${n}장`;
  return en ? `${n} photos` : `사진 ${n}장`;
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
  /** 팝업으로 게시물을 보는 데 쓰는 사본 — 게시물 탭과 같은 값 (릴스 영상, 여러 장 사진·낱장) */
  video?: string;
  images?: string[];
  slides?: CarouselSlide[];
  count?: number;
  /** 여러 장 게시물 중 영상인 낱장 수 (multiKind) */
  videos?: number;
  /** 최근 게시물 몇 개만 1–4 식별색을 받는다. 나머지는 색 없이 그린다 */
  color?: number;
  /** 가장 최근에 읽은 값과 그 날짜 */
  latest: PostSnap;
  latestDay: string;
  /** 올린 날을 0일째로 친 날짜별 누적값 */
  series: { age: number; views?: number; reach?: number; hours?: number }[];
  /** 올린 뒤 7일째(없으면 그 뒤 가장 가까운 날) 도달(유튜브는 조회) — 7일이 안 됐으면 없음 */
  reach7?: number;
  /** 최근 7일·30일 동안 늘어난 값 — 마지막으로 읽은 날의 누적에서 그 기간 앞 누적을 뺀다. 앞 값이 없으면(기록 전) 없음 */
  gain: Partial<Record<InsightPeriod, PostSnap>>;
}

/** 성과 탭의 기간 — 누적, 최근 30일, 최근 7일 (12/19) */
export type InsightPeriod = "all" | "30" | "7";
export const INSIGHT_PERIODS: InsightPeriod[] = ["all", "30", "7"];
/** 기간 안에서 더해지는 값 — 평균 시청·3초 이탈·시청 비율은 빼서 구할 수 없어 누적에서만 보인다 */
const ADDITIVE = ["views", "reach", "saved", "shares", "likes", "comments", "follows", "profileVisits", "engaged"] as const;

function gainOf(snaps: Record<string, PostSnap>, postedDay: string, end: string, back: number): PostSnap | undefined {
  const days = Object.keys(snaps).sort();
  const last = days.filter((d) => d <= end).at(-1);
  if (!last) return undefined;
  const start = new Date(Date.parse(`${end}T00:00:00Z`) - back * 86400_000).toISOString().slice(0, 10);
  // 기간이 시작한 뒤에 올린 게시물은 0부터, 그 전 게시물은 시작 날(없으면 그 전 가장 가까운 날)의 누적에서 뺀다
  const baseDay = postedDay > start ? undefined : days.filter((d) => d <= start).at(-1);
  if (postedDay <= start && !baseDay) return undefined;
  const now = snaps[last];
  const base = baseDay ? snaps[baseDay] : {};
  const out: PostSnap = {};
  for (const k of ADDITIVE) if (now[k] !== undefined) out[k] = Math.max(0, (now[k] ?? 0) - (base[k] ?? 0));
  return out;
}

/** 게시물 누적 합 — 계정 전체 누적은 플랫폼이 주지 않아 성과를 읽은 게시물을 더한다(스토리·읽기 전 게시물은 빠진다).
 * 채널로그 글에 아직 안 들어간 게시물도 더한다 — 글에 든 게시물만 더하던 때(12/20) 유튜브 누적 조회가 989로 최근 7일 1,796보다 작았다.
 * 그 주 조회의 절반을 낸 영상이 채널 기록에 없어서 빠졌다 */
function totalOf(latest: PostSnap[], yt: boolean): WeekSums {
  const sum = (k: (typeof ADDITIVE)[number]) => latest.reduce((a, p) => a + (p[k] ?? 0), 0);
  return yt
    ? { views: sum("views"), engagedViews: sum("engaged"), subsGained: sum("follows"), likes: sum("likes"), shares: sum("shares"), comments: sum("comments") }
    : { views: sum("views"), reach: sum("reach"), saves: sum("saved"), likes: sum("likes"), shares: sum("shares"), interactions: sum("likes") + sum("comments") + sum("shares") + sum("saved") };
}

export interface InsightsView {
  updatedAt: string;
  platform: InsightPlatform;
  followers?: number;
  week: WeekSums;
  /** 최근 30일 합 — 12/19 전에는 없다 */
  month?: WeekSums;
  /** 성과를 읽은 게시물의 누적 합 */
  total: WeekSums;
  /** 누적 합에 든 게시물 수 — 표에 잇지 못한 게시물도 센다 */
  totalPosts: number;
  /** 7일 전에 읽은 7일 합 — 있으면 숫자 칸이 지난 주와 비교한다 */
  prevWeek?: WeekSums;
  /** reach는 그 채널의 날짜별 대표 값 — 인스타는 도달한 계정, 유튜브는 조회 */
  days: { date: string; reach?: number; followers?: number }[];
  /** 새 게시물부터 */
  posts: InsightPostView[];
  /** 다음에 할 것 — 주 1회 Claude 세션이 캡션·값을 읽고 쓴다 (content/channel-plan/<채널>.json) */
  plan?: ChannelPlan;
  /** 채널 프로필의 구글 검색 성과 (content/channel-search/<채널>.json) */
  search?: ChannelSearch;
}

/** 다음에 할 것 (12/16) — 규칙으로는 캡션 주제를 읽지 못해, 앞으로 무엇을 할지는 세션이 쓰고 화면은 그대로 그린다 */
export interface ChannelPlan {
  /** 쓴 날 (YYYY-MM-DD) */
  at: string;
  items: { ko: string; en: string }[];
}

/** 파일에서 읽은 값이 꼴에 맞을 때만 받는다 — 글자만 그리므로 칸 수와 길이만 막는다 */
export function parsePlan(raw: unknown): ChannelPlan | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { at?: unknown; items?: unknown };
  if (typeof r.at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.at) || !Array.isArray(r.items)) return undefined;
  const items = r.items
    .filter((x): x is { ko: string; en: string } => !!x && typeof x.ko === "string" && typeof x.en === "string" && x.ko.length > 0 && x.ko.length <= 300 && x.en.length <= 500)
    .slice(0, 5)
    .map(({ ko, en }) => ({ ko, en }));
  return items.length ? { at: r.at, items } : undefined;
}

/** 채널 기록(캡션·표지)이 있는 게시물만 성과와 잇는다 — 기록 없는 지난 게시물은 이름도 표지도 없어서 그리지 않는다 */
export function buildInsightsView(store: ChannelInsights, channelPosts: ChannelPostRef[], skip: (code: string) => boolean = () => false): InsightsView | undefined {
  const yt = store.platform === "youtube";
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
    const hoursOf = (at?: string) => (at ? Math.max(0, Math.round((Date.parse(at) - Date.parse(ins.postedAt)) / 3600_000)) : undefined);
    const series = days
      .map((d) => {
        const h = hoursOf(ins.snaps[d].at);
        return { age: dayDiff(posted, d), views: ins.snaps[d].views, reach: ins.snaps[d].reach, ...(h !== undefined ? { hours: h } : {}) };
      })
      .filter((s) => s.age >= 0);
    // 유튜브는 날짜별 값을 지난 날까지 받아 그날까지 쌓은 값이라 0–6일째가 7일이다. 인스타는 읽은 날의 누적이라 7일째에 읽은 값
    const at7 = yt ? series.find((s) => s.age >= 6 && s.views !== undefined) : series.find((s) => s.age >= 7 && s.reach !== undefined);
    const main7 = yt ? at7?.views : at7?.reach;
    posts.push({
      n: p.n ?? i + 1,
      code,
      type: ins.type,
      postedAt: ins.postedAt,
      caption: p.caption,
      ...(p.captionEn ? { captionEn: p.captionEn } : {}),
      ...(p.image ? { image: p.image } : {}),
      ...(p.video ? { video: p.video } : {}),
      ...(p.images ? { images: p.images } : {}),
      ...(p.slides ? { slides: p.slides } : {}),
      ...(p.slides ? { count: p.slides.length, videos: p.slides.filter((x) => x.video).length } : p.count ? { count: p.count } : {}),
      latest: ins.snaps[latestDay],
      latestDay,
      series,
      ...(main7 !== undefined ? { reach7: main7 } : {}),
      gain: {},
    });
  });
  if (!posts.length && !store.account.week) return undefined;
  // 기간 끝은 모든 게시물 중 마지막으로 읽은 날 — 추적이 끝난 지난 게시물은 그 뒤로 늘지 않은 것으로 친다
  const end = posts.map((p) => p.latestDay).sort().at(-1) ?? kstDay(store.updatedAt);
  for (const p of posts) {
    const snaps = store.posts[p.code].snaps;
    for (const [k, back] of [["7", 7], ["30", 30]] as const) {
      const g = gainOf(snaps, kstDay(p.postedAt), end, back);
      if (g) p.gain[k] = g;
    }
  }
  // 최근 몇 개에만 색을 준다 — 오래된 것부터 1번 색
  posts.slice(-COLORED_POSTS).forEach((p, i) => (p.color = i + 1));
  const days = Object.entries(store.account.days)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...(yt ? { reach: v.views } : v.reach !== undefined ? { reach: v.reach } : {}), ...(v.followers !== undefined ? { followers: v.followers } : {}) }));
  // 누적 합은 표에 잇지 못한 게시물까지 — 숨기거나 지운 게시물만 뺀다
  const summed = Object.entries(store.posts)
    .filter(([code]) => !skip(code))
    .map(([, ins]) => ins.snaps[Object.keys(ins.snaps).sort().at(-1) ?? ""])
    .filter((x): x is PostSnap => Boolean(x));
  return {
    updatedAt: store.updatedAt,
    platform: yt ? "youtube" : "instagram",
    ...(store.account.followers !== undefined ? { followers: store.account.followers } : {}),
    week: store.account.week ?? {},
    ...(store.account.month ? { month: store.account.month } : {}),
    total: totalOf(summed, yt),
    totalPosts: summed.length,
    ...prevWeekOf(store),
    days,
    posts: posts.reverse(),
  };
}

/** 마지막으로 읽은 날에서 7일 전(없으면 6·8일 전)의 7일 합 */
function prevWeekOf(store: ChannelInsights): { prevWeek?: WeekSums } {
  const weeks = store.account.weeks ?? {};
  const last = Object.keys(weeks).sort().at(-1);
  if (!last) return {};
  for (const back of [7, 6, 8]) {
    const d = new Date(Date.parse(`${last}T00:00:00Z`) - back * 86400_000).toISOString().slice(0, 10);
    if (weeks[d]) return { prevWeek: weeks[d] };
  }
  return {};
}

// ---- 반응 판정 (채널로그 글의 "반응" 섹션) ----
//
// 기준 (12/12 정함): 게시물마다 한 번만, 올린 뒤 7일 값으로 판정한다. Meta 값은 최대 48시간 늦게 잡혀서
// 9일째 밤에 읽은 값을 7일 값으로 친다. 비교는 같은 형식(릴스끼리·사진끼리) 앞 게시물 10개의 중앙값 —
// 재생이 2,784와 165처럼 벌어져 평균은 한 개에 끌려간다. 같은 형식이 5개 모이기 전에는 값만 적는다.
// 기준값보다 10% 넘게 좋으면 잘됨, 10% 넘게 나쁘면 빗나감, 그 사이는 비슷함.
// 유튜브(12/15)는 지난 날의 날짜별 값을 받을 수 있어 올린 날부터 6일째까지 쌓은 값이 7일 값이다 — 값이 굳은 뒤에만 적으므로
// (scripts/channel-insights-youtube.ts, 사흘 전까지) 실제로는 9–10일째 밤에 판정된다. 저장 수는 유튜브가 주지 않아 구독으로 비교한다.

/** 7일 값으로 치는 읽은 날 — 올린 날이 0일째 */
export const DAY7_READ_AGE = 9;
/** 유튜브 7일 값 — 0–6일째 합 */
export const YT_DAY7_AGE = 6;
export const BASE_COUNT = 10;
export const MIN_BASE = 5;
export const VERDICT_BAND = 0.1;

export type Verdict = "good" | "same" | "bad";

export interface ReactionMetric {
  key: "skipRate" | "avgWatch" | "saves1k" | "reach" | "profileVisits" | "subs1k" | "views" | "avgPct";
  value: number;
  base?: number;
  verdict?: Verdict;
}

export interface ReactionItem {
  /** 유튜브면 형식 이름(쇼츠·영상)과 지표 이름이 달라진다 */
  platform?: InsightPlatform;
  code: string;
  type: "reel" | "post";
  postedAt: string;
  caption: string;
  /** 게시물 기록에 적힌 의도 원문 — 글 재료로만 쓰고 글 파일과 화면에는 내지 않는다 */
  intent?: string;
  /** 반응 카드의 세 줄 — 세션이 의도 원문을 읽고 쓴다 (scripts/channel-source.ts reactionTested) */
  tested?: ReactionTested;
  testedEn?: ReactionTested;
  metrics: ReactionMetric[];
  /** 비교에 쓴 같은 형식 게시물 수 — MIN_BASE보다 적으면 판정 없이 값만 */
  baseCount: number;
}

/**
 * 반응 카드에 적는 올릴 때의 생각 (2027-01-02) — 이유, 한 것, 볼 것을 한 문장씩.
 * 의도 원문을 그대로 두던 때는 [근거]·[가설] 표기와 파일 이름이 든 긴 문단이 카드에 나왔다.
 * 원문에 이유나 볼 것이 없으면 지어내지 않고 그 줄을 뺀다.
 */
export interface ReactionTested {
  why?: string;
  did: string;
  watch?: string;
}
export const TESTED_KEYS = ["why", "did", "watch"] as const;
/** 줄 하나의 글자 수 — 화면에서 자르지 않고 올릴 때 막는다 */
export const TESTED_MAX = { ko: 80, en: 170 } as const;

export interface ReactionRef {
  code: string;
  postedAt: string;
  caption: string;
  intent?: string;
}

/** 올린 뒤 9일째 이후 처음 읽은 값 — 없으면 아직 7일 값이 없다 */
export function day7Snap(post: InsightPost, platform?: InsightPlatform): PostSnap | undefined {
  const posted = kstDay(post.postedAt);
  const age = platform === "youtube" ? YT_DAY7_AGE : DAY7_READ_AGE;
  const day = Object.keys(post.snaps)
    .sort()
    .find((d) => dayDiff(posted, d) >= age);
  return day ? post.snaps[day] : undefined;
}

const LOWER_IS_BETTER = new Set<ReactionMetric["key"]>(["skipRate"]);

function metricsOf(type: "reel" | "post", s: PostSnap, platform?: InsightPlatform): Partial<Record<ReactionMetric["key"], number>> {
  if (platform === "youtube") {
    const subs1k = s.follows !== undefined && s.views ? Math.round((s.follows / s.views) * 10000) / 10 : undefined;
    return type === "reel" ? { skipRate: s.skipRate, avgWatch: s.avgWatch, subs1k } : { views: s.views, avgPct: s.avgPct, subs1k };
  }
  const saves1k = s.saved !== undefined && s.views ? Math.round((s.saved / s.views) * 10000) / 10 : undefined;
  return type === "reel" ? { skipRate: s.skipRate, avgWatch: s.avgWatch, saves1k } : { reach: s.reach, saves1k, profileVisits: s.profileVisits };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}

export function verdictOf(key: ReactionMetric["key"], value: number, base: number): Verdict {
  if (base === 0) return value > 0 ? (LOWER_IS_BETTER.has(key) ? "bad" : "good") : "same";
  const diff = (value - base) / base;
  const better = LOWER_IS_BETTER.has(key) ? -diff : diff;
  return better > VERDICT_BAND ? "good" : better < -VERDICT_BAND ? "bad" : "same";
}

/**
 * 이번 글에서 판정할 게시물 — 7일 값이 생겼고 아직 판정하지 않은 것(judged에 없는 것), 올린 순서대로.
 * 기준값은 그 게시물보다 먼저 올린 같은 형식 게시물 중 7일 값이 있는 최근 10개로 잡는다.
 */
export function judgeReactions(store: ChannelInsights, refs: ReactionRef[], judged: ReadonlySet<string>): ReactionItem[] {
  const known = refs
    .filter((r) => store.posts[r.code])
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const out: ReactionItem[] = [];
  for (const r of known) {
    if (judged.has(r.code)) continue;
    const post = store.posts[r.code];
    const pf = store.platform;
    const snap = day7Snap(post, pf);
    if (!snap) continue;
    const prior = known
      .filter((p) => p.postedAt < r.postedAt && store.posts[p.code].type === post.type)
      .map((p) => day7Snap(store.posts[p.code], pf))
      .filter((s): s is PostSnap => !!s)
      .slice(-BASE_COUNT);
    const mine = metricsOf(post.type, snap, pf);
    const metrics: ReactionMetric[] = [];
    for (const [key, value] of Object.entries(mine) as [ReactionMetric["key"], number | undefined][]) {
      if (value === undefined) continue;
      const xs = prior.map((s) => metricsOf(post.type, s, pf)[key]).filter((v): v is number => v !== undefined);
      if (xs.length >= MIN_BASE) {
        const base = median(xs);
        metrics.push({ key, value, base, verdict: verdictOf(key, value, base) });
      } else metrics.push({ key, value });
    }
    out.push({ ...(pf === "youtube" ? { platform: pf } : {}), code: r.code, type: post.type, postedAt: r.postedAt, caption: r.caption, ...(r.intent ? { intent: r.intent } : {}), metrics, baseCount: prior.length });
  }
  return out;
}

export const METRIC_NAME: Record<ReactionMetric["key"], { ko: string; en: string; unit: string; unitEn: string }> = {
  skipRate: { ko: "3초 안에 넘긴 비율", en: "skipped within 3 seconds", unit: "%", unitEn: "%" },
  avgWatch: { ko: "평균 시청", en: "average watch", unit: "초", unitEn: "s" },
  saves1k: { ko: "1,000 재생당 저장", en: "saves per 1,000 plays", unit: "번", unitEn: "" },
  reach: { ko: "도달한 계정", en: "accounts reached", unit: "", unitEn: "" },
  profileVisits: { ko: "프로필 방문", en: "profile visits", unit: "", unitEn: "" },
  subs1k: { ko: "1,000 조회당 구독", en: "subscribers per 1,000 views", unit: "명", unitEn: "" },
  views: { ko: "조회", en: "views", unit: "", unitEn: "" },
  avgPct: { ko: "평균 시청 비율", en: "average percentage viewed", unit: "%", unitEn: "%" },
};

/**
 * 판정을 화면에 적는 말 (12/28) — 값마다 앞 게시물들보다 무엇이 늘거나 줄었는지 적는다.
 * "빗나감"과 "중앙값"으로 적던 때는 무엇이 어떻게 됐다는 뜻인지 읽히지 않았다. 순서는 [좋은 쪽, 나쁜 쪽]
 */
const VERDICT_WORD: Record<ReactionMetric["key"], { ko: [string, string]; en: [string, string] }> = {
  skipRate: { ko: ["덜 넘김", "더 많이 넘김"], en: ["Fewer skipped", "More skipped"] },
  avgWatch: { ko: ["더 오래 봄", "더 짧게 봄"], en: ["Watched longer", "Watched less"] },
  saves1k: { ko: ["더 많이 저장", "더 적게 저장"], en: ["More saves", "Fewer saves"] },
  reach: { ko: ["더 많이 도달", "더 적게 도달"], en: ["Reached more", "Reached fewer"] },
  profileVisits: { ko: ["더 많이 방문", "더 적게 방문"], en: ["More visits", "Fewer visits"] },
  subs1k: { ko: ["더 많이 구독", "더 적게 구독"], en: ["More subscribed", "Fewer subscribed"] },
  views: { ko: ["더 많이 조회", "더 적게 조회"], en: ["More views", "Fewer views"] },
  avgPct: { ko: ["더 끝까지 봄", "더 일찍 나감"], en: ["Watched further", "Left earlier"] },
};
export function verdictWord(key: ReactionMetric["key"], verdict: Verdict, lang: "ko" | "en"): string {
  if (verdict === "same") return lang === "ko" ? "비슷" : "About the same";
  return VERDICT_WORD[key][lang][verdict === "good" ? 0 : 1];
}

/** 지표 이름 — 저장 비율은 릴스면 재생, 사진이면 조회로 나눈다 */
export function metricLabel(key: ReactionMetric["key"], type: "reel" | "post", lang: "ko" | "en" = "ko", platform?: InsightPlatform): string {
  // 유튜브 쇼츠의 넘긴 비율은 3초가 아니라 조회 중 참여 조회가 되지 못한 몫이다
  if (key === "skipRate" && platform === "youtube") return lang === "ko" ? "보지 않고 넘긴 비율" : "swiped away";
  if (key === "saves1k" && type === "post") return lang === "ko" ? "1,000 조회당 저장" : "saves per 1,000 views";
  return METRIC_NAME[key][lang];
}

/**
 * 성과 값이 아직 하나도 집계되지 않았나 (12/17) — 게시물 값이 없고, 첫 게시물을 올린 날부터의 날짜별 값도 없을 때.
 * 그 전 날짜의 0은 실제로 집계된 0이지만 올린 것이 없던 날의 값이라, 그것만으로 0 칸과 빈 그래프를 그리면
 * 성과가 0인 채널처럼 보였다 (유튜브 채널을 연 날). 첫 게시물 뒤 날짜에 값이 하나라도 있으면 0이어도 그린다
 */
export function insightsPending(view: Pick<InsightsView, "posts" | "days">, firstPostAt?: string): boolean {
  if (view.posts.length > 0) return false;
  if (!firstPostAt) return true;
  const t = new Date(firstPostAt).getTime();
  if (!Number.isFinite(t)) return true;
  const first = new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  return !view.days.some((d) => d.date >= first && d.reach !== undefined);
}
