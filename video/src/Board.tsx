/**
 * Board — 한 판에 단계를 이어 그리는 장면 (12/21 시안 C안).
 *
 * 문장마다 그림·아이콘이 떴다 사라지면 이야기가 어디까지 왔는지 보이지 않았고, 같은 그림이 2–4문장 머물면
 * 화면이 멈춘 것처럼 보였다. 판은 편 하나에 하나다 — 대본이 이야기를 3–5칸(ShortsScript.board)으로 줄이고,
 * 문장의 step이 그 칸을 밝힌다. 처음 밝히는 칸은 그때 그려지고(앞 칸에서 선이 내려온 뒤 칸이 커지며 들어온다),
 * 지난 칸은 옅게 남는다. 단계를 건너뛰면 사이 칸을 차례로 그린다.
 *
 * 판이 중간에 다른 장면(다이어그램·화면·삽질 카드)에 자리를 내줬다가 돌아와도 이미 그린 칸은 그대로다 —
 * 칸을 그린 시각을 편 전체의 step 기록(events)에서 계산한다.
 */
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { ShortsBoard } from "../../scripts/shorts-types";
import { FONT_SANS, type ShortsTheme } from "./theme";
import { BoxIcon } from "./IconScene";
import { fitLines, Fitted } from "./fit-label";

/** 무대 가운데 — 다이어그램과 같은 자리 (ShipIt이 통째로 올린다) */
const CY = 1020;
const W = 860;
const H = 156;
const GAP = 84;
const FONT = 50;
const ICON = 56;
const PAD = 46;
/** 칸 하나를 그리는 시간 — 선이 내려오고(LINE) 칸이 들어온다(NODE) */
const LINE = 0.28;
const NODE = 0.5;
/** 단계를 건너뛰면 사이 칸을 이 간격으로 차례로 그린다 */
const STAGGER = 0.32;
/** 밝은 칸이 옮겨 가는 시간 */
const SHIFT = 0.32;

const clamp01 = (p: number) => Math.min(1, Math.max(0, p));
const ease = (p: number) => 1 - Math.pow(1 - clamp01(p), 2);
/** 빠르게 붙고 천천히 멈추는 곡선 — 누르기 장면과 같은 느낌, 넘치지 않는다 (cubic-bezier(.22,1,.36,1) 근사) */
const glide = (p: number) => 1 - Math.pow(1 - clamp01(p), 3.6);
/** 판이 다음 칸으로 옮겨 가는 시간 */
const MOVE = 0.75;
/** 펼친 칸·접은 칸 높이 (motion "expand") */
const H_OPEN = 280;
const H_SHUT = 118;
// 다이어그램 칸과 같은 등장 — 78%에서 커지며 살짝 넘쳤다 돌아온다 (Diagram.tsx back)
const back = (p: number, c = 2.2): number => {
  const x = clamp01(p) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
};

/** 배경과 강조색을 섞은 불투명 색 — 반투명이면 뒤 선이 비친다 */
function tint(th: ShortsTheme, ratio = 0.14): string {
  const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [br, bg, bb] = hex(th.bg);
  const [ar, ag, ab] = hex(th.accent);
  const mix = (b: number, a: number) => Math.round(b + (a - b) * ratio);
  return `rgb(${mix(br, ar)}, ${mix(bg, ag)}, ${mix(bb, ab)})`;
}

export interface BoardEvent {
  /** 화면 시각(초) — 이 문장이 시작될 때 */
  at: number;
  step: number;
}

/** 칸마다 처음 그려지는 시각 — 편 전체의 step 기록에서 */
export function revealTimes(events: BoardEvent[], n: number): number[] {
  const out = Array<number>(n).fill(Infinity);
  let max = -1;
  for (const ev of events) {
    if (ev.step <= max) continue;
    for (let k = max + 1; k <= ev.step && k < n; k++) out[k] = ev.at + (k - max - 1) * STAGGER;
    max = ev.step;
  }
  return out;
}

