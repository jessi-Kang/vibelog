/**
 * 유튜브 영상의 지금 값 (12/18) — 성과 탭 "지금 값" 판. 서버에서만 읽고 쓴다.
 *
 * 성과 탭의 다른 값은 YouTube Analytics가 굳힌 사흘 전 날까지라, 올린 지 며칠 안 된 영상은 탭에 아무 값도 없었다.
 * Data API는 지금 누적 조회·좋아요·댓글을 바로 준다. 이 값은 매시간 바뀌어서 레포에 커밋하지 않고(매번 배포가 돈다)
 * Blob에 올리고 브라우저가 app/api/channel-live에서 받는다. 쓰는 쪽은 scripts/channel-insights-youtube.ts.
 *
 * 저장소는 공개 읽기라 주소에 무작위 꼬리를 붙이고, 쓸 때마다 새 파일을 올린 뒤 앞 파일을 지운다 (lib/live-visibility.ts와 같다).
 */
import { del, list, put } from "@vercel/blob";

export interface LiveVideo {
  /** 영상 id — 게시물 주소의 코드와 같다 */
  code: string;
  type: "reel" | "post";
  postedAt: string;
  views: number;
  likes?: number;
  comments?: number;
}

export interface LiveStats {
  /** 읽은 시각(ISO) */
  at: string;
  videos: LiveVideo[];
}

const prefix = (slug: string) => `insights-live/${slug}-`;

async function files(slug: string) {
  const page = await list({ prefix: prefix(slug), limit: 100 });
  return [...page.blobs].sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}

export async function readLiveStats(slug: string): Promise<LiveStats | undefined> {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  const [top] = await files(slug);
  if (!top) return undefined;
  const res = await fetch(top.url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`live ${res.status}`);
  return parseLiveStats(await res.json());
}

export async function writeLiveStats(slug: string, stats: LiveStats): Promise<void> {
  const before = await files(slug);
  await put(`${prefix(slug)}${Date.now()}.json`, JSON.stringify(stats), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
  if (before.length) await del(before.map((b) => b.url)).catch(() => {});
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);

/** 꼴이 맞는 칸만 받는다 — 화면에는 숫자와 날짜만 그린다 */
export function parseLiveStats(raw: unknown): LiveStats | undefined {
  const r = raw as { at?: unknown; videos?: unknown } | undefined;
  if (!r || typeof r.at !== "string" || !Number.isFinite(Date.parse(r.at)) || !Array.isArray(r.videos)) return undefined;
  const videos: LiveVideo[] = [];
  for (const v of r.videos.slice(0, 50) as Record<string, unknown>[]) {
    const views = count(v?.views);
    if (typeof v?.code !== "string" || !/^[A-Za-z0-9_-]{6,20}$/.test(v.code) || typeof v.postedAt !== "string" || !Number.isFinite(Date.parse(v.postedAt)) || views === undefined) continue;
    const likes = count(v.likes);
    const comments = count(v.comments);
    videos.push({ code: v.code, type: v.type === "post" ? "post" : "reel", postedAt: v.postedAt, views, ...(likes !== undefined ? { likes } : {}), ...(comments !== undefined ? { comments } : {}) });
  }
  return { at: r.at, videos };
}
