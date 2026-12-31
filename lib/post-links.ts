/**
 * 글에서 다른 글을 언급한 자리의 링크 — `[12/24 글](post:duskgate/2026-12-24)` (12/31).
 *
 * 글 파일에는 주소 대신 `레포/날짜`를 적는다. 화면에 낼 때 lib/content.ts가 그 글이 방문자에게 공개된
 * 글이면 `/p/<id>`로 바꾸고, 숨겼거나 없는 글이면 글자만 남긴다 — 공개 여부는 나중에도 바뀌므로 글을 쓸 때
 * 정하지 않는다. 링크를 못 거는 자리(요약, 검색, 대본, 읽기 검사)는 plainTerms가 글자만 남긴다.
 * 순수 함수만 둔다 — 브라우저와 스크립트가 같이 쓴다.
 */
export const POST_LINK_RE = /\[([^\[\]\n]{1,80})\]\(post:([\w.-]+\/\d{4}-\d{2}-\d{2})\)/g;

/** `레포/날짜`를 주소로 바꾼다. href가 없다고 하면 글자만 남긴다 */
export function resolvePostLinks(s: string, href: (key: string) => string | undefined): string {
  return s.replace(POST_LINK_RE, (_, text: string, key: string) => {
    const to = href(key);
    return to ? `[${text}](${to})` : text;
  });
}

/** 글자만 남긴다 — 주소로 바꾸기 전과 바꾼 뒤의 꼴을 모두 지운다 */
export function stripPostLinks(s: string): string {
  return s.replace(/\[([^\[\]\n]{1,80})\]\((?:post:[\w./-]+|\/p\/[a-z0-9]+)\)/g, "$1");
}
