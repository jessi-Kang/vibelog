/**
 * 글 삽화 — 라벨과 도형 사이 간격.
 *
 * 줄 이름("전", "후")을 왼쪽 끝에 두고 막대는 오른쪽 절반에만 그린 그림이 나갔다 (12/22 vibelog
 * 글, 사이가 126–225px). 어느 라벨이 어느 막대의 이름인지 눈으로 이어 읽을 수 없는데, 검사는
 * 글자 크기·숫자·화면 밖만 봐서 통과했다.
 *
 * 라벨 옆(위·아래 포함)에 도형이 있거나, 도형에 붙은 다른 라벨과 이어져 있으면 붙은 것으로 본다.
 * 붙지 않은 라벨의 같은 줄에서 가장 가까운 것이 GAP_MAX보다 먼 **도형**이면 떨어진 것이다.
 * 가장 가까운 것이 글자면 표처럼 양 끝에 둔 줄이라 두고, 같은 줄에 도형이 없으면 그림 아래
 * 덧붙인 말이라 둔다. 기준값은 저장된 삽화 전부에 돌려 눈으로 보고 정했다 — 어긋나 보이지
 * 않는 그림에서 가장 먼 값이 109px이었다.
 *
 * 이 파일에는 순수 함수만 둔다 — figure-types가 가져가고, 그 파일은 브라우저로 번들된다.
 */
import type { FigNode } from "./figure-types";
import { textWidth } from "./figure-align";

/** 같은 줄 도형까지 이보다 멀면 떨어진 라벨 */
const GAP_MAX = 110;
/** 도형이 이 안에 있으면 붙은 라벨 */
const NEAR_SHAPE = 56;
/** 붙은 라벨과 이 안에 있으면 같이 붙은 것 (두 줄 라벨) */
const NEAR_TEXT = 24;

export interface Ink { l: number; r: number; t: number; b: number; text?: string; node: FigNode }
type Edges = Omit<Ink, "node">;

const n = (v: string | undefined): number => Number(v ?? 0) || 0;

/** path의 d가 지나는 자리 — 곡선은 조절점까지 넣은 넉넉한 테두리 */
function pathPoints(d: string): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  for (const [, cmd, rest] of d.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const v = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    if (C === "Z") { x = sx; y = sy; continue; }
    const size = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7 }[C] ?? 2;
    for (let i = 0; i + size <= v.length; i += size) {
      const bx = rel ? x : 0, by = rel ? y : 0;
      if (C === "H") x = bx + v[i];
      else if (C === "V") y = by + v[i];
      else {
        if (C !== "A")
          for (let k = 0; k < size - 2; k += 2) out.push([bx + v[i + k], by + v[i + k + 1]]);
        x = bx + v[i + size - 2];
        y = by + v[i + size - 1];
        if (C === "M" && i === 0) { sx = x; sy = y; }
      }
      out.push([x, y]);
    }
  }
  return out;
}

const around = (p: [number, number][]): Edges | null =>
  p.length
    ? {
        l: Math.min(...p.map((q) => q[0])), r: Math.max(...p.map((q) => q[0])),
        t: Math.min(...p.map((q) => q[1])), b: Math.max(...p.map((q) => q[1])),
      }
    : null;

function shapeInk(node: FigNode): Edges | null {
  const a = node.attrs;
  switch (node.tag) {
    case "rect":
      return { l: n(a.x), r: n(a.x) + n(a.width), t: n(a.y), b: n(a.y) + n(a.height) };
    case "circle":
    case "ellipse": {
      const rx = n(a.rx ?? a.r), ry = n(a.ry ?? a.r);
      return { l: n(a.cx) - rx, r: n(a.cx) + rx, t: n(a.cy) - ry, b: n(a.cy) + ry };
    }
    case "line":
      return around([[n(a.x1), n(a.y1)], [n(a.x2), n(a.y2)]]);
    case "polyline":
    case "polygon": {
      const v = (a.points?.match(/-?\d+\.?\d*/g) ?? []).map(Number);
      const p: [number, number][] = [];
      for (let i = 0; i + 1 < v.length; i += 2) p.push([v[i], v[i + 1]]);
      return around(p);
    }
    case "path":
      return around(pathPoints(a.d ?? ""));
    default:
      return null;
  }
}

