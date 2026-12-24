/**
 * 글 삽화 — 광학 정렬.
 *
 * 삽화 좌표는 모델이 숫자로 적는다. 글자 기준선(y)을 어림으로 적어서, 칸 안 글자가 칸의
 * 세로 가운데에서 1–2px씩 위아래로 갈리고, 오른쪽 끝에 붙인 표시가 칸마다 다른 여백으로
 * 들쭉날쭉했다. 글자로 쓴 화살표(▸ ▾ →)는 글꼴 안에서 기준선 쪽에 붙어 있어(잉크가
 * 기준선 위 0–0.51em) 옆 글자(가운데 0.35em)보다 낮게, 작게 보였다 (12/18 portfolio 글
 * "접힌 묶음" 그림). 그래서 그리기 전에 아래 네 가지를 맞춘다. 저장된 그림을 고치지 않고
 * 화면에서 맞추므로 지난 그림에도 같이 들어간다.
 *
 * 1. 글자 한 줄만 든 칸(높이가 글자 3배 이하)은 글자의 눈에 보이는 가운데를 칸의 세로
 *    가운데에 둔다. Noto Sans KR에서 한글 잉크는 기준선 위 0.80em–아래 0.12em, 영문 대문자는
 *    위 0.74em이라 둘 다 가운데가 기준선 위 0.35em 근처다 (150px로 재서 정했다).
 * 2. 칸 안에서 오른쪽 끝에 맞춘 것(text-anchor end)은 그 칸의 왼쪽 여백과 같은 여백을 둔다.
 *    한 칸 안의 오른쪽 끝 묶음은 간격을 지킨 채 함께 옮긴다.
 * 3. 글자로 쓴 화살표만 든 글자는 선 아이콘(사이트와 같은 Tabler chevron·arrow 모양)으로 바꾸고,
 *    그 줄 글자의 가운데(또는 칸의 가운데)에 놓는다.
 * 4. 글자 목록 왼쪽의 세로 강조선은 첫 줄 잉크 위와 끝 줄 잉크 아래에서 같은 거리로 끝낸다.
 * 5. 라벨 가운데 낀 화살표 글자("첫 방문 → 첫 학습")는 라벨을 화살표 앞뒤로 나누고 그 사이에
 *    선 화살표를 그린다. 글자 폭은 브라우저에서 재지 않고 Noto Sans KR 폭 표로 어림하므로,
 *    가운데 맞춤 라벨은 화살표 앞 조각을 끝 맞춤·뒤 조각을 시작 맞춤으로 두어 화살표 양옆 간격이
 *    어림과 상관없이 같게 한다.
 *
 * 이 파일에는 순수 함수만 둔다 — 화면(components/post-figure.tsx)이 가져간다.
 */
import type { FigNode } from "./figure-types";

/** 글자 한 줄의 눈에 보이는 가운데 — 기준선 위 몇 em */
export const OPTICAL_MID = 0.35;
/** 글자 한 줄만 든 칸으로 보는 높이 — 글자 크기의 몇 배까지 (15px 글자에 45px 칸) */
const ROW_MAX = 3;
/** 강조선 끝을 재는 잉크 위·아래 (기준선 기준 em) */
const INK_TOP = 0.8;
const INK_BOTTOM = 0.12;

const CHEVRONS: Record<string, "right" | "down" | "left" | "up"> = {
  "▸": "right", "▶": "right", "►": "right", "›": "right",
  "▾": "down", "▼": "down",
  "◂": "left", "◀": "left", "◄": "left", "‹": "left",
  "▴": "up", "▲": "up",
};
const ARROWS: Record<string, "right" | "down" | "left" | "up"> = {
  "→": "right", "↓": "down", "←": "left", "↑": "up",
};

const GLYPHS = [...Object.keys(CHEVRONS), ...Object.keys(ARROWS)].join("");
const GLYPH_RE = new RegExp(`[${GLYPHS}]`);
const GLYPH_SPLIT = new RegExp(`\\s*([${GLYPHS}])\\s*`);

const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const r2 = (n: number) => String(Math.round(n * 100) / 100);

