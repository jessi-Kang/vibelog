/**
 * 글 삽화 — 위아래 여백.
 *
 * 그림의 높이와 글자 자리를 모델이 숫자로 적어서, 판 위 여백이 아래보다 9px 넓은 그림과 여러 줄이 든
 * 칸의 글자가 위로 붙은 그림이 나갔다 (12/28 vibelog 글). 광학 정렬(figure-align.ts)은 한 줄 칸만 맞췄다.
 * 저장된 그림은 그대로 두고 그리기 직전에 맞추므로 지난 그림에도 같이 들어간다.
 *
 * 1. 글자만 든 칸은 글자 묶음의 잉크 위아래 여백을 같게 한다. 높이가 같은 이웃 칸은 함께 옮겨
 *    첫 줄 높이가 칸마다 갈리지 않게 한다.
 * 2. viewBox의 위아래를 그려진 것의 끝에 맞춘다 — 여백은 판(components/post-figure.tsx)이 위아래 같게 준다.
 *
 * 이 파일에는 순수 함수만 둔다 — 화면이 가져간다.
 */
import type { FigNode } from "./figure-types";
import { inksOf, type Ink } from "./figure-gap";

const r2 = (n: number) => String(Math.round(n * 100) / 100);
/** 이보다 많이 옮겨야 하면 일부러 위나 아래에 둔 글자다 (px, 15px 글자 한 줄) */
const SHIFT_MAX = 15;

/** 그림 전체를 덮는 바탕판 */
const isBackdrop = (s: Ink, w: number, h: number) => s.r - s.l > w * 0.85 && s.b - s.t > h * 0.85;

function move(t: FigNode, dy: number) {
  for (const n of [t, ...(t.children ?? [])]) if (n.attrs.y !== undefined) n.attrs.y = r2(Number(n.attrs.y) + dy);
}

function centerBoxes(root: FigNode, w: number, h: number) {
  const { shapes, labels } = inksOf(root);
  const boxes = shapes.filter((s) => s.node.tag === "rect" && !isBackdrop(s, w, h));
  const inside = new Map<Ink, Ink[]>();
  for (const t of labels) {
    const cx = (t.l + t.r) / 2, cy = (t.t + t.b) / 2;
    const box = boxes
      .filter((b) => cx >= b.l && cx <= b.r && cy >= b.t && cy <= b.b)
      .sort((a, b) => (a.r - a.l) * (a.b - a.t) - (b.r - b.l) * (b.b - b.t))[0];
    if (box) inside.set(box, [...(inside.get(box) ?? []), t]);
  }
  const rows = new Map<string, { box: Ink; texts: Ink[]; free: boolean }[]>();
  for (const [box, texts] of inside) {
    // 도형이 같이 든 칸은 글자만 옮기면 도형과 어긋난다. 칸 높이를 다 쓰는 강조 띠는 괜찮다
    const free = !shapes.some(
      (s) =>
        s !== box &&
        s.l < box.r - 1 && s.r > box.l + 1 && s.t < box.b - 1 && s.b > box.t + 1 &&
        !(s.t <= box.t + 1 && s.b >= box.b - 1),
    );
    const key = `${box.t}/${box.b}`;
    rows.set(key, [...(rows.get(key) ?? []), { box, texts, free }]);
  }
  for (const row of rows.values()) {
    if (row.some((c) => !c.free)) continue;
    const all = row.flatMap((c) => c.texts);
    const { t, b } = row[0].box;
    const d = (t + b - Math.min(...all.map((x) => x.t)) - Math.max(...all.map((x) => x.b))) / 2;
    if (Math.abs(d) < 0.25 || Math.abs(d) > SHIFT_MAX) continue;
    for (const node of new Set(all.map((x) => x.node))) move(node, d);
  }
}

/** 노드 트리를 복사해 칸 안과 그림 전체의 위아래 여백을 맞춘다. 원본은 건드리지 않는다 */
export function evenMargins(root: FigNode): FigNode {
  const copy: FigNode = JSON.parse(JSON.stringify(root));
  const [, , w, h] = (copy.attrs.viewBox ?? "").split(/\s+/).map(Number);
  if (!w || !h) return copy;
  centerBoxes(copy, w, h);
  const { shapes, labels } = inksOf(copy);
  const seen = [...shapes.filter((s) => !(isBackdrop(s, w, h) && !s.node.attrs.stroke && /panel\)|none/.test(s.node.attrs.fill ?? ""))), ...labels];
  if (!seen.length) return copy;
  // 테두리 선은 도형 끝에서 절반이 밖으로 나간다
  const top = Math.min(...seen.map((s) => s.t)) - 1;
  const bottom = Math.max(...seen.map((s) => s.b)) + 1;
  copy.attrs.viewBox = `0 ${r2(top)} ${w} ${r2(bottom - top)}`;
  return copy;
}
