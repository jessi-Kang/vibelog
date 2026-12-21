/**
 * 다이어그램 라벨의 글자 크기와 줄 나눔을 실제 글꼴 폭으로 정한다 (12/11).
 *
 * 전에는 글자마다 정해 둔 폭(한글 1, 숫자 0.62…)으로 어림해 크기를 줄이고 줄바꿈은 브라우저(keep-all·pretty)에
 * 맡겼다. 어림이 틀리면 칸에 들어갈 라벨이 "마지막 지역 / 하나"처럼 단어 하나만 다음 줄로 떨어지거나, 필요 없이
 * 작아졌다. 렌더는 브라우저 안에서 돌므로 캔버스로 실제 폭을 잰다.
 *
 * 순서: ① 한 줄 — 글자를 85%까지만 줄여 들어가면 한 줄로 둔다(조금 넘친다고 단어 하나를 떨구지 않는다)
 * ② 두 줄 — 띄어쓰기 자리 중 두 줄이 모두 들어가고 긴 줄이 가장 짧은 곳에서 끊는다. 라벨은 짧은 이름이라
 *    한 덩어리 말을 둘로 나눌 일이 적고, 한쪽만 긴 줄보다 읽기 쉽다. 60%까지 줄여 본다
 * ③ 그래도 안 되면 60% 크기로 폭에 맞게 채워 접는다.
 */
import React from "react";
import { FONT_SANS } from "./theme";

let ctx: CanvasRenderingContext2D | null = null;

/** 글자 폭(px). 브라우저가 아니면(타입 검사·노드) 굵은 글꼴 어림값으로 */
export function textWidth(text: string, size: number, weight = 700, family = FONT_SANS): number {
  if (typeof document === "undefined") {
    let n = 0;
    for (const ch of text) n += /[가-힯]/.test(ch) ? 1 : ch === " " ? 0.3 : 0.6;
    return n * size;
  }
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size;
  ctx.font = `${weight} ${size}px ${family}`;
  return ctx.measureText(text).width;
}

export type Fit = { size: number; lines: string[] };

export function fitLines(text: string, base: number, width: number, weight = 700): Fit {
  const t = text.trim();
  const words = t.split(/\s+/).filter(Boolean);
  const fits = (s: string, size: number) => textWidth(s, size, weight) <= width;
  for (let size = base; size >= Math.ceil(base * 0.85); size--) {
    if (fits(t, size)) return { size, lines: [t] };
  }
  for (let size = base; size >= Math.ceil(base * 0.6); size--) {
    let best: Fit | null = null;
    let bestW = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const w = Math.max(textWidth(a, size, weight), textWidth(b, size, weight));
      if (w <= width && w < bestW) {
        best = { size, lines: [a, b] };
        bestW = w;
      }
    }
    if (best) return best;
  }
  // 단어 하나가 칸보다 넓거나 세 줄이 필요한 라벨 — 가장 작은 크기로 채워 접는다
  const size = Math.ceil(base * 0.6);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && fits(`${last} ${w}`, size)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  // 그래도 넘치는 한 단어는 크기를 더 줄여 한 줄에 넣는다
  const widest = Math.max(...lines.map((l) => textWidth(l, size, weight)));
  return { size: widest > width ? Math.max(12, Math.floor((size * width) / widest)) : size, lines };
}

/** fitLines가 정한 줄대로 쓴다 — 브라우저가 다시 접지 않게 줄마다 nowrap */
export const Fitted: React.FC<{ fit: Fit }> = ({ fit }) => (
  <span style={{ whiteSpace: "nowrap" }}>
    {fit.lines.map((line, i) => (
      <React.Fragment key={i}>
        {i > 0 && <br />}
        {line}
      </React.Fragment>
    ))}
  </span>
);

/**
 * 첫 화면 훅의 글자 크기와 줄 나눔 (12/11).
 *
 * 전에는 크기를 글자 수 어림으로 104–132px 사이에서 편마다 따로 골랐고, 줄은 대본이 뜻으로 끊은 줄을
 * 그대로 쓰거나(없거나 안 맞으면) 브라우저가 폭으로 접었다. 그래서 ① 편마다 글자 크기가 달랐고
 * ② "버튼이 / 그림을 / 가렸습니다."처럼 짧은 줄이 셋으로 쌓였고 ③ 강조 단어가 켜지는 순간 마커 여백이
 * 붙어 폭이 늘면서 브라우저가 줄을 다시 접었다 — 말하는 도중에 줄바꿈이 바뀌었다.
 *
 * 지금은 캔버스로 실제 폭을 재서 줄을 정해 두고, 렌더는 줄마다 nowrap으로 그 줄대로만 쓴다. 강조 단어의
 * 여백은 켜지기 전부터 자리를 잡아 둔다(폭을 잴 때도 넣는다). 크기는 기본 크기 하나를 쓰고, 세 줄에
 * 안 들 때만 한 단계씩 내린다.
 *
 * 줄 고르는 순서: 줄 수가 적은 쪽 → 마지막 줄에 단어 하나만 남지 않는 쪽 → 앞 단어에 기대는 말(수·것, 보조 용언)을
 * 줄 첫머리에 두지 않는 쪽 → 대본이 뜻으로 끊은 자리를 지키는 쪽 → 줄 길이가 고른 쪽. 앞 단어에 기대는 말을
 * 떼어야만 들어가면 4px씩 줄여 본다. 다른 이유로는 크기를 줄이지 않는다.
 */
