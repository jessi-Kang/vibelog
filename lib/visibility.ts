/**
 * 관리자가 사이트에서 바꾼 숨김·공개 — content/visibility.json (12/12).
 *
 * 글·프로젝트·채널 페이지에 관리자로 로그인하면 "숨기기"·"공개하기" 버튼이 보이고
 * (components/visibility-toggle.tsx), 누르면 /api/admin/visibility가 visibility.yml을 띄워 이 파일을
 * 고쳐 커밋한다. 커밋이 배포되면 반영된다 — 방문자 화면은 미리 만들어 두는 페이지라 바꾸려면 다시
 * 빌드해야 한다. 레포 topic을 달거나 lib/channels.ts를 고치러 가지 않아도 된다.
 *
 * 여기 적힌 값이 기본값보다 앞선다. 기본값은 대상마다 다르다:
 * - project: 레포 topic `vibelog-hidden`이 있으면 숨김 (lib/hidden-projects.ts)
 * - channel: lib/channels.ts `PUBLIC_CHANNELS`에 없으면 숨김
 * - lab: 공개 (실험실 주제 — 숨긴 적 없으면 보인다)
 * - post: 공개 (프로젝트·채널이 숨김이면 그 글도 숨김)
 *
 * - short·cpost·lnote: 공개 (쇼츠 하나·채널 게시물 하나·실험실 메모 하나)
 * - research: 공개 예약을 따른다 (실험실 리서치 하나 — 공개된 랩로그가 쓰면 공개)
 *
 * 쇼츠·게시물·메모 하나는 문제가 생겼을 때 바로 내리려고 둔다 (12/13). 이 셋은 커밋·배포를 기다리지 않는다 —
 * 누르면 Blob의 목록(lib/live-visibility.ts)에 먼저 적고, 방문자 브라우저가 그 목록을 받아 그 자리에서 뺀다
 * (components/live-hidden.tsx). 커밋은 그대로 따라가서, 배포가 끝나면 미리 만든 페이지에서도 빠진다.
 *
 * 새 대상(예: 실험실 기록)은 `VISIBILITY_KINDS`에 이름과 주소 모양을 더하고, 그 목록을 그리는
 * 자리에서 `overrideOf`로 거르면 버튼·API·워크플로는 그대로 쓴다.
 *
 * 이 파일은 서버·파이프라인에서만 쓴다 — 숨긴 프로젝트의 레포 이름이 들어 있어 브라우저로
 * 내려가면 안 된다 (lib/channels.ts는 브라우저로 내려가므로 isHiddenChannel을 여기로 옮겼다).
 */
import data from "../content/visibility.json";
import { PUBLIC_CHANNELS } from "./channels";

export type Visibility = "hidden" | "public";

/** 대상 이름 → 주소 모양. 워크플로 입력도 이 모양만 받는다 (scripts/visibility.ts) */
export const VISIBILITY_KINDS = {
  project: /^[A-Za-z0-9._-]{1,100}$/,
  channel: /^[A-Za-z0-9._-]{1,100}$/,
  /** 실험실 주제 (content/lab.json의 slug) */
  lab: /^[a-z0-9-]{1,100}$/,
  /** 글은 `레포/날짜` (채널로그는 `채널/날짜`) */
  post: /^[A-Za-z0-9._-]{1,100}\/\d{4}-\d{2}-\d{2}$/,
  /** 쇼츠 하나 — 글과 같은 `레포/날짜`. 글은 그대로 두고 쇼츠만 뺀다 */
  short: /^[A-Za-z0-9._-]{1,100}\/\d{4}-\d{2}-\d{2}$/,
  /** 채널 게시물 하나 — `채널/게시물 코드` (인스타 주소의 /reel/<코드>/) */
  cpost: /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9_-]{1,64}$/,
  /** 실험실 메모 하나 — `주제/메모 id` (content/lab-notes/<주제>.json의 id) */
  lnote: /^[a-z0-9-]{1,100}\/[A-Za-z0-9._-]{1,100}$/,
  /** 실험실 리서치 하나 — `주제/리서치 id` (12/15). 공개 예약과 상관없이 관리자가 공개·숨김을 정한다 */
  research: /^[a-z0-9-]{1,100}\/r-[a-z0-9-]{1,80}$/,
  /** 작업 기록 하나 — `채널/기록 열쇠` (12/16, lib/worklog.ts). 채널 게시물처럼 바로 반영 목록에도 적는다 */
  wlog: /^[a-z0-9-]{1,100}\/[a-z0-9]{6,40}$/,
  /** 채널의 디자인 가이드 탭 — 채널 slug (12/20, lib/design-docs.ts) */
  design: /^[A-Za-z0-9._-]{1,100}$/,
} as const;
export type VisibilityKind = keyof typeof VISIBILITY_KINDS;

export type VisibilityFile = Partial<Record<VisibilityKind, Record<string, Visibility>>>;

const FILE = data as VisibilityFile;

export function isVisibilityKind(k: unknown): k is VisibilityKind {
  return typeof k === "string" && Object.hasOwn(VISIBILITY_KINDS, k);
}

export function validVisibilityId(kind: VisibilityKind, id: unknown): id is string {
  return typeof id === "string" && VISIBILITY_KINDS[kind].test(id);
}

/** 관리자가 정한 값 — 정한 적 없으면 undefined (기본값을 따른다) */
export function overrideOf(kind: VisibilityKind, id: string, file: VisibilityFile = FILE): Visibility | undefined {
  const v = file[kind]?.[id];
  return v === "hidden" || v === "public" ? v : undefined;
}

export function isHiddenChannel(slug: string): boolean {
  const o = overrideOf("channel", slug);
  return o ? o === "hidden" : !PUBLIC_CHANNELS.has(slug);
}

/** 작업 기록 하나만 숨겼나 — 채널째 숨김은 따로 본다 */
export function isHiddenWorklog(parent: string, key: string): boolean {
  return overrideOf("wlog", `${parent}/${key}`) === "hidden";
}

/** 채널의 디자인 가이드 탭을 숨겼나 — 정한 적 없으면 공개 */
export function isHiddenDesign(slug: string): boolean {
  return overrideOf("design", slug) === "hidden";
}

export function isHiddenLabTopic(slug: string): boolean {
  return overrideOf("lab", slug) === "hidden";
}

/** 글 하나만 숨겼나 — 프로젝트·채널 숨김은 따로 본다 */
export function isHiddenPost(repo: string, date: string): boolean {
  return overrideOf("post", `${repo}/${date}`) === "hidden";
}

/** 쇼츠만 숨겼나 — 글 하나를 숨기면 그 글의 쇼츠도 같이 빠진다 (getShorts) */
export function isHiddenShort(repo: string, date: string): boolean {
  return overrideOf("short", `${repo}/${date}`) === "hidden";
}

/** 채널 게시물 하나를 숨겼나 — 게시물 코드로 */
export function isHiddenChannelPost(slug: string, code: string | undefined): boolean {
  return Boolean(code) && overrideOf("cpost", `${slug}/${code}`) === "hidden";
}

/** 실험실 메모 하나를 숨겼나 — 메모 id로 (남긴 시각은 겹칠 수 있다) */
export function isHiddenResearch(topic: string, id: string): boolean {
  return overrideOf("research", `${topic}/${id}`) === "hidden";
}

export function isHiddenLabNote(topic: string, id: string | undefined): boolean {
  return Boolean(id) && overrideOf("lnote", `${topic}/${id}`) === "hidden";
}
