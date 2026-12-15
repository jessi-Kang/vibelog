/**
 * 작업 기록 — 채널 콘텐츠를 만들며 한 일(고친 것·정한 것과 그 전후 캡처). 게시물이 아니라 데브로그의 커밋 같은 원료다 (12/16).
 * 보내는 쪽은 채널 이름 끝에 `-worklog`를 붙여 같은 받는 주소(/api/channel)로 보낸다 — `jessi-studynote-worklog`의 기록은
 * `jessi-studynote` 채널 페이지의 "작업 기록" 탭에 모이고, 그 채널의 채널로그가 글을 쓸 때 만든 과정의 재료로 들어간다.
 * 작업 기록 채널은 따로 채널 카드·페이지를 두지 않는다 (lib/channels.ts allChannels).
 *
 * 처음엔 작업 기록을 별도 채널로 받아 게시물처럼 세었고, 기록 4개로 "인스타그램에 게시물 4개를 올렸습니다"로 시작하는 글이 나갔다.
 * 이 파일은 브라우저로도 내려간다 — 타입과 순수 함수만 둔다.
 */
export const WORKLOG_SUFFIX = "-worklog";

export const isWorklogChannel = (slug: string) => slug.endsWith(WORKLOG_SUFFIX);
export const worklogSlug = (parent: string) => `${parent}${WORKLOG_SUFFIX}`;
/** 작업 기록 채널이 기록을 모으는 채널 — 작업 기록 채널이 아니면 undefined */
export const worklogParent = (slug: string) => (isWorklogChannel(slug) ? slug.slice(0, -WORKLOG_SUFFIX.length) : undefined);

export interface WorklogItem {
  /** 받은 기록의 열쇠 (lib/channel-record.ts recordKey) — 숨김·공유 주소에 쓴다 */
  key: string;
  /** 일을 한 시각 (ISO) */
  at: string;
  /** 무슨 일이 있었나 — 보낸 기록의 caption */
  text: string;
  textEn?: string;
  /** 그래서 무엇을 정했나 — 보낸 기록의 intent */
  why?: string;
  whyEn?: string;
  /** 전후 캡처 — 우리 Blob 사본만 */
  images?: string[];
  /** 이 기록을 재료로 쓴 채널로그의 날짜 — 아직 글에 들어가지 않았으면 없다 */
  logDate?: string;
  /** 관리자 화면에서만 — 하나씩 숨긴 기록 */
  hidden?: boolean;
}

/** 하나씩 숨기는 주소 — `채널/기록 열쇠` (lib/visibility.ts wlog) */
export const wlogId = (parent: string, key: string) => `${parent}/${key}`;

export const WORKLOG_KEY = /^[a-z0-9]{6,40}$/;
