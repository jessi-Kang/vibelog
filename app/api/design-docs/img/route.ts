/**
 * 디자인 가이드 탭의 그림 (12/20) — 비공개 레포의 갤러리 그림을 토큰으로 받아 넘긴다 (lib/design-docs.ts).
 * 주소에 그 파일의 해시(`v`)가 붙어 있어 CDN이 한 번 받은 그림을 1년 동안 다시 묻지 않는다.
 * 정해 둔 폴더의 png·jpg 밖은 거절한다 — 이 라우트로 레포의 다른 파일을 읽을 수 없게.
 */
import { allowedImagePath, fetchImage } from "@/lib/design-docs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const p = url.searchParams.get("p") ?? "";
  if (!allowedImagePath(p)) return new Response("not found", { status: 404 });
  const res = await fetchImage(p).catch(() => undefined);
  if (!res?.ok) return new Response("not found", { status: 404 });
  const type = /\.png$/i.test(p) ? "image/png" : "image/jpeg";
  return new Response(res.body, {
    headers: {
      "content-type": type,
      "cache-control": url.searchParams.get("v") ? "public, max-age=31536000, immutable" : "public, max-age=600, s-maxage=600",
      "x-content-type-options": "nosniff",
    },
  });
}