interface Box { x: number; y: number; w: number; h: number; node: FigNode }
interface Txt { node: FigNode; x: number; y: number; f: number; anchor: string; box: Box | null }

function fontOf(n: FigNode, inherited: number): number {
  return num(n.attrs?.["font-size"]) ?? inherited;
}

/** 깊이 우선으로 펴되, 부모 g의 글자 크기를 물려준다 (transform은 허용하지 않아 좌표는 그대로다) */
function flatten(n: FigNode, f: number, out: { rects: Box[]; texts: Txt[]; lines: FigNode[] }) {
  const size = fontOf(n, f);
  if (n.tag === "rect") {
    const x = num(n.attrs.x) ?? 0, y = num(n.attrs.y) ?? 0;
    const w = num(n.attrs.width), h = num(n.attrs.height);
    if (w && h && w > 0 && h > 0) out.rects.push({ x, y, w, h, node: n });
  } else if (n.tag === "text") {
    const x = num(n.attrs.x), y = num(n.attrs.y);
    // tspan으로 줄을 나눈 글자는 건드리지 않는다 — 줄마다 위치가 따로다
    if (x !== null && y !== null && !(n.children ?? []).length)
      out.texts.push({ node: n, x, y, f: size, anchor: n.attrs["text-anchor"] ?? "start", box: null });
  } else if (n.tag === "line") {
    out.lines.push(n);
  }
  for (const c of n.children ?? []) flatten(c, size, out);
}

/** 기준점이 안에 드는 가장 작은 칸 */
function innermost(rects: Box[], x: number, y: number): Box | null {
  let best: Box | null = null;
  for (const b of rects)
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 0.5)
      if (!best || b.w * b.h < best.w * best.h) best = b;
  return best;
}

/** 글자가 실제로 차지하는 가로 범위의 어림 — 끝 맞춤 묶음에서 시작 글자를 구분하는 데만 쓴다 */
function startEdge(t: Txt): number {
  if (t.anchor === "start") return t.x;
  return t.x - (t.anchor === "middle" ? 0.5 : 1) * 0.9 * t.f * [...(t.node.text ?? "")].length;
}

function chevronPath(dir: "right" | "down" | "left" | "up", cx: number, cy: number, s: number): string {
  // Tabler chevron: 24칸에서 6×12. 여기서는 글자 크기 s에 맞춰 0.3s × 0.6s
  const a = 0.15 * s, b = 0.3 * s;
  switch (dir) {
    case "right": return `M${r2(cx - a)} ${r2(cy - b)}L${r2(cx + a)} ${r2(cy)}L${r2(cx - a)} ${r2(cy + b)}`;
    case "left": return `M${r2(cx + a)} ${r2(cy - b)}L${r2(cx - a)} ${r2(cy)}L${r2(cx + a)} ${r2(cy + b)}`;
    case "down": return `M${r2(cx - b)} ${r2(cy - a)}L${r2(cx)} ${r2(cy + a)}L${r2(cx + b)} ${r2(cy - a)}`;
    case "up": return `M${r2(cx - b)} ${r2(cy + a)}L${r2(cx)} ${r2(cy - a)}L${r2(cx + b)} ${r2(cy + a)}`;
  }
}

function arrowPath(dir: "right" | "down" | "left" | "up", cx: number, cy: number, s: number): string {
  // Tabler arrow-right: 줄기 0.8s, 머리 0.3s
  const l = 0.4 * s, h = 0.3 * s;
  switch (dir) {
    case "right": return `M${r2(cx - l)} ${r2(cy)}H${r2(cx + l)}M${r2(cx + l - h)} ${r2(cy - h)}L${r2(cx + l)} ${r2(cy)}L${r2(cx + l - h)} ${r2(cy + h)}`;
    case "left": return `M${r2(cx + l)} ${r2(cy)}H${r2(cx - l)}M${r2(cx - l + h)} ${r2(cy - h)}L${r2(cx - l)} ${r2(cy)}L${r2(cx - l + h)} ${r2(cy + h)}`;
    case "down": return `M${r2(cx)} ${r2(cy - l)}V${r2(cy + l)}M${r2(cx - h)} ${r2(cy + l - h)}L${r2(cx)} ${r2(cy + l)}L${r2(cx + h)} ${r2(cy + l - h)}`;
    case "up": return `M${r2(cx)} ${r2(cy + l)}V${r2(cy - l)}M${r2(cx - h)} ${r2(cy - l + h)}L${r2(cx)} ${r2(cy - l)}L${r2(cx + h)} ${r2(cy - l + h)}`;
  }
}