export type HookLayout = { size: number; rows: number[][] };

/** 앞 항목부터 비교해 작은 쪽이 낫다 */
function better(a: number[], b: number[]): boolean {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
}

export function hookLayout(opts: {
  words: string[];
  /** 대본이 뜻으로 끊은 줄의 첫 단어 번호 (없으면 null) */
  semanticStarts: number[] | null;
  /** 강조 단어 — 마커 여백만큼 폭을 더 잡는다 */
  keywords: Set<number>;
  keywordPad: number;
  width: number;
  base: number;
  min: number;
  maxLines?: number;
}): HookLayout {
  const { words, semanticStarts, keywords, keywordPad, width, base, min, maxLines = 3 } = opts;
  const n = words.length;
  const rowWidth = (from: number, to: number, size: number) =>
    textWidth(words.slice(from, to).join(" "), size, 900) +
    words.slice(from, to).reduce((a, _, k) => a + (keywords.has(from + k) ? keywordPad * 2 : 0), 0);
  // 끊는 자리 조합을 모두 본다 — 훅은 26자 안팎이라 단어가 많아야 10개 남짓이다
  let splits: number[][] = [];
  const walk = (start: number, acc: number[], lines: number) => {
    splits.push(acc);
    if (acc.length + 1 >= lines) return;
    for (let i = start; i < n; i++) walk(i + 1, [...acc, i], lines);
  };
  walk(1, [], maxLines);
  // 한국어에서 앞 단어에 기대는 말 — 줄 첫머리에 오면 "끝없이 보낼 / 수 있었습니다"처럼 말이 끊겨 읽힌다
  const leans = (i: number) =>
    /^(수|것|줄|때|데|뿐|만큼|적)([^가-힣]|$|[이을를은도가])/.test(words[i]) ||
    // "남아 / 있었습니다"처럼 보조 용언을 앞 단어와 떼지 않는다
    (/[아어여고]$/.test(words[i - 1] ?? "") && /^(있|없|보|주|두|놓|버리|오|가)/.test(words[i])) ||
    // 수 다음 단어와 떼지 않는다 — "두 / 번", "둘 / 다"처럼 수와 세는 말이 갈리면 뜻이 끊긴다
    /^(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|몇|둘|셋|넷|[\d,]+)$/.test(words[i - 1] ?? "");
  const bestAt = (size: number) => {
    let best: { cuts: number[]; score: number[] } | null = null;
    for (const cuts of splits) {
      const bounds = [0, ...cuts, n];
      const widths = bounds.slice(0, -1).map((b, k) => rowWidth(b, bounds[k + 1], size));
      if (Math.max(...widths) > width) continue;
      const lastAlone = cuts.length > 0 && n - cuts[cuts.length - 1] === 1 ? 1 : 0;
      const badCut = cuts.filter(leans).length;
      const offMeaning = semanticStarts ? cuts.filter((c) => !semanticStarts.includes(c)).length : 0;
      const ragged = Math.max(...widths) - Math.min(...widths);
      // 줄 길이 차이는 글자 두 개 폭 단위로 먼저 본다 — 대본이 끊은 자리를 지키느라 "끝없이" 한 단어만 가운데 줄에
      // 남는 것보다 고른 줄이 낫다. 차이가 비슷하면 대본이 끊은 자리를 따른다
      const score = [cuts.length, badCut, lastAlone, Math.round(ragged / (size * 2)), offMeaning, ragged];
      if (!best || better(score, best.score)) best = { cuts, score };
    }
    return best;
  };
  // 큰 크기에서 앞 단어에 기대는 말을 떼어 놓아야만 들어가면 한 단계씩 줄여 본다. 그 밖의 이유로는
  // 줄이지 않는다 — 편마다 글자 크기가 달라 보이는 것이 이 일을 시작한 이유다.
  // 끝내 없으면 들어가는 가장 큰 크기의 가장 나은 나눔을 쓴다
  let fallback: { size: number; cuts: number[] } | null = null;
  for (let size = base; size >= min; size -= 4) {
    const best = bestAt(size);
    if (!best) continue;
    fallback ??= { size, cuts: best.cuts };
    if (best.score[1] === 0) {
      fallback = { size, cuts: best.cuts };
      break;
    }
  }
  if (fallback) {
    const bounds = [0, ...fallback.cuts, n];
    return {
      size: fallback.size,
      rows: bounds.slice(0, -1).map((b, k) => Array.from({ length: bounds[k + 1] - b }, (_, j) => b + j)),
    };
  }
  // 가장 작은 크기로도 세 줄에 안 드는 훅(긴 영어 훅) — 한 줄 더 써서 고르게 나눈다
  splits = [];
  walk(1, [], maxLines + 1);
  const wider = bestAt(min);
  if (wider) {
    const bounds = [0, ...wider.cuts, n];
    return { size: min, rows: bounds.slice(0, -1).map((b, k) => Array.from({ length: bounds[k + 1] - b }, (_, j) => b + j)) };
  }
  // 그래도 안 되면 — 앞에서부터 채운다 (대본 검사가 26자를 넘으면 다시 쓰게 하므로 드물다)
  const rows: number[][] = [[]];
  for (let i = 0; i < n; i++) {
    const row = rows[rows.length - 1];
    if (row.length && rowWidth(row[0], i + 1, min) > width) rows.push([i]);
    else row.push(i);
  }
  return { size: min, rows };
}
