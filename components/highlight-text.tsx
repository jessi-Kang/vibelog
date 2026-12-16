/**
 * 마크다운을 거치지 않는 짧은 글(실험실 메모·성과 탭 문장)의 형광펜 — `==결론==`·`!!문제!!`를 `<mark>`로 (12/16).
 * 글 본문은 lib/remark-highlight.ts가 같은 표시를 칠한다. 기준은 .claude/skills/plain-meaning "형광펜".
 */
import type { ReactNode } from "react";
import { HIGHLIGHT_RE } from "@/lib/term-marker";

export interface HighlightPart {
  text: string;
  mark?: "key" | "warn";
}

export function splitHighlights(s: string): HighlightPart[] {
  const out: HighlightPart[] = [];
  let last = 0;
  for (const m of s.matchAll(new RegExp(HIGHLIGHT_RE.source, "g"))) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[2], mark: m[1] === "==" ? "key" : "warn" });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** `render`가 있으면 칠한 조각 안팎의 글자를 그것으로 그린다 — 성과 문장의 #번호 칩처럼 */
export function HighlightText({ text, render }: { text: string; render?: (s: string) => ReactNode }) {
  return (
    <>
      {splitHighlights(text).map((p, i) =>
        p.mark ? (
          <mark key={i} className={p.mark === "key" ? "hl-key" : "hl-warn"}>
            {render ? render(p.text) : p.text}
          </mark>
        ) : (
          <span key={i}>{render ? render(p.text) : p.text}</span>
        ),
      )}
    </>
  );
}
