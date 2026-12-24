/**
 * 유튜브 기록 채우기 — 받는 라우트(app/api/channel)가 저장 전에 부른다. 서버에서만 쓴다.
 * Zapier의 유튜브 단계는 영상 주소·제목·설명만 주고 표지 그림과 쇼츠인지를 주지 않는 일이 많다.
 * 보낸 쪽에 칸을 더하게 하지 않고 영상 id로 여기서 채운다 — 유튜브 표지 주소는 id로 정해져 있고,
 * 쇼츠인지는 /shorts/<id> 주소가 그대로 열리는지(일반 영상은 /watch로 옮겨 간다)로 안다.
 */
import { youtubeId } from "./channel-insights";
import type { ChannelRecord } from "./channel-record";

export async function isShort(id: string): Promise<boolean> {
  return (await shortAnswer(id)) ?? false;
}

/** 쇼츠면 true, 일반 영상이면(/watch로 옮겨 가면) false, 묻지 못했으면 null */
export async function shortAnswer(id: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${id}`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(6_000) });
    if (res.status === 200) return true;
    if (res.status >= 300 && res.status < 400) return false;
  } catch {
    // 못 물었으면 보낸 쪽 값을 쓴다
  }
  return null;
}

export async function fillYoutubeRecord(r: ChannelRecord): Promise<ChannelRecord> {
  const id = r.platform === "youtube" ? youtubeId(r.permalink) : undefined;
  if (!id) return r;
  const images = r.images.length ? r.images : [`https://i.ytimg.com/vi/${id}/hqdefault.jpg`];
  // 유튜브에 물은 답이 보낸 쪽 값보다 앞선다 — 12/20 9분짜리 가로 영상이 mediaType reel로 와서 쇼츠로 표시됐다.
  // 물어보지 못했으면 보낸 쪽 값, 그것도 없으면 일반 영상으로 둔다 — 형식이 틀려도 재생은 같은 재생기로 된다
  const answer = await shortAnswer(id);
  const mediaType = answer === null ? (r.mediaType ?? "post") : answer ? "reel" : "post";
  // 유튜브 영상은 사본을 뜨지 않는다 — 팝업이 유튜브 재생기를 띄운다 (components/lightbox.tsx)
  const rest = { ...r };
  delete rest.video;
  return { ...rest, images, mediaType };
}

/**
 * 쇼츠 표지의 가운데 9:16만 남긴다. 유튜브는 세로 표지를 가로 그림 가운데에 놓고 양옆을 어두운 확대 그림으로 채운다.
 * 이미 세로인 그림은 그대로 돌려주고, 자르지 못해도 원본을 돌려준다 — 매시간 scripts/youtube-cover.ts가 다시 뜬다
 */
export async function cropVertical(buf: Buffer): Promise<Buffer> {
  try {
    const sharp = (await import("sharp")).default;
    const img = sharp(buf);
    const { width = 0, height = 0 } = await img.metadata();
    const w = Math.round((height * 9) / 16);
    if (!width || !height || w >= width) return buf;
    return await img.extract({ left: Math.round((width - w) / 2), top: 0, width: w, height }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    return buf;
  }
}
