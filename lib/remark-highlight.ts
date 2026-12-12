/**
 * 채널로그 "반응" 섹션의 형광펜 — `==잘된 문장==`은 민트, `!!빗나간 문장!!`은 주황 `<mark>`가 된다.
 * 표시 꼴은 lib/term-marker.ts의 HIGHLIGHT_RE 하나로 정한다. 글자 노드만 보고, 코드·링크 안은 건드리지
 * 않는다. 반응 섹션에만 건다 — 다른 섹션의 "!!"는 그냥 느낌표다.
 * 용어 표시(`[[용어|설명]]`)가 형광펜 안에 있어도 되게 remarkTerms보다 먼저 돈다.
 */
import { HIGHLIGHT_RE } from "./term-marker";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string | string[]> };
}

function walk(node: MdNode): void {
  if (!node.children || node.type === "link" || node.type === "linkReference") return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    if (child.type !== "text" || !child.value) {
      walk(child);
      next.push(child);
      continue;
    }
    let last = 0;
    for (const m of child.value.matchAll(new RegExp(HIGHLIGHT_RE.source, "g"))) {
      if (m.index! > last) next.push({ type: "text", value: child.value.slice(last, m.index) });
      next.push({
        type: "highlight",
        data: { hName: "mark", hProperties: { className: [m[1] === "==" ? "hl-good" : "hl-bad"] } },
        children: [{ type: "text", value: m[2] }],
      });
      last = m.index! + m[0].length;
    }
    if (last < child.value.length) next.push({ type: "text", value: child.value.slice(last) });
  }
  node.children = next;
}

export function remarkHighlight() {
  return (tree: MdNode) => walk(tree);
}
