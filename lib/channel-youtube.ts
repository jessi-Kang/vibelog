/**
 * 유튜브 기록 채우기 — 받는 라우트(app/api/channel)가 저장 전에 부른다. 서버에서만 쓴다.
 * Zapier의 유튜브 단계는 영상 주소·제목·설명만 주고 표지 그림과 쇼츠인지를 주지 않는 일이 많다.
 * 보낸 쪽에 칸을 더하게 하지 않고 영상 id로 여기서 채운다 — 유튜브 표지 주소는 id로 정해져 있고,
 * 쇼츠인지는 /shorts/<id> 주소가 그대로 열리는지(일반 영상은 /watch로 옮겨 간다)로 안다.
 */
import { youtubeId } from "./channel-insights";
import type { ChannelRecord } from "./channel-record";

export async function isShort(id: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${id}`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(6_000) });
    if (res.status === 200) return true;
  } catch {
    // 못 물었으면 일반 영상으로 친다
  }
  return false;
}

export async function fillYoutubeRecord(r: ChannelRecord): Promise<ChannelRecord> {
  const id = r.platform === "youtube" ? youtubeId(r.permalink) : undefined;
  if (!id) return r;
  const images = r.images.length ? r.images : [`https://i.ytimg.com/vi/${id}/hqdefault.jpg`];
  // 물어보지 못했으면 일반 영상으로 둔다 — 형식이 틀려도 재생은 같은 재생기로 된다
  const mediaType = r.mediaType ?? ((await isShort(id)) ? "reel" : "post");
  // 유튜브 영상은 사본을 뜨지 않는다 — 팝업이 유튜브 재생기를 띄운다 (components/lightbox.tsx)
  const rest = { ...r };
  delete rest.video;
  return { ...rest, images, mediaType };
}
