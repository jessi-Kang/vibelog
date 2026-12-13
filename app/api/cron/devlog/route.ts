/**
 * 밤 회차를 띄운다. 시각은 vercel.json의 crons가 쥔다 (새벽 4시 KST 정시 +
 * 백업 세 번, 12/14 전에는 23:00). `guard: true`로 넣으므로 먼저 돈 회차가 이미 발행했으면
 * 워크플로가 조용히 끝난다 — 이중 발행·TTS 중복 비용이 없다.
 */
import { dispatch, guardCron } from "@/lib/dispatch";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const blocked = guardCron(req);
  if (blocked) return blocked;
  return dispatch("devlog.yml", { guard: "true" });
}