export const BoardScene: React.FC<{
  board: ShortsBoard;
  events: BoardEvent[];
  th: ShortsTheme;
  lang: "ko" | "en";
  /** 움직임 — camera: 판이 지금 칸을 따라 내려가고, expand: 지금 칸이 크게 펼쳐진다. 없으면 칸만 켜진다 */
  motion?: "camera" | "expand";
}> = ({ board, events, th, lang, motion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const n = board.steps.length;
  const reveal = revealTimes(events, n);
  const past = events.filter((e) => e.at <= t + 1e-6);
  const curEv = past[past.length - 1] ?? events[0];
  const cur = curEv?.step ?? 0;
  // 밝힘이 옮겨 가는 시각 — 지금 칸을 처음 그리는 중이면 다 그린 뒤에
  let curAt = curEv?.at ?? 0;
  let prev = -1;
  for (let i = past.length - 2; i >= 0; i--) {
    if (past[i].step !== cur) {
      prev = past[i].step;
      curAt = past[i + 1].at;
      break;
    }
  }
  curAt = Math.max(curAt, reveal[cur] + LINE);
  const shift = ease((t - curAt) / SHIFT);
  const move = prev < 0 ? 1 : glide((t - curAt) / MOVE);
  const litOf = (k: number) =>
    k === cur ? (prev < 0 ? 1 : motion ? move : shift) : k === prev ? 1 - (motion ? move : shift) : 0;

  // 칸 높이 — expand면 지금 칸이 펼쳐지고 나머지는 접힌다 (높이 합은 거의 그대로라 판이 흔들리지 않는다)
  const hOf = (k: number) => (motion === "expand" ? H_SHUT + (H_OPEN - H_SHUT) * litOf(k) : H);
  const ys: number[] = [];
  let acc = 0;
  for (let k = 0; k < n; k++) {
    ys.push(acc);
    acc += hOf(k) + GAP;
  }
  const total = acc - GAP;
  const top = CY - total / 2;
  const left = (1080 - W) / 2;
  const radius = Math.min(th.radius, 30);
  // camera: 지금 칸의 가운데를 무대 가운데로 — 옮겨 가는 동안 두 칸 사이를 미끄러진다
  const SCALE = 1.2;
  const centerOf = (k: number) => top + ys[k] + hOf(k) / 2;
  const focusY = prev < 0 ? centerOf(cur) : centerOf(prev) + (centerOf(cur) - centerOf(prev)) * move;
  const wrap: React.CSSProperties =
    motion === "camera"
      ? { transformOrigin: `540px ${focusY}px`, transform: `translateY(${CY - focusY}px) scale(${SCALE})` }
      : {};
  // 옮겨 갈 때 선을 따라 내려가는 점 — 칸 사이(선 위)에서만 보인다
  const dotY = prev < 0 || move >= 1 ? null : centerOf(prev) + (centerOf(cur) - centerOf(prev)) * move;
  const inGap =
    dotY != null &&
    ys.every((y0, k) => dotY < top + y0 - 4 || dotY > top + y0 + hOf(k) + 4);

  return (
    <div style={{ position: "absolute", inset: 0, ...wrap }}>
      {motion && inGap && (
        <div
          style={{
            position: "absolute",
            left: 540 - 13,
            top: dotY! - 13,
            width: 26,
            height: 26,
            borderRadius: 13,
            background: th.accent,
            zIndex: 2,
          }}
        />
      )}
      {board.steps.map((s, k) => {
        const r = reveal[k];
        if (!(t >= r)) return null;
        const y = top + ys[k];
        const h = hOf(k);
        const lineP = k === 0 ? 1 : ease((t - r) / LINE);
        const nodeP = (t - r - (k === 0 ? 0 : LINE * 0.6)) / NODE;
        const lit = litOf(k);
        const label = (lang === "en" ? s.labelEn || s.label : s.label) ?? "";
        const big = motion === "expand" ? litOf(k) : 0;
        const iconSize = ICON + (104 - ICON) * big;
        const fit = fitLines(label, FONT, W - PAD * 2 - iconSize - 18);
        const fontSize = fit.size * (1 + 0.16 * big);
        // 켜지는 순간 한 번 퍼지는 테두리 — 되풀이하지 않는다
        const ringP = k === cur && prev >= 0 && motion ? (t - curAt - MOVE * 0.55) / 0.6 : -1;
        const face = (on: boolean): React.CSSProperties => ({
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          padding: `0 ${PAD}px`,
          borderRadius: radius,
          border: `3px solid ${on ? th.accent : th.line}`,
          background: on ? tint(th) : th.panel,
          color: on ? th.ink : th.muted,
          fontFamily: FONT_SANS,
          fontWeight: 700,
          fontSize,
          lineHeight: 1.15,
          wordBreak: "keep-all",
        });
        return (
          <React.Fragment key={k}>
            {k > 0 && (
              <div
                style={{
                  position: "absolute",
                  left: 540 - 2,
                  top: y - GAP,
                  zIndex: 1,
                  width: 4,
                  height: GAP * lineP,
                  background: lit > 0 ? th.accent : th.line,
                  opacity: lit > 0 ? 0.35 + 0.65 * lit : 1,
                }}
              />
            )}
            <div
              style={{
                position: "absolute",
                left,
                top: y,
                width: W,
                height: h,
                opacity: clamp01(nodeP * 1.8),
                transform: `scale(${0.78 + 0.22 * back(nodeP)})`,
              }}
            >
              <div style={face(false)}>
                <BoxIcon icon={s.icon} color={th.muted} size={iconSize} />
                <Fitted fit={fit} />
              </div>
              <div style={{ ...face(true), opacity: lit }}>
                <BoxIcon icon={s.icon} color={th.accent} size={iconSize} />
                <Fitted fit={fit} />
              </div>
              {ringP > 0 && ringP < 1 && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: radius,
                    border: `3px solid ${th.accent}`,
                    opacity: 0.7 * (1 - ringP),
                    transform: `scale(${1 + 0.07 * glide(ringP)}, ${1 + (0.07 * W * glide(ringP)) / h})`,
                  }}
                />
              )}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};
