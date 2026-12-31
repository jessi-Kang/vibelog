/**
 * 글의 용어 설명 표시 — `[[용어|설명]]`.
 *
 * 괄호로 붙이던 용어 설명("빌드(배포 전에 코드를 묶는 단계)")이 문장 가운데를 끊어서,
 * 글 화면에서는 점선 밑줄만 긋고 누르면 단어 위에 말풍선으로 띄운다 (시안
 * docs/post-term-tooltip.html, 10/11). 괄호를 글자로 찾아내지 않는다 — 지난 글에는
 * "열었고(로그인 없이도 낼 수 있습니다)"처럼 용어 설명이 아닌 괄호가 많다. 그래서 글 모델이
 * 용어 설명만 이 표시로 쓰고, 화면은 이 표시만 말풍선으로 그린다.
 *
 * 요약과 설명(글 목록·RSS·링크 미리보기 카드·구조화 데이터·프로젝트 설명)은 `termsOnly`로 용어만 남긴다 —
 * 한 문장에 괄호 설명이 끼면 길어져 읽히지 않는다. 모델에 넘기는 재료(쇼츠 대본·삽화·읽기 검사)는
 * `plainTerms`로 괄호 표기로 되돌려 쓴다.
 */

import { stripPostLinks } from "./post-links";

/** 용어 40자, 설명 120자 안 — 줄바꿈·대괄호·세로선이 없는 것만 표시로 친다 */
export const TERM_RE = /\[\[([^\[\]|\n]{1,40})\|([^\[\]|\n]{1,120})\]\]/g;

/**
 * 형광펜 — 채널로그 "반응" 섹션의 판정 칠 `==잘된 문장==`(민트)·`!!빗나간 문장!!`(주황)과,
 * 글·리서치·메모·성과 탭 "다음에 할 것"의 읽을 곳 칠 `==…==`(민트 한 색, 12/16).
 * 안쪽 처음과 끝이 띄어쓰기가 아니어야 표시로 친다 — "대박!! 진짜!!" 같은 문장을 표시로 잘못 읽지 않게.
 * 그리는 자리(lib/remark-highlight.ts·components/highlight-text.tsx) 말고는 표시만 지운다.
 */
export const HIGHLIGHT_RE = /(==|!!)(\S(?:[^\n]{0,240}?\S)?)\1/g;

export function stripHighlights(s: string): string {
  return s.replace(HIGHLIGHT_RE, (_, _m: string, text: string) => text);
}

/**
 * 읽을 곳 칠(`==…==`)을 앞에서부터 `max`개만 남기고 나머지는 표시만 지운다 — 한 덩어리(섹션·메모·제안 한 줄)에
 * 칠이 여럿이면 어디를 읽을지 다시 흐려진다 (12/16). 반응 섹션의 판정 칠에는 쓰지 않는다.
 */
export function limitHighlights(s: string, max = 1): string {
  let n = 0;
  return s.replace(HIGHLIGHT_RE, (all, m: string, text: string) => (m !== "==" ? all : ++n <= max ? all : text));
}

/** 표시를 괄호 표기로 — 한국어 "빌드(배포 전…)", 영어 "build (the step…)" */
export function plainTerms(s: string): string {
  return stripHighlights(stripPostLinks(s)).replace(TERM_RE, (_, term: string, note: string) => {
    const t = term.trim();
    const n = note.trim();
    // 영어 단어 뒤에 영어 설명이면 띄어 쓴다. 한국어는 붙여 쓴다
    const space = /[A-Za-z0-9]$/.test(t) && /^[A-Za-z]/.test(n) ? " " : "";
    return `${t}${space}(${n})`;
  });
}

/** 표시를 지우고 용어만 남긴다 — 제목, 요약, 설명처럼 짧게 읽히는 자리 */
export function termsOnly(s: string): string {
  return stripHighlights(stripPostLinks(s)).replace(TERM_RE, (_, term: string) => term.trim());
}

/**
 * 같은 용어는 글에서 처음 한 번만 표시한다 — 두 번째부터는 용어만 남긴다.
 * 섹션과 문단을 나눠 그리기 전에 글 전체에 한 번 돌린다.
 */
export function firstTermsOnly(s: string): string {
  const seen = new Set<string>();
  return s.replace(TERM_RE, (m, term: string) => {
    const k = term.trim().toLowerCase();
    if (seen.has(k)) return term.trim();
    seen.add(k);
    return m;
  });
}

export type TermPart = string | { term: string; note: string };

/** 글자 하나를 일반 글자와 표시로 나눈다 */
export function splitTerms(s: string): TermPart[] {
  const out: TermPart[] = [];
  let last = 0;
  for (const m of s.matchAll(TERM_RE)) {
    if (m.index! > last) out.push(s.slice(last, m.index));
    out.push({ term: m[1].trim(), note: m[2].trim() });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
