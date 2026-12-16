/**
 * 글 본문의 형광펜 — `==…==`·`!!…!!`가 `<mark>`가 된다. 표시 꼴은 lib/term-marker.ts의 HIGHLIGHT_RE 하나로 정한다.
 * 채널로그 "반응" 섹션(`reaction: true`)은 판정 칠이다 — `==잘됨==` 민트, `!!빗나감!!` 주황.
 * 다른 섹션은 읽을 곳 칠이다 — `==` 그 문단의 결론·결과(hl-key), `!!` 막힌 것·문제(hl-warn) (12/16).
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
      next.push({
        type: "highlight",
        data: { hName: "mark", hProperties: { className: [m[1] === "==" ? (reaction ? "hl-good" : "hl-key") : reaction ? "hl-bad" : "hl-warn"] } },
        children: [{ type: "text", value: m[2] }],
      });
      last = m.index! + m[0].length;
    }
    if (last < child.value.length) next.push({ type: "text", value: child.value.slice(last) });
  }
  node.children = next;
}

export function remarkHighlight(opts: { reaction?: boolean } = {}) {
  return (tree: MdNode) => walk(tree, Boolean(opts.reaction));
}
