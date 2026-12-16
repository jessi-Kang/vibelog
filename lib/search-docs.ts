/**
 * 검색 색인 한 줄의 꼴과, 서버(빌드 때 색인)·브라우저(글이 되기 전 게시물·작업 기록)가 같이 쓰는 변환 (12/16).
 * 브라우저로 내려가므로 파일·숨김 설정을 읽는 모듈을 가져오지 않는다.
 */
import type { ChannelPostRef } from "./content";
import { cpostId } from "./item-id";
import { shortcode } from "./channel-insights";
import { captionTitle } from "./caption-title";
import { wlogId, type WorklogItem } from "./worklog";

export type SearchKind = "devlog" | "channellog" | "lablog" | "short" | "cpost" | "note" | "research" | "wlog" | "project" | "channel" | "topic";

/** 색인 한 줄 — 키를 짧게 둔다(파일 크기). 영어 칸은 한국어와 다를 때만 */
export interface SearchDoc {
  k: SearchKind;
  /** 바로 반영 숨김(components/live-hidden.tsx)과 맞출 id — 쇼츠·게시물·메모·작업 기록만 */
  id?: string;
  u: string;
  /** 날짜 YYYY-MM-DD — 같은 점수면 최근 것부터 */
  d?: string;
  t: string;
  te?: string;
  /** 요약·설명 */
  s?: string;
  se?: string;
  /** 본문 — 마크다운 표시를 걷어낸 글자 */
  b?: string;
  be?: string;
  /** 어디서 나온 것인가 — 프로젝트·채널·주제 이름 */
  src?: string;
  srcE?: string;
  /** 작은 표지 그림 — 이 사이트·Blob 주소만 */
  img?: string;
  /** 관리자 색인에서만 — 방문자에게 숨긴 것 */
  h?: 1;
}

/** 글이 되기 전 게시물·작업 기록을 받아 올 공개 채널 — 색인 파일에 같이 싣는다 */
export interface LiveChannel {
  s: string;
  n: string;
  ne?: string;
  /** 작업 기록 탭이 있는 채널 */
  w?: 1;
}

export const diff = (ko: string | undefined, en: string | undefined) => (en && en !== ko ? en : undefined);
export const kst = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? undefined : new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
};

export function compact(d: SearchDoc): SearchDoc {
  for (const key of Object.keys(d) as (keyof SearchDoc)[]) if (d[key] === undefined || d[key] === "") delete d[key];
  return d;
}

type Name = { ko: string; en?: string };

export function cpostDoc(slug: string, p: ChannelPostRef, n: Name): SearchDoc | undefined {
  const code = shortcode(p.permalink);
  if (!code) return undefined;
  return compact({
    k: "cpost",
    id: cpostId(slug, p.permalink),
    u: `/channels/${slug}?tab=posts&open=${encodeURIComponent(code)}`,
    d: kst(p.postedAt),
    t: captionTitle(p.caption) || p.caption,
    te: diff(p.caption, p.captionEn),
    b: p.caption,
    src: n.ko,
    srcE: diff(n.ko, n.en),
    img: p.image,
  });
}

export function wlogDoc(slug: string, w: WorklogItem, n: Name): SearchDoc {
  return compact({
    k: "wlog",
    id: wlogId(slug, w.key),
    u: `/channels/${slug}?tab=worklog&open=${encodeURIComponent(w.key)}`,
    d: kst(w.at),
    t: w.text.split("\n")[0].slice(0, 120),
    te: w.textEn && w.textEn.split("\n")[0].slice(0, 160),
    b: [w.text, w.why].filter(Boolean).join(" "),
    be: [w.textEn, w.whyEn].filter(Boolean).join(" ") || undefined,
    src: n.ko,
    srcE: diff(n.ko, n.en),
    img: w.images?.[0],
  });
}
