/**
 * 스터디노트 학습지 사이트의 방문과 다운로드 (2027-01-01) — 관리자 화면 /private/stats가 받는다. 관리자가 아니면 내용 없이 404.
 * 그 사이트의 통계는 키로 잠겨 있어 서버가 `STATS_KEY`(비밀값)로 읽는다. 키와 실패한 답은 응답이나 로그에 적지 않는다.
 */
import { viewer } from "@/lib/session";
import { parseStudynote } from "@/lib/studynote-stats";

export const dynamic = "force-dynamic";

const SOURCE = "https://jessi-studynote.vercel.app/api/stats";
const NO_STORE = { "cache-control": "private, no-store" };
const fail = (error: "nokey" | "key" | "down") => Response.json({ error }, { status: 503, headers: NO_STORE });

export async function GET() {
  const v = await viewer();
  if (!v?.isAdmin) return new Response(null, { status: 404, headers: NO_STORE });
  const key = process.env.STATS_KEY?.trim();
  if (!key) return fail("nokey");
  try {
    // 다른 주소로 넘기면 따라가지 않는다 — 키가 든 요청이라 정해 둔 주소에만 보낸다
    const r = await fetch(SOURCE, { headers: { authorization: `Bearer ${key}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (r.status === 401) return fail("key");
    const stats = r.ok ? parseStudynote(await r.json()) : null;
    return stats ? Response.json(stats, { headers: NO_STORE }) : fail("down");
  } catch {
    return fail("down");
  }
}
