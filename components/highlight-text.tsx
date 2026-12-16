/**
 * 마크다운을 거치지 않는 짧은 글(실험실 메모·성과 탭 "다음에 할 것")의 형광펜 — `==…==`를 `<mark>`로 (12/16).
 * 글 본문은 lib/remark-highlight.ts가 같은 표시를 칠한다. 한 덩어리에 하나만 칠한다(limitHighlights).
 * 기준은 .claude/skills/plain-meaning "형광펜".
 */
import type { ReactNode } from "react";
import { HIGHLIGHT_RE, limitHighlights } from "@/lib/term-marker";

export function HighlightText({ text, render }: { text: string; render?: (s: string) => ReactNode }) {
  const s = limitHighlights(text);
  const parts: { text: string; mark?: boolean }[] = [];
  let last = 0;
  for (const m of s.matchAll(new RegExp(HIGHLIGHT_RE.source, "g"))) {
    if (m.index! > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ text: m[2], mark: m[1] === "==" });
    last = m.index! + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  const draw = (t: string) => (render ? render(t) : t);
  return (
    <>
      {parts.map((p, i) =>
        p.mark ? (
          <mark key={i} className="hl-key">
            {draw(p.text)}
          </mark>
        ) : (
          <span key={i}>{draw(p.text)}</span>
        ),
      )}
    </>
  );
}
