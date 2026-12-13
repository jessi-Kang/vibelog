/** 영어 공유 주소의 카드 그림 (app/s/en) — 원래 페이지의 카드와 같은 판(lib/og.tsx)에 영어 글자를 넣는다 */
import { enCard } from "@/lib/share-en";
import { ogCard } from "@/lib/og";

export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const segs = ((await params).path ?? []).map((s) => decodeURIComponent(s));
  const card = enCard(segs);
  if (!card) return new Response("Not found", { status: 404 });
  const img = await ogCard(card.card);
  // 같은 주소는 같은 그림이다 — 미리보기 읽는 쪽이 여러 번 와도 그리기는 하루 한 번
  img.headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return img;
}