/** Noto Sans KR 400 글자 폭(em) 어림 — 150px로 잰 값. 라벨을 나눌 때 화살표 자리만 정한다 */
function charWidth(c: string, mono: boolean): number {
  const code = c.codePointAt(0) ?? 0;
  if (code >= 0xac00 && code <= 0xd7a3) return 0.92;
  if ((code >= 0x1100 && code <= 0x11ff) || (code >= 0x3130 && code <= 0x318f)) return 1;
  if (mono && code < 0x2000) return 0.6;
  if (c === " ") return 0.224;
  if (/[0-9]/.test(c)) return 0.555;
  if (/[ijl]/.test(c)) return 0.26;
  if (/[frt]/.test(c)) return 0.36;
  if (/[mw]/.test(c)) return 0.85;
  if (/[a-z]/.test(c)) return 0.54;
  if (/[IJ]/.test(c)) return 0.3;
  if (/[MW]/.test(c)) return 0.86;
  if (/[A-Z]/.test(c)) return 0.64;
  if (/[.,:;'!|]/.test(c)) return 0.28;
  if (/[()\[\]\-/]/.test(c)) return 0.36;
  if (c === "·") return 0.56;
  if (c === "%") return 0.92;
  return 0.6;
}
export function textWidth(s: string, f: number, mono: boolean, bold: boolean): number {
  let w = 0;
  for (const c of s) w += charWidth(c, mono);
  return w * f * (bold ? 1.05 : 1);
}

/** 노드 트리를 복사해 광학 정렬을 맞춘다. 원본은 건드리지 않는다 */
export function alignFigure(root: FigNode): FigNode {
  const copy: FigNode = JSON.parse(JSON.stringify(root));
  const out = { rects: [] as Box[], texts: [] as Txt[], lines: [] as FigNode[] };
  flatten(copy, 16, out);
  const { rects, texts, lines } = out;
  for (const t of texts) t.box = innermost(rects, t.x, t.y - OPTICAL_MID * t.f);

  // 굵은 글자 옆 선은 조금 굵게 — 글자 획과 같은 무게로 보이게
  const strokeOf = (n: FigNode) => (Number(n.attrs["font-weight"] ?? 400) >= 600 || n.attrs["font-weight"] === "bold" ? "2" : "1.5");
  // 글자 하나짜리 꺾쇠·화살표가 선 아이콘이 됐을 때의 잉크 높이와 선 굵기
  const iconInk = (t: Txt) => {
    const ch = (t.node.text ?? "").trim();
    const dir = CHEVRONS[ch] ?? ARROWS[ch];
    if (!dir) return null;
    const flat = dir === "right" || dir === "left";
    const h = (ch in CHEVRONS ? (flat ? 0.6 : 0.3) : flat ? 0.6 : 0.8) * t.f;
    return { h, sw: Number(strokeOf(t.node)) };
  };

  // 1. 한 줄 칸의 세로 가운데
  const byBox = new Map<Box, Txt[]>();
  for (const t of texts) if (t.box) byBox.set(t.box, [...(byBox.get(t.box) ?? []), t]);
  for (const [b, ts] of byBox) {
    const f = Math.max(...ts.map((t) => t.f));
    if (b.h > ROW_MAX * f) continue;
    if (Math.max(...ts.map((t) => t.y)) - Math.min(...ts.map((t) => t.y)) > 0.5 * f) continue;
    for (const t of ts) {
      t.y = b.y + b.h / 2 + OPTICAL_MID * t.f;
      t.node.attrs.y = r2(t.y);
    }
  }

  // 2. 칸 안 오른쪽 끝 묶음의 여백 — 글자면 왼쪽 여백과 같게, 끝이 꺾쇠·화살표 아이콘이면
  //    아이콘 잉크의 오른쪽 여백을 위아래 여백과 같게 (아이콘을 칸 안에 상하좌우 같은 여백으로 둔다)
  for (const [b, ts] of byBox) {
    const starts = ts.filter((t) => t.anchor === "start");
    const ends = ts.filter((t) => t.anchor === "end");
    if (!starts.length || !ends.length) continue;
    const right = Math.max(...ends.map((t) => t.x));
    const last = ends.find((t) => t.x === right)!;
    const icon = iconInk(last);
    let inset = Math.min(...starts.map((t) => t.x)) - b.x;
    if (icon && b.h <= ROW_MAX * last.f) {
      // 잉크 위아래 여백 = (칸 높이 − 잉크 높이 − 선 굵기) / 2, 잉크 오른쪽 끝은 기준점 + 선 굵기 절반
      inset = (b.h - icon.h - icon.sw) / 2 + icon.sw / 2;
    }
    if (inset <= 0 || inset > b.w / 3) continue;
    const d = b.x + b.w - inset - right;
    if (Math.abs(d) < 0.25 || Math.abs(d) > inset) continue;
    // 끝 맞춤 글자가 시작 글자를 덮지 않을 때만 옮긴다
    const startsRight = Math.max(...starts.map((t) => t.x + 0.5 * t.f));
    if (ends.some((t) => startEdge({ ...t, x: t.x + d }) < startsRight)) continue;
    for (const t of ends) {
      t.x += d;
      t.node.attrs.x = r2(t.x);
    }
  }

  // 4. 세로 강조선 — 오른쪽 가까이 늘어선 글자 목록의 잉크 위아래에서 같은 거리로 끝낸다
  for (const ln of lines) {
    const x1 = num(ln.attrs.x1), x2 = num(ln.attrs.x2), y1 = num(ln.attrs.y1), y2 = num(ln.attrs.y2);
    if (x1 === null || x2 === null || y1 === null || y2 === null || x1 !== x2 || y1 === y2) continue;
    const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
    const list = texts
      .filter((t) => t.anchor === "start" && t.x > x1 && t.x - x1 <= 28 && t.y - INK_TOP * t.f >= top - 4 && t.y <= bottom + t.f)
      .sort((a, b) => a.y - b.y);
    if (list.length < 2) continue;
    const first = list[0], last = list[list.length - 1];
    const inkTop = first.y - INK_TOP * first.f, inkBottom = last.y + INK_BOTTOM * last.f;
    const pad = Math.max(4, Math.round(((inkTop - top) + (bottom - inkBottom)) / 2));
    const ny1 = inkTop - pad, ny2 = inkBottom + pad;
    ln.attrs.y1 = r2(y1 <= y2 ? ny1 : ny2);
    ln.attrs.y2 = r2(y1 <= y2 ? ny2 : ny1);
  }


  // 3. 글자 화살표 → 선 아이콘
  const swap = new Map<FigNode, FigNode>();
  for (const t of texts) {
    const ch = (t.node.text ?? "").trim();
    const dir = CHEVRONS[ch] ?? ARROWS[ch];
    if (!dir) continue;
    const isChevron = ch in CHEVRONS;
    const s = t.f;
    // 선의 잉크 끝을 글자 기준점에 맞춘다 — 끝 맞춤이면 잉크 오른쪽 끝이 위아래 글자의 오른쪽 끝과
    // 같은 세로줄에 온다 (아이콘 칸 끝에 맞추면 칸 안 여백만큼 안쪽으로 들어가 보였다)
    const half = (isChevron ? (dir === "right" || dir === "left" ? 0.15 : 0.3) : dir === "right" || dir === "left" ? 0.4 : 0.3) * s;
    const cx = t.anchor === "end" ? t.x - half : t.anchor === "middle" ? t.x : t.x + half;
    const cy = t.box && t.box.h <= ROW_MAX * s ? t.box.y + t.box.h / 2 : t.y - OPTICAL_MID * s;
    const color = t.node.attrs.fill && t.node.attrs.fill !== "none" ? t.node.attrs.fill : "var(--color-muted)";
    swap.set(t.node, {
      tag: "path",
      attrs: {
        d: isChevron ? chevronPath(dir, cx, cy, s) : arrowPath(dir, cx, cy, s),
        fill: "none",
        stroke: color,
        "stroke-width": strokeOf(t.node),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        ...(t.node.attrs.opacity ? { opacity: t.node.attrs.opacity } : {}),
      },
    });
  }

  // 5. 라벨 가운데 낀 화살표 글자
  const split = new Map<FigNode, FigNode[]>();
  for (const t of texts) {
    const str = t.node.text ?? "";
    if (swap.has(t.node) || !GLYPH_RE.test(str)) continue;
    const parts = str.split(GLYPH_SPLIT);
    // parts: [조각, 화살표, 조각, 화살표, 조각 …] — 앞뒤 조각이 비면 그 자리 여백 없이 화살표만
    const mono = (t.node.attrs["font-family"] ?? "").includes("mono");
    const bold = Number(t.node.attrs["font-weight"] ?? 400) >= 600 || t.node.attrs["font-weight"] === "bold";
    const f = t.f;
    const gap = 0.28 * f;
    const segs = parts.filter((_, i) => i % 2 === 0);
    const glyphs = parts.filter((_, i) => i % 2 === 1);
    const wOf = (g: string) => (g in ARROWS ? (ARROWS[g] === "right" || ARROWS[g] === "left" ? 0.8 : 0.6) : CHEVRONS[g] === "right" || CHEVRONS[g] === "left" ? 0.3 : 0.6) * f;
    const widths = segs.map((p) => textWidth(p, f, mono, bold));
    const total = widths.reduce((a, b) => a + b, 0) + glyphs.reduce((a, g) => a + wOf(g) + 2 * gap, 0) - (segs[0] ? 0 : gap) - (segs[segs.length - 1] ? 0 : gap);
    const left = t.anchor === "middle" ? t.x - total / 2 : t.anchor === "end" ? t.x - total : t.x;
    const cy = t.box && t.box.h <= ROW_MAX * f ? t.box.y + t.box.h / 2 : t.y - OPTICAL_MID * f;
    const color = t.node.attrs.fill && t.node.attrs.fill !== "none" ? t.node.attrs.fill : "var(--color-ink-soft)";
    const out: FigNode[] = [];
    let x = left;
    segs.forEach((p, i) => {
      const isLast = i === segs.length - 1;
      if (p) {
        // 화살표 바로 앞 조각은 끝 맞춤 — 화살표와의 간격이 폭 어림과 상관없이 같다.
        // 끝 맞춤 라벨의 마지막 조각과 시작 맞춤 라벨의 첫 조각은 원래 끝을 지킨다
        const keepStart = i === 0 && t.anchor === "start";
        const keepEnd = isLast && t.anchor === "end";
        const anchor = keepStart ? "start" : keepEnd ? "end" : isLast ? "start" : "end";
        const ax = anchor === "start" ? x : x + widths[i];
        out.push({ ...t.node, attrs: { ...t.node.attrs, x: r2(keepStart ? t.x : keepEnd ? t.x : ax), "text-anchor": anchor }, text: p });
        x += widths[i];
      }
      if (!isLast) {
        if (p) x += gap;
        const g = glyphs[i], gw = wOf(g);
        out.push({
          tag: "path",
          attrs: {
            d: g in ARROWS ? arrowPath(ARROWS[g], x + gw / 2, cy, f) : chevronPath(CHEVRONS[g], x + gw / 2, cy, f),
            fill: "none",
            stroke: color,
            "stroke-width": strokeOf(t.node),
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            ...(t.node.attrs.opacity ? { opacity: t.node.attrs.opacity } : {}),
          },
        });
        x += gw;
        if (segs[i + 1]) x += gap;
      }
    });
    split.set(t.node, out);
  }

  const replace = (n: FigNode): FigNode[] => {
    const one = swap.get(n);
    if (one) return [one];
    const many = split.get(n);
    if (many) return many;
    return [n.children ? { ...n, children: n.children.flatMap(replace) } : n];
  };
  return replace(copy)[0];
}
