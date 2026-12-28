"use client";
// 일본어가 섞인 짧은 글(게시물 캡션 제목)을 말 덩어리 단위로만 줄바꿈한다 (12/16).
//
// 일본어는 띄어쓰기가 없어 글자 단위로 끊어 두면 "聞かれ / たら"처럼 단어 끝 한두 글자만 다음 줄로 떨어졌다.
// 단어 경계(Intl.Segmenter)로 나누고, 히라가나만으로 된 조각(조사·어미)과 닫는 괄호·문장부호는 앞 조각에,
// 여는 괄호는 뒤 조각에 붙여 덩어리를 만든 뒤 덩어리 사이에만 줄바꿈 자리(<wbr>)를 둔다.
// 칸은 keep-all이라 그 자리와 띄어쓰기에서만 꺾이고, 덩어리 하나가 칸보다 길 때만 글자 단위로 넘어간다.

import { useEffect, useState } from "react";

const HIRA = /^[぀-ゟー]+$/u;
const CLOSE = /^[」』）)\]］】、。，,．.？?！!…ー〜~・:：]+$/u;
const OPEN = /[「『（(\[［【“"]$/u;

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("ja", { granularity: "word" }) : null;

/** 줄바꿈 해도 되는 덩어리로 나눈다 — 이어 붙이면 원래 글과 같다 */
export function phrases(text: string): string[] {
  if (!segmenter) return [text];
  const out: string[] = [];
  let carry = "";
  for (const { segment } of segmenter.segment(text)) {
    const s = carry + segment;
    carry = "";
    if (OPEN.test(s) && !/\s/.test(s)) {
      carry = s;
      continue;
    }
    const last = out.length - 1;
    if (last >= 0 && !/\s$/.test(out[last]) && (HIRA.test(segment) || CLOSE.test(segment))) out[last] += s;
    else out.push(s);
  }
  if (carry) out.push(carry);
  return out;
}

export function PhraseText({ text }: { text: string }) {
  // 서버와 브라우저의 단어 사전(ICU)이 달라 나눈 결과가 다를 수 있어, 첫 그림은 글 그대로 두고 붙은 뒤에 나눈다
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <>{text}</>;
  const parts = phrases(text);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <wbr />}
          {p}
        </span>
      ))}
    </>
  );
}
