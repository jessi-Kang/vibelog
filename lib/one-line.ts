/**
 * 글 제목 아래 설명 상자에 두는 한 줄 (12/24) — 폰(320px)에서도 줄이 넘어가지 않는 길이로 따로 쓴다.
 * 설명의 첫 문장을 그대로 두면 폰에서 끝 단어 하나만 둘째 줄로 떨어졌고, 말줄임으로 자르면 무엇인지 알 수 없었다.
 * content/one-lines.json에 있다. `of`는 이 한 줄을 쓸 때의 설명 첫 문장 — 설명이 바뀌면 옛 한 줄을 쓰지 않는다.
 * 숨긴 프로젝트도 들어 있으니 브라우저로 내려가는 파일에서 import하지 않는다.
 */
import lines from "../content/one-lines.json";
import { firstSentence } from "./project-name";

/** 320px 화면의 상자 폭에 드는 글자 수 */
export const ONE_LINE_MAX = { ko: 21, en: 34 };

export interface OneLine {
  of: string;
  ko: string;
  en: string;
}

export function oneLineOf(slug: string, about: string | undefined): { ko: string; en: string } | undefined {
  const l = (lines as Record<string, OneLine>)[slug];
  return l && about && l.of === firstSentence(about) ? { ko: l.ko, en: l.en } : undefined;
}
