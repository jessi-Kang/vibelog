/**
 * 방문 기록 집계 (12/19) — 관리자 화면 /private/stats가 브라우저에서 받는다(lib/stats.ts).
 * 관리자가 아니면 내용 없이 404. 집계는 볼 때마다 DB에서 새로 센다(캐시하지 않는다).
 */
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";
import { getStats, isStatRange } from "@/lib/stats";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "private, no-store" };

export async function GET(req: Request) {
  const v = await viewer();
  if (!v?.isAdmin) return new Response(null, { status: 404, headers: NO_STORE });
  const raw = new URL(req.url).searchParams.get("days");
  const q = Number(raw);
  const days = raw !== null && raw !== "" && isStatRange(q) ? q : 30;
  if (!hasDb()) return Response.json({ error: "db" }, { status: 503, headers: NO_STORE });
  try {
    const stats = await getStats(days);
    return Response.json(stats, { headers: NO_STORE });
  } catch {
    return Response.json({ error: "db" }, { status: 503, headers: NO_STORE });
  }
}