type Look = { font: number; anchor: string; mono: boolean; bold: boolean };

function collect(node: FigNode, look: Look, shapes: Ink[], labels: Ink[]): void {
  const a = node.attrs;
  const own: Look = {
    font: a["font-size"] ? n(a["font-size"]) : look.font,
    anchor: a["text-anchor"] ?? look.anchor,
    mono: a["font-family"] ? a["font-family"].includes("mono") : look.mono,
    bold: a["font-weight"] ? /700|bold/.test(a["font-weight"]) : look.bold,
  };
  if (node.tag === "text") {
    // tspan은 x·y를 새로 적었으면 따로 놓인 줄, 아니면 앞 글자에 이어진 글자다
    const lines: { x: number; y: number; w: number; s: string; look: Look }[] = [];
    const add = (s: string, at: FigNode, l: Look) => {
      const last = lines.at(-1);
      const moved = !last || at.attrs.x !== undefined || at.attrs.y !== undefined;
      const w = textWidth(s, l.font, l.mono, l.bold);
      if (moved)
        lines.push({
          x: n(at.attrs.x ?? a.x),
          y: at.attrs.y !== undefined ? n(at.attrs.y) : (last?.y ?? n(a.y)) + (at === node ? 0 : n(at.attrs.dy)),
          w, s, look: l,
        });
      else { last.w += w; last.s += s; }
    };
    if (node.text) add(node.text, node, own);
    for (const c of node.children ?? [])
      if (c.text) add(c.text, c, { ...own, font: c.attrs["font-size"] ? n(c.attrs["font-size"]) : own.font });
    for (const k of lines) {
      const l = k.look.anchor === "middle" ? k.x - k.w / 2 : k.look.anchor === "end" ? k.x - k.w : k.x;
      labels.push({ l, r: l + k.w, t: k.y - 0.8 * k.look.font, b: k.y + 0.12 * k.look.font, text: k.s, node });
    }
    return;
  }
  const ink = shapeInk(node);
  if (ink) shapes.push({ ...ink, node });
  for (const c of node.children ?? []) collect(c, own, shapes, labels);
}

const apart = (a: Ink, b: Ink): number =>
  Math.hypot(Math.max(a.l - b.r, b.l - a.r, 0), Math.max(a.t - b.b, b.t - a.b, 0));

/** 그림 속 도형과 글자가 차지하는 자리 */
export function inksOf(root: FigNode): { shapes: Ink[]; labels: Ink[] } {
  const shapes: Ink[] = [];
  const labels: Ink[] = [];
  collect(root, { font: 16, anchor: "start", mono: false, bold: false }, shapes, labels);
  return { shapes, labels };
}

/** 같은 줄 도형에서 떨어진 라벨과 그 거리(px). 없으면 빈 배열 */
export function strayLabels(root: FigNode): { text: string; gap: number }[] {
  const { shapes, labels } = inksOf(root);
  const [, , W, H] = (root.attrs.viewBox ?? "0 0 390 1").split(/\s+/).map(Number);
  // 그림 전체를 덮는 바탕판은 도형으로 세지 않는다 — 세면 모든 라벨이 그 안에 들어 붙은 것이 된다
  const real = shapes.filter((s) => !((s.r - s.l) > W * 0.85 && (s.b - s.t) > H * 0.85));

  const held = new Set(labels.filter((t) => real.some((s) => apart(t, s) <= NEAR_SHAPE)));
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of labels)
      if (!held.has(t) && [...held].some((u) => apart(t, u) <= NEAR_TEXT)) {
        held.add(t);
        grew = true;
      }
  }
  const out: { text: string; gap: number }[] = [];
  for (const t of labels) {
    if (held.has(t)) continue;
    // 가로선은 두께가 없어 라벨 가운데와 1px만 어긋나도 놓친다 — 라벨 높이와 겹치면 같은 줄이다
    const side = (o: Ink) => (o !== t && o.t <= t.b && o.b >= t.t ? Math.max(o.l - t.r, t.l - o.r, 0) : Infinity);
    const shape = Math.min(...real.map(side), Infinity);
    const label = Math.min(...labels.map(side), Infinity);
    if (shape !== Infinity && shape > GAP_MAX && shape <= label) out.push({ text: t.text ?? "", gap: Math.round(shape) });
  }
  return out;
}
