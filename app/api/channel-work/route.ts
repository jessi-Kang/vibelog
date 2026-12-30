/**
 * 최근 7일 채널 작업 기록의 시각 (GET) — 홈 잔디가 커밋과 함께 칸 색에 더한다 (lib/channel-work.ts).
 * 시각만 준다. 기록의 문장과 채널 이름은 내보내지 않는다. /api/commits처럼 CDN에 5분 둔다.
 */
import { hasBlob } from "@/lib/channel-store";
import { channelWorkTimes } from "@/lib/channel-work";
import { HEATMAP_DAYS, addDays, todayKst } from "@/lib/commit-hours";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasBlob()) return Response.json({ times: [] }, { headers: { "cache-control": "public, s-maxage=300" } });
  try {
    const times = await channelWorkTimes(`${addDays(todayKst(), -(HEATMAP_DAYS - 1))}T00:00:00+09:00`);
    return Response.json({ times }, { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=300" } });
  } catch (err) {
    console.warn(`[channel-work] 읽기 실패 — ${(err as Error).name}`);
    return Response.json({ times: [] }, { status: 502, headers: { "cache-control": "public, s-maxage=30" } });
  }
}
