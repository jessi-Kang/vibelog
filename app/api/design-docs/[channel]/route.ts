/**
 * 디자인 가이드 문서 (12/20) — 채널 페이지의 다른 탭에서 디자인 가이드 탭을 열 때 브라우저가 받는다.
 * 서버가 비공개 레포에서 읽은 것을 10분 캐시한다 (lib/design-docs.ts). 숨긴 탭은 관리자에게만 준다.
 */
import { getDesignDocs, hasDesignDocs } from "@/lib/design-docs";
import { isHiddenChannel, isHiddenDesign } from "@/lib/visibility";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";


export async function GET(_req: Request, { params }: { params: Promise<{ channel: string }> }) {
  const { channel } = await params;
  if (!hasDesignDocs(channel)) return new Response("not found", { status: 404 });
  const closed = isHiddenChannel(channel) || isHiddenDesign(channel);
  if (closed) {
    const v = hasDb() ? await viewer() : null;
    if (!v?.isAdmin) return new Response("not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  }
  const docs = await getDesignDocs(channel);
  if (!docs) return new Response("unavailable", { status: 503 });
  return Response.json(docs, {
    headers: { "cache-control": closed ? "private, no-store" : "public, s-maxage=600, stale-while-revalidate=3600" },
  });
}
