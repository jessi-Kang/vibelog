/**
 * 바로 반영하는 숨김 목록 (GET) — 방문자 브라우저가 받아 쇼츠·채널 게시물·실험실 메모를 그 자리에서 뺀다
 * (lib/live-visibility.ts, components/live-hidden.tsx). 미리 만든 페이지는 배포가 끝나야 바뀌어서다.
 *
 * 숨긴 프로젝트·채널·주제의 것은 내보내지 않는다 — 그 페이지는 방문자에게 이미 없고, 주소에 레포 이름이 든다.
 * CDN에 10초만 둔다: 누른 뒤 20초쯤 안에 방문자 화면에서 빠지고, 방문마다 Blob을 읽지는 않는다.
 */
import { hasBlob } from "@/lib/channel-store";
import { isHiddenProject } from "@/lib/hidden-projects";
import { hiddenIds, readLive } from "@/lib/live-visibility";
import { isHiddenChannel, isHiddenLabTopic } from "@/lib/visibility";

export const dynamic = "force-dynamic";

const CACHE = "public, s-maxage=10, stale-while-revalidate=10";
const EMPTY = { short: [], cpost: [], lnote: [], wlog: [] };

export async function GET() {
  if (!hasBlob()) return Response.json(EMPTY, { headers: { "cache-control": CACHE } });
  try {
    const ids = hiddenIds(await readLive());
    const owner = (id: string) => id.split("/")[0];
    return Response.json(
      {
        short: ids.short.filter((id) => !isHiddenProject(owner(id))),
        cpost: ids.cpost.filter((id) => !isHiddenChannel(owner(id))),
        lnote: ids.lnote.filter((id) => !isHiddenLabTopic(owner(id))),
        wlog: ids.wlog.filter((id) => !isHiddenChannel(owner(id))),
      },
      { headers: { "cache-control": CACHE } },
    );
  } catch (err) {
    console.warn(`[visibility-live] 읽기 실패 — ${(err as Error).name}`);
    return Response.json(EMPTY, { status: 502, headers: { "cache-control": "public, s-maxage=5" } });
  }
}
