/**
 * 채널 게시물 탭의 새 게시물 (GET) — 받은 기록 가운데 아직 채널로그 글에 들어가지 않은 것 (lib/channel-pending.ts).
 * 채널 페이지는 미리 만들어 두므로, 브라우저가 여기서 받아 탭에 끼운다 (components/live-channel-posts.tsx).
 *
 * 숨긴 채널은 관리자에게만 — 아니면 내용 없이 404 (app/api/private와 같다).
 * 공개 채널은 CDN에 1분 둔다: 방문마다 Blob 목록을 읽지 않으면서, 올린 뒤 2분 안에는 보이게.
 * 앞서 읽어 둔 값을 바로 주고, 1분이 지난 값이면 `stale`을 붙인다. `?fresh=1`은 저장소를 바로 읽는다 (lib/kept.ts, 12/31).
 */
import { pendingChannelPosts, readPendingPosts } from "@/lib/channel-pending";
import { hasBlob } from "@/lib/channel-store";
import { channelOf } from "@/lib/channels";
import { hasDb } from "@/lib/db";
import { kept, keptCache, wantsFresh } from "@/lib/kept";
import { viewer } from "@/lib/session";
import { isHiddenChannel } from "@/lib/visibility";

export const dynamic = "force-dynamic";

const readKept = kept("pending-posts", 60, readPendingPosts);

const NONE = { status: 404, headers: { "cache-control": "private, no-store" } };

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!channelOf(slug) || slug.startsWith("test-")) return new Response(null, NONE);
  const hidden = isHiddenChannel(slug);
  if (hidden) {
    const v = hasDb() ? await viewer() : null;
    if (!v?.isAdmin) return new Response(null, NONE);
  }
  const cache = (stale: boolean) => (hidden ? "private, no-store" : keptCache(stale, 60));
  if (!hasBlob()) return Response.json({ posts: [] }, { headers: { "cache-control": cache(false) } });
  try {
    const { value, stale } = await readKept([slug], wantsFresh(req));
    const posts = await pendingChannelPosts(slug, "skip", value);
    return Response.json({ posts, stale }, { headers: { "cache-control": cache(stale) } });
  } catch (err) {
    console.warn(`[channel-posts] ${slug} 읽기 실패 — ${(err as Error).name}`);
    return Response.json({ posts: [] }, { status: 502, headers: { "cache-control": "public, s-maxage=30" } });
  }
}
