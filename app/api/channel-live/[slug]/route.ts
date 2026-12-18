/**
 * 유튜브 영상의 지금 조회·좋아요·댓글 (GET) — 성과 탭 "지금 값" 판이 브라우저에서 받는다 (lib/channel-live.ts).
 * 값은 매시간 바뀌고 채널 페이지는 미리 만들어 두므로 페이지에 넣지 않는다.
 *
 * 숨긴 채널은 관리자에게만 — 아니면 내용 없이 404 (app/api/channel-posts와 같다). 공개 채널은 CDN에 5분 둔다.
 */
import { hasBlob } from "@/lib/channel-store";
import { readLiveStats } from "@/lib/channel-live";
import { channelOf } from "@/lib/channels";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";
import { isHiddenChannel } from "@/lib/visibility";

export const dynamic = "force-dynamic";

const NONE = { status: 404, headers: { "cache-control": "private, no-store" } };

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!channelOf(slug) || slug.startsWith("test-")) return new Response(null, NONE);
  const hidden = isHiddenChannel(slug);
  if (hidden) {
    const v = hasDb() ? await viewer() : null;
    if (!v?.isAdmin) return new Response(null, NONE);
  }
  const cache = hidden ? "private, no-store" : "public, s-maxage=300, stale-while-revalidate=300";
  if (!hasBlob()) return Response.json({}, { headers: { "cache-control": cache } });
  try {
    return Response.json((await readLiveStats(slug)) ?? {}, { headers: { "cache-control": cache } });
  } catch (err) {
    console.warn(`[channel-live] ${slug} 읽기 실패 — ${(err as Error).name}`);
    return Response.json({}, { status: 502, headers: { "cache-control": "public, s-maxage=30" } });
  }
}
