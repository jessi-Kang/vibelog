/**
 * 글 본문의 형광펜 — 표시 꼴은 lib/term-marker.ts의 HIGHLIGHT_RE 하나로 정한다.
 * 채널로그 "반응" 섹션(`reaction: true`)은 판정 칠이다 — `==잘됨==` 민트, `!!빗나감!!` 주황.
 * 다른 섹션은 읽을 곳 칠이다 — `==…==`만, 사이트 강조색(민트) 한 색 (12/16). `!!…!!`는 표시만 지운다.
 * 섹션마다 많아야 하나라, 칠은 그리기 전에 limitHighlights로 줄인다 (기준: plain-meaning 스킬 "형광펜").
 * 글자 노드만 보고, 코드·링크 안은 건드리지 않는다.
 * 용어 표시(`[[용어|설명]]`)가 형광펜 안에 있어도 되게 remarkTerms보다 먼저 돈다.
 */
import { HIGHLIGHT_RE } from "./term-marker";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string | string[]> };
}

function walk(node: MdNode, reaction: boolean): void {
  if (!node.children || node.type === "link" || node.type === "linkReference") return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    if (child.type !== "text" || !child.value) {
      walk(child, reaction);
      next.push(child);
      continue;
    }
    let last = 0;
    for (const m of child.value.matchAll(new RegExp(HIGHLIGHT_RE.source, "g"))) {
      if (m.index! > last) next.push({ type: "text", value: child.value.slice(last, m.index) });
      last = m.index! + m[0].length;
      // 반응 섹션 밖의 !!…!!는 판정 칠을 잘못 쓴 것이라 표시만 지운다
      if (!reaction && m[1] !== "==") {
        next.push({ type: "text", value: m[2] });
        continue;
      }
      next.push({
        type: "highlight",
        data: { hName: "mark", hProperties: { className: [reaction ? (m[1] === "==" ? "hl-good" : "hl-bad") : "hl-key"] } },
        children: [{ type: "text", value: m[2] }],
      });
    }
    if (last < child.value.length) next.push({ type: "text", value: child.value.slice(last) });
  }
  node.children = next;
}

export function remarkHighlight(opts: { reaction?: boolean } = {}) {
  return (tree: MdNode) => walk(tree, Boolean(opts.reaction));
}
