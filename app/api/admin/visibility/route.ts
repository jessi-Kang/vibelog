/**
 * 숨김·공개 바꾸기 — 관리자만 (components/visibility-toggle.tsx가 부른다).
 * 사이트 페이지는 미리 만들어 두므로 여기서 바로 바꿀 수 없다. visibility.yml을 띄워
 * content/visibility.json을 고쳐 커밋하게 하고, 그 커밋이 배포되면 반영된다 (lib/visibility.ts).
 * AI를 부르지 않는 워크플로라 비용이 들지 않는다.
 *
 * 쇼츠·채널 게시물·실험실 메모 하나는 Blob의 바로 반영 목록에도 먼저 적는다 — 방문자 브라우저가 그 목록으로
 * 그 자리에서 뺀다 (lib/live-visibility.ts). 문제가 생긴 게시물을 배포를 기다리지 않고 내리려는 것이다.
 */
import { dispatch } from "@/lib/dispatch";
import { hasDb } from "@/lib/db";
import { sameOrigin, viewer } from "@/lib/session";
import { isVisibilityKind, validVisibilityId } from "@/lib/visibility";
import { hasBlob } from "@/lib/channel-store";
import { writeLive } from "@/lib/live-visibility";
import type { ItemKind } from "@/lib/item-id";

const FAST: ReadonlySet<string> = new Set<ItemKind>(["short", "cpost", "lnote", "wlog"]);

export const dynamic = "force-dynamic";

const no = (status: number) => new Response(null, { status, headers: { "cache-control": "private, no-store" } });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return no(403);
  const v = hasDb() ? await viewer() : null;
  // 관리자가 아니면 이 주소가 있는지도 알리지 않는다 (app/api/private와 같다)
  if (!v?.isAdmin) return no(404);
  let body: { kind?: unknown; id?: unknown; hidden?: unknown };
  try {
    body = await req.json();
  } catch {
    return no(400);
  }
  if (!isVisibilityKind(body.kind) || !validVisibilityId(body.kind, body.id) || typeof body.hidden !== "boolean") return no(400);
  const state = body.hidden ? "hidden" : "public";
  let fast = false;
  if (FAST.has(body.kind) && hasBlob()) {
    try {
      await writeLive(body.kind as ItemKind, body.id, state);
      fast = true;
    } catch (err) {
      console.warn(`[visibility] 바로 반영 목록에 적지 못했습니다 — ${(err as Error).name}`);
    }
  }
  const res = await dispatch("visibility.yml", { kind: body.kind, id: body.id, state });
  if (!res.ok) console.warn(`[visibility] 워크플로를 띄우지 못했습니다 — ${res.status}`);
  // 바로 반영 목록에 적었으면 방문자 화면에서는 이미 빠진다 — 커밋이 실패해도 그 결과는 알린다
  if (!res.ok && !fast) return Response.json({ error: "dispatch" }, { status: 502, headers: { "cache-control": "private, no-store" } });
  return Response.json({ ok: true, fast, committed: res.ok }, { status: 202, headers: { "cache-control": "private, no-store" } });
}
