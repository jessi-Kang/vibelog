/**
 * 작업 기록 탭의 새 기록 (GET) — 받은 작업 기록 가운데 아직 채널로그 글에 들어가지 않은 것 (lib/worklog-pending.ts).
 * 채널 페이지는 미리 만들어 두므로 브라우저가 여기서 받아 탭에 끼운다 (components/worklog-list.tsx). 게시물 탭의
 * app/api/channel-posts와 같다: 공개 채널은 CDN에 1분, 숨긴 채널은 관리자에게만.
 * `?all=1`은 관리자 화면 — 하나씩 숨긴 기록도 숨김 표시를 붙여 준다.
 * 앞서 읽어 둔 값(lib/worklog-cache.ts)을 바로 주고, 1분이 지난 값이면 `stale`을 붙인다. `?fresh=1`은 저장소를 바로 읽는다.
 */
import { hasBlob } from "@/lib/channel-store";
import { channelOf } from "@/lib/channels";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";
import { isHiddenChannel } from "@/lib/visibility";
import { cachedWorklog, WORKLOG_FRESH_SEC } from "@/lib/worklog-cache";
import { pendingWorklog } from "@/lib/worklog-pending";
import { isWorklogChannel, worklogSlug } from "@/lib/worklog";

export const dynamic = "force-dynamic";

const NONE = { status: 404, headers: { "cache-control": "private, no-store" } };

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!channelOf(slug) || isWorklogChannel(slug) || slug.startsWith("test-") || !channelOf(worklogSlug(slug))) return new Response(null, NONE);
  const query = new URL(req.url).searchParams;
  const all = query.get("all") === "1";
  const fresh = query.get("fresh") === "1";
  const hidden = isHiddenChannel(slug);
  if (hidden || all) {
    const v = hasDb() ? await viewer() : null;
    if (!v?.isAdmin) return new Response(null, NONE);
  }
  const cache = hidden || all ? "private, no-store" : "public, s-maxage=60, stale-while-revalidate=60";
  if (!hasBlob()) return Response.json({ items: [] }, { headers: { "cache-control": cache } });
  try {
    const kept = fresh ? undefined : await cachedWorklog(slug);
    const items = await pendingWorklog(slug, all ? "mark" : "skip", kept?.records);
    const stale = kept !== undefined && Date.now() - kept.at > WORKLOG_FRESH_SEC * 1000;
    return Response.json({ items, ...(stale ? { stale } : {}) }, { headers: { "cache-control": cache } });
  } catch (err) {
    console.warn(`[channel-worklog] ${slug} 읽기 실패 — ${(err as Error).name}`);
    return Response.json({ items: [] }, { status: 502, headers: { "cache-control": "public, s-maxage=30" } });
  }
}
