/**
 * 디자인 가이드 탭의 그림 (12/20) — 비공개 레포의 갤러리 그림을 토큰으로 받아 넘긴다 (lib/design-docs.ts).
 * 주소에 그 파일의 해시(`v`)가 붙어 있어 CDN이 한 번 받은 그림을 1년 동안 다시 묻지 않는다.
 * 정해 둔 폴더의 png·jpg 밖은 거절한다 — 이 라우트로 레포의 다른 파일을 읽을 수 없게.
 */
import sharp from "sharp";
import { allowedImagePath, fetchImage, FIGURE_WIDTHS } from "@/lib/design-docs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const p = url.searchParams.get("p") ?? "";
  if (!allowedImagePath(p)) return new Response("not found", { status: 404 });
  // 줄인 사본 (12/21) — 본문 그림 원본은 가로 2,400–3,400px에 장당 300–800KB라, 칸 폭과 그 2배 화면에 맞춘 webp를 보낸다.
  // 폭은 정해 둔 값만 받는다 — 아무 폭이나 받으면 같은 그림을 폭마다 새로 줄이게 된다
  const w = Number(url.searchParams.get("w") ?? 0);
  if (w && !(FIGURE_WIDTHS as readonly number[]).includes(w)) return new Response("not found", { status: 404 });
  const res = await fetchImage(p).catch(() => undefined);
  if (!res?.ok) return new Response("not found", { status: 404 });
  const cache = url.searchParams.get("v") ? "public, max-age=31536000, immutable" : "public, max-age=600, s-maxage=600";
  if (w) {
    const out = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize({ width: w, withoutEnlargement: true })
      // 색 글자가 번지지 않게 색 정보를 줄이지 않는 쪽(smartSubsample)으로, 품질 90 — 82일 때 작은 글자 둘레가 뭉개졌다 (12/21)
      .webp({ quality: 90, smartSubsample: true, effort: 5 })
      .toBuffer()
      .catch(() => undefined);
    if (!out) return new Response("not found", { status: 404 });
    return new Response(new Uint8Array(out), { headers: { "content-type": "image/webp", "cache-control": cache, "x-content-type-options": "nosniff" } });
  }
  const type = /\.png$/i.test(p) ? "image/png" : "image/jpeg";
  return new Response(res.body, {
    headers: {
      "content-type": type,
      "cache-control": cache,
      "x-content-type-options": "nosniff",
    },
  });
}
