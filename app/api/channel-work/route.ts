/**
 * 최근 7일 채널 작업 기록의 시각 (GET) — 홈 잔디가 커밋과 함께 칸 색에 더한다 (lib/channel-work.ts).
 * 시각만 준다. 기록의 문장과 채널 이름은 내보내지 않는다. /api/commits처럼 CDN에 5분 둔다.
 * 앞서 읽어 둔 값을 바로 주고, 5분이 지난 값이면 `stale`을 붙인다 (lib/kept.ts, 12/31).
 */
import { hasBlob } from "@/lib/channel-store";
import { channelWorkTimes } from "@/lib/channel-work";
import { weekStart } from "@/lib/channel-snapshot";
import { kept, keptCache, wantsFresh } from "@/lib/kept";

export const dynamic = "force-dynamic";

const readKept = kept("channel-work", 300, () => channelWorkTimes(weekStart()));

export async function GET(req: Request) {
  if (!hasBlob()) return Response.json({ times: [] }, { headers: { "cache-control": "public, s-maxage=300" } });
  try {
    // 어제 읽어 둔 값에는 창에서 벗어난 날이 들어 있을 수 있다 — 화면이 날짜로 다시 거른다 (components/home-stats.tsx)
    const { value: times, stale } = await readKept([], wantsFresh(req));
    return Response.json({ times, stale }, { headers: { "cache-control": keptCache(stale, 300) } });
  } catch (err) {
    console.warn(`[channel-work] 읽기 실패 — ${(err as Error).name}`);
    return Response.json({ times: [] }, { status: 502, headers: { "cache-control": "public, s-maxage=30" } });
  }
}
