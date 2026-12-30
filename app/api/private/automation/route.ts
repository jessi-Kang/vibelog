/**
 * 자동화 상태 (12/30) — 관리자 화면 /private/automation이 브라우저에서 받는다 (lib/automation-server.ts).
 * 관리자가 아니면 내용 없이 404. 캐시하지 않는다.
 */
import { getAutomation } from "@/lib/automation-server";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "private, no-store" };

export async function GET() {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) return new Response(null, { status: 404, headers: NO_STORE });
  try {
    return Response.json(await getAutomation(), { headers: NO_STORE });
  } catch {
    return Response.json({ error: "read" }, { status: 503, headers: NO_STORE });
  }
}
