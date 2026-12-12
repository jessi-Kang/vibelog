/**
 * 숨김·공개 바꾸기 — 관리자만 (components/visibility-toggle.tsx가 부른다).
 * 사이트 페이지는 미리 만들어 두므로 여기서 바로 바꿀 수 없다. visibility.yml을 띄워
 * content/visibility.json을 고쳐 커밋하게 하고, 그 커밋이 배포되면 반영된다 (lib/visibility.ts).
 * AI를 부르지 않는 워크플로라 비용이 들지 않는다.
 */
import { dispatch } from "@/lib/dispatch";
import { hasDb } from "@/lib/db";
import { sameOrigin, viewer } from "@/lib/session";
import { isVisibilityKind, validVisibilityId } from "@/lib/visibility";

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
  const res = await dispatch("visibility.yml", { kind: body.kind, id: body.id, state: body.hidden ? "hidden" : "public" });
  if (!res.ok) {
    console.warn(`[visibility] 워크플로를 띄우지 못했습니다 — ${res.status}`);
    return Response.json({ error: "dispatch" }, { status: 502, headers: { "cache-control": "private, no-store" } });
  }
  return Response.json({ ok: true }, { status: 202, headers: { "cache-control": "private, no-store" } });
}
