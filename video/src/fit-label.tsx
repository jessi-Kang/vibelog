/**
 * 다이어그램 라벨의 글자 크기와 줄 나눔을 실제 글꼴 폭으로 정한다 (12/11).
 *
 * 전에는 글자마다 정해 둔 폭(한글 1, 숫자 0.62…)으로 어림해 크기를 줄이고 줄바꿈은 브라우저(keep-all·pretty)에
 * 맡겼다. 어림이 틀리면 칸에 들어갈 라벨이 "마지막 지역 / 하나"처럼 낱말 하나만 다음 줄로 떨어지거나, 필요 없이
 * 작아졌다. 렌더는 브라우저 안에서 돌므로 캔버스로 실제 폭을 잰다.
 *
 * 순서: ① 한 줄 — 글자를 85%까지만 줄여 들어가면 한 줄로 둔다(조금 넘친다고 낱말 하나를 떨구지 않는다)
 * ② 두 줄 — 띄어쓰기 자리 중 두 줄이 모두 들어가고 긴 줄이 가장 짧은 곳에서 끊는다. 라벨은 짧은 이름이라
 *    한 덩어리 말을 가를 일이 적고, 한쪽만 긴 줄보다 읽기 쉽다. 60%까지 줄여 본다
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
  // 낱말 하나가 칸보다 넓거나 세 줄이 필요한 라벨 — 가장 작은 크기로 채워 접는다
  const size = Math.ceil(base * 0.6);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && fits(`${last} ${w}`, size)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  // 그래도 넘치는 한 낱말은 크기를 더 줄여 한 줄에 넣는다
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
