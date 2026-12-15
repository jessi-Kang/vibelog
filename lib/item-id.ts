/**
 * 하나씩 숨기는 것(쇼츠·채널 게시물·실험실 메모)의 주소 — 브라우저와 서버가 같이 쓴다 (lib/visibility.ts의 모양과 같다).
 * 숨김 설정 파일을 읽지 않으므로 브라우저로 내려가도 된다.
 */
import { shortcode } from "./channel-insights";

export type ItemKind = "short" | "cpost" | "lnote" | "wlog";

export const shortId = (s: { repo: string; date: string }) => `${s.repo}/${s.date}`;

/** 게시물 코드가 없으면(주소를 못 받은 게시물) 숨길 수 없다 */
export function cpostId(slug: string, permalink: unknown): string | undefined {
  const code = shortcode(permalink);
  return code ? `${slug}/${code}` : undefined;
}

/** 메모 id가 없으면(12/13 전에 쓴 글의 메모) 숨길 수 없다 */
export const lnoteId = (topic: string, id: string | undefined) => (id ? `${topic}/${id}` : undefined);
