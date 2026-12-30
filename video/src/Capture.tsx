/**
 * 캡처 장면 — 문장이 말하는 실제 화면을 한 장씩 크게 보여 준다.
 *
 * 캡처는 녹화가 아니라 멈춘 그림이라 다시 만들어도 같은 화면이 나온다. 같은 캡처를 이어 쓰는 문장은
 * 장면을 새로 열지 않고 그 안에서 보는 자리만 천천히 옮긴다. 한 문장에 움직임은 한 번이다.
 * 캡처가 없는 문장은 무대(Stage.tsx)가 맡고, 그 앞뒤로 캡처가 사라졌다가 다시 나타난다. 훅에는 캡처를 두지 않는다.
 *
 * 가리키는 자리는 캡처를 찍을 때 화면의 글자에서 잰 값이다. 말이 그 단어에 닿으면 나머지 화면이 어두워지고
 * 가리킨 조각만 테두리를 두르고 앞으로 나온다 — 5px 테두리와 밑줄만 두던 때는 폰에서 눈에 띄지 않았다 (12/31).
 */
import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { wordIndex } from "../../scripts/stage-plan";
import type { ShortsTiming } from "../../scripts/shorts-types";
import type { ShortsTheme } from "./theme";

/** 끝에 "u"가 붙으면 글자 — 읽히는 크기까지 키운다. 없으면 카드나 줄 */
type Box = [x: number, y: number, w: number, h: number, kind?: "u"];
export type CaptureShot = {
  line: number;
  /** public/ 밑 파일 */
  img: string;
  /** 캡처의 화면 폭 (px) — view와 boxes의 단위 */
  iw: number;
  /** 보여 줄 자리 — 왼쪽, 위, 폭 */
  view: [number, number, number];
  /** 문장 동안 천천히 옮겨 갈 자리 */
  to?: [number, number, number] | null;
  boxes: Box[];
  /** 가리키기 시작할 단어 — 없으면 문장이 시작하고 0.8초 뒤 */
  cue?: { ko: string; en: string };
};

