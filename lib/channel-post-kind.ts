/**
 * 채널 게시물의 형식 이름과 재생 방법 — 플랫폼마다 부르는 이름이 다르다. 인스타의 세로 영상은 릴스, 유튜브는
 * 쇼츠와 일반 영상이다. 형식 값(type)은 둘 다 reel·post로 받고(lib/channel-record.ts), 이름은 주소로 구분한다.
 * 브라우저와 서버가 같이 쓴다 (순수 함수).
 */
import { youtubeId } from "./channel-insights";
import type { ChannelPostRef } from "./content";

type Kindable = Pick<ChannelPostRef, "type" | "permalink" | "video">;

export const isYoutubePost = (p: Pick<ChannelPostRef, "permalink">) => Boolean(youtubeId(p.permalink));

/** 누르면 재생하는 게시물인가 — 영상 사본이 있거나 유튜브 영상 */
/** 유튜브 가로 영상인가 — 표지가 16:9라 3:4 칸에 넣으면 가운데만 남고 제목 글자가 잘린다 (12/20). 표지를 그리는 자리는 모두 이것으로 칸 비율을 고른다 */
export const isWidePost = (p: Pick<ChannelPostRef, "type" | "permalink">) => isYoutubePost(p) && p.type !== "reel";
export const isPlayable = (p: Kindable) => Boolean(p.video || isYoutubePost(p));

/** 재생하는 게시물의 형식 이름 — 릴스·쇼츠·영상 */
export function videoKindName(p: Kindable, en: boolean): string {
  if (isYoutubePost(p)) return p.type === "reel" ? (en ? "Short" : "쇼츠") : en ? "Video" : "영상";
  return en ? "Reel" : "릴스";
}

/** 재생 단추의 이름 — "#3 릴스 재생", "Play short #3" */
export function playLabel(p: Kindable, en: boolean, n?: number): string {
  const kind = videoKindName(p, en);
  const num = n === undefined ? "" : `#${n}`;
  return en ? `Play ${kind.toLowerCase()}${num ? ` ${num}` : ""}` : `${num ? `${num} ` : ""}${kind} 재생`;
}

/** 게시물이 있는 곳 이름 — 원래 게시물 링크에 쓴다 */
export const postPlatformName = (p: Pick<ChannelPostRef, "permalink">, en: boolean) => (isYoutubePost(p) ? (en ? "YouTube" : "유튜브") : en ? "Instagram" : "인스타그램");
