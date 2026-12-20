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

/**
 * 작업 기록 종류 — 시간 옆 뱃지 (12/16, 시안 /channel-log/worklog-type-mock B안 옅은 판). 색은 글 아래 git log의 커밋 타입과 같다:
 * 고침은 fix처럼 주황, 새로 만듦은 feat처럼 민트, 검사·절차는 회색. 보내는 쪽이 `type`으로 고르고, 받는 주소가 없거나 모르는 값이면 거절한다.
 */
export const WORKLOG_TYPES = ["fix", "check", "flow", "feat"] as const;
export type WorklogType = (typeof WORKLOG_TYPES)[number];
/**
 * 작업 기록에 그림을 넣지 않아도 되는 까닭 (12/21) — 고친 것 대부분이 화면이라 그림이 빠진 기록이 화면 일을 설명하지 못했다
 * (12/15–12/19 화면을 고친 기록 9건이 그림 없이 들어왔다). 받는 주소는 그림이 없으면 이 셋 중 하나를 `noImage`로 받아야 저장한다:
 * sound 소리만 바뀜, code 화면에 보이지 않는 코드·검사, process 만들고 올리는 순서·예약
 */
export const WORKLOG_NO_IMAGE = ["sound", "code", "process"] as const;
export const isWorklogNoImage = (v: unknown) => typeof v === "string" && (WORKLOG_NO_IMAGE as readonly string[]).includes(v);
export const isWorklogType = (v: unknown): v is WorklogType => typeof v === "string" && (WORKLOG_TYPES as readonly string[]).includes(v);
export const WORKLOG_TYPE_LABEL: Record<WorklogType, { ko: string; en: string }> = {
  fix: { ko: "고침", en: "Fix" },
  check: { ko: "검사", en: "Check" },
  flow: { ko: "절차", en: "Process" },
  feat: { ko: "새로 만듦", en: "New" },
};

export interface WorklogItem {
  /** 받은 기록의 열쇠 (lib/channel-record.ts recordKey) — 숨김·공유 주소에 쓴다 */
  key: string;
  /** 일을 한 시각 (ISO) */
  at: string;
  /** 기록 종류 — 시간 옆 뱃지. 종류를 받기 전에 들어온 기록은 없을 수 있다 */
  type?: WorklogType;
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