export const CAPTURE_FRAME = { x: 80, y: 180, w: 920, h: 1240 };
/** 보는 자리를 옮기는 시간 */
const MOVE = 1.0;
/** 다른 캡처로 바뀌는 시간 */
const SWAP = 0.4;
/** 캡처 묶음이 나타나고 사라지는 시간 */
const FADE = 0.35;
/** 조각이 앞으로 나오는 시간 */
const LIFT = 0.45;
/** 가리키는 동안 나머지 화면을 덮는 바탕색의 진하기 */
const DIM = 0.55;
const EDGE = 9;
/** 글자 조각이 화면에서 차지할 높이(1080 기준 px)와 키우는 한도 */
const TEXT_H = 104;
const TEXT_MAX = 2.6;
const ease = Easing.inOut(Easing.cubic);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const CaptureTrack: React.FC<{
  shots: CaptureShot[];
  timing: ShortsTiming;
  offset: number;
  /** 끝 카드가 들어오는 시각 */
  end: number;
  lang: "ko" | "en";
  th: ShortsTheme;
}> = ({ shots, timing, offset, end, lang, th }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const F = CAPTURE_FRAME;
  const sent = (line: number) => timing.sentences.find((s) => s.index === line);
  const at = (line: number) => (sent(line) ? sent(line)!.start + offset : end);
  const cueAt = (s: CaptureShot) => {
    const w = sent(s.line)?.words ?? [];
    const i = s.cue ? wordIndex(w, s.cue[lang]) : -1;
    // 화면이 자리를 다 잡은 뒤에 가리킨다
    return Math.max(at(s.line) + 0.8, i >= 0 ? w[i].start + offset - 0.1 : 0);
  };
  const list = shots.map((s, i) => ({
    ...s,
    from: at(s.line),
    till: at(s.line + 1),
    on: cueAt(s),
    /** 앞 문장도 캡처면 이어진다 */
    joined: shots[i - 1]?.line === s.line - 1,
  }));
  const i = list.findIndex((s) => t >= s.from && t < s.till);
  if (i < 0) return null;
  const cur = list[i];
  const prev = cur.joined ? list[i - 1] : undefined;
  const last = list[i + 1]?.line !== cur.line + 1;
  type Shot = (typeof list)[number];

  const viewAt = (s: Shot, p: Shot | undefined, time: number): [number, number, number] => {
    let v = s.view;
    if (p && p.img === s.img) {
      const a = p.to ?? p.view;
      const k = interpolate(time, [s.from, s.from + MOVE], [0, 1], { ...clamp, easing: ease });
      v = a.map((x, j) => x + (s.view[j] - x) * k) as [number, number, number];
    }
    if (s.to) {
      const k = interpolate(time, [s.from + 0.9, s.till - 0.5], [0, 1], { ...clamp, easing: ease });
      v = v.map((x, j) => x + (s.to![j] - x) * k) as [number, number, number];
    }
    return v;
  };

  /** 앞으로 나온 조각 */
  const piece = (s: Shot, b: Box, j: number, [x, y, w]: [number, number, number], p: number) => {
    const k = F.w / w;
    const text = b[4] === "u";
    const pad = text ? 7 : 0;
    const [bx, by, bw, bh] = [b[0] - pad, b[1] - pad * 0.6, b[2] + pad * 2, b[3] + pad * 1.2];
    const grow = text ? Math.min(TEXT_MAX, Math.max(1.3, TEXT_H / (bh * k))) : 1.03;
    const g = 1 + (grow - 1) * p;
    const W = bw * k * g;
    const H = bh * k * g;
    const fit = (c: number, size: number, max: number) => Math.min(Math.max(c - size / 2, 16), Math.max(16, max - 16 - size));
    return (
      <div
        key={j}
        style={{
          position: "absolute",
          left: W > F.w - 32 ? (F.w - W) / 2 : fit((bx + bw / 2 - x) * k, W, F.w),
          top: fit((by + bh / 2 - y) * k, H, F.h),
          width: W,
          height: H,
          overflow: "hidden",
          borderRadius: text ? 16 : 22,
          background: th.panel,
          opacity: Math.min(1, p * 2),
        }}
      >
        <Img
          src={staticFile(s.img)}
          style={{ position: "absolute", left: -bx * k * g, top: -by * k * g, width: s.iw * k * g, maxWidth: "none", ...(text ? { filter: "brightness(1.4)" } : {}) }}
        />
        <div style={{ position: "absolute", inset: 0, borderRadius: "inherit", border: `${EDGE}px solid ${th.accent}`, boxSizing: "border-box" }} />
      </div>
    );
  };

  const layer = (s: Shot, p: Shot | undefined, time: number, opacity: number, key: string) => {
    const v = viewAt(s, p, time);
    const k = F.w / v[2];
    const same = p && p.img === s.img && JSON.stringify(p.boxes) === JSON.stringify(s.boxes);
    const show = (j: number) =>
      same ? 1 : interpolate(time, [s.on + j * 0.28, s.on + j * 0.28 + LIFT], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    // 같은 캡처에서 다른 곳으로 옮길 때는 앞 문장의 어두운 막과 조각을 먼저 거둔다
    const leaving = p && p.img === s.img && !same ? interpolate(time, [s.from, s.from + 0.3], [1, 0], clamp) : 0;
    const dim = Math.max(s.boxes.length ? show(0) : 0, p?.boxes.length ? leaving : 0);
    return (
      <div key={key} style={{ position: "absolute", inset: 0, opacity, background: th.panel }}>
        <Img src={staticFile(s.img)} style={{ position: "absolute", left: -v[0] * k, top: -v[1] * k, width: s.iw * k, maxWidth: "none" }} />
        <div style={{ position: "absolute", inset: 0, background: th.bg, opacity: DIM * dim }} />
        {leaving > 0 && <div style={{ position: "absolute", inset: 0, opacity: leaving }}>{p!.boxes.map((b, j) => piece(p!, b, j, v, 1))}</div>}
        {s.boxes.map((b, j) => show(j) > 0 && piece(s, b, j, v, show(j)))}
      </div>
    );
  };

  const swapping = prev && prev.img !== cur.img;
  const mix = swapping ? interpolate(t, [cur.from, cur.from + SWAP], [0, 1], clamp) : 1;
  const alpha =
    (cur.joined ? 1 : interpolate(t, [cur.from, cur.from + FADE], [0, 1], clamp)) *
    (last ? interpolate(t, [cur.till - FADE, cur.till], [1, 0], clamp) : 1);
  return (
    <div
      style={{
        position: "absolute",
        left: F.x,
        top: F.y,
        width: F.w,
        height: F.h,
        overflow: "hidden",
        borderRadius: 28,
        border: `2px solid ${th.line}`,
        boxSizing: "border-box",
        background: th.panel,
        opacity: alpha,
      }}
    >
      {swapping && mix < 1 && layer(prev, prev.joined ? list[i - 2] : undefined, cur.from, 1, `p${i}`)}
      {layer(cur, prev, t, mix, `c${i}`)}
    </div>
  );
};
