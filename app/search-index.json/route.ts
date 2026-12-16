/** 사이트 전체 검색의 색인 — 빌드 때 한 번 만든다 (lib/search-index.ts). 공개된 것만 든다 */
import { buildSearchIndex, liveChannels } from "@/lib/search-index";

export const dynamic = "force-static";

export function GET() {
  return Response.json({ v: 1, docs: buildSearchIndex(), live: liveChannels() });
}
