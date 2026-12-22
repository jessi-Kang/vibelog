/**
 * 받는 이벤트 이름 (12/19) — 브라우저(lib/track.ts)와 받는 라우트(app/api/track)가 같이 쓴다.
 * 목록에 없는 이름은 버린다. 새 이벤트를 심으면 여기 한 줄과 아래 설명을 더한다.
 */
export const EVENT_NAMES = [
  "session", // 방문의 첫 페이지 — ref(들어온 곳 도메인), utm_*, land(첫 주소), lang, device, w(화면 폭)
  "view", // 페이지 열기 — from(앞 페이지 주소, 사이트 안에서 옮겨 왔을 때)
  "leave", // 페이지를 떠남 — sec(화면을 보고 있던 초), depth(가장 깊이 내린 %)
  "depth", // 읽은 깊이 25·50·75·100% 지점을 처음 지날 때 — pct
  "imp", // 카드·링크 줄이 화면에 절반 넘게 1초 보였다 — at(자리), id(대상)
  "click", // 그 카드·링크를 눌렀다 — at, id, to(가는 주소)
  "out", // 다른 사이트로 나가는 링크 — host, at(자리가 있으면)
  "media_open", // 쇼츠·게시물·사진 팝업을 열었다 — kind(short·reel·image·youtube), id
  "media_progress", // 영상을 25·50·75·100%까지 봤다 — kind, id, pct
  "media_page", // 여러 장 게시물을 넘겼다 — id, page
  "share", // 공유 — kind(무엇), how(sheet·copy)
  "search_open", // 검색 팝업 열기
  "search_pick", // 검색 결과를 눌렀다 — kind(갈래), rank(몇 번째), qlen(검색어 글자 수)
  "lang", // 언어 바꾸기 — to
  "sort", // 정렬·거르기 바꾸기 — tab, value
  "term", // 용어 말풍선 열기 — term
  "commits", // 글 머리 커밋 수 말풍선 열기 — how(hover·tap)
  "sources", // 채널로그·랩로그의 소스 수 말풍선 열기·글 아래 소스 묶음 펼치기 — how(hover·tap·fold)
  "aside", // 프로젝트·채널·주제 페이지의 소개 카드 접기·펼치기 — to(close·open)
] as const;

export type EventName = (typeof EVENT_NAMES)[number];
