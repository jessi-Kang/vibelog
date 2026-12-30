/**
 * 캡처 장면 — 문장이 말하는 실제 화면을 한 장씩 크게 보여 준다.
 *
 * 캡처는 녹화가 아니라 멈춘 그림이라 다시 만들어도 같은 화면이 나온다. 같은 캡처를 이어 쓰는 문장은
 * 장면을 새로 열지 않고 그 안에서 보는 자리만 천천히 옮긴다. 한 문장에 움직임은 한 번이다.
 * 가리키는 테두리는 캡처를 찍을 때 화면의 글자에서 잰 자리에만 그린다.
 */
import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { ShortsTiming } from "../../scripts/shorts-types";
import type { ShortsTheme } from "./theme";

/** 끝에 "u"가 붙으면 글자 밑줄, 없으면 카드나 줄의 테두리 */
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
};

export const CAPTURE_FRAME = { x: 80, y: 180, w: 920, h: 1240 };
/** 보는 자리를 옮기는 시간 */
const MOVE = 1.0;
/** 다른 캡처로 바뀌는 시간 */
const SWAP = 0.4;
const ease = Easing.inOut(Easing.cubic);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const CaptureTrack: React.FC<{
  shots: CaptureShot[];
  timing: ShortsTiming;
  offset: number;
  /** 끝 카드가 들어오는 시각 */
  end: number;
  /** 훅 문장에서는 헤드라인 아래로 내려 둔다 */
  hookY?: number;
  th: ShortsTheme;
}> = ({ shots, timing, offset, end, hookY = 0, th }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const at = (line: number) => (timing.sentences.find((s) => s.index === line)?.start ?? 0) + offset;
  const list = shots.map((s, i) => ({ ...s, from: at(s.line), till: shots[i + 1] ? at(shots[i + 1].line) : end }));
  let i = 0;
  while (i + 1 < list.length && t >= list[i + 1].from) i++;
  const cur = list[i];
  const prev = list[i - 1];
  const F = CAPTURE_FRAME;
  if (t < list[0].from - 0.5 || t >= end) return null;

  const viewAt = (s: (typeof list)[number], p: typeof prev, time: number): [number, number, number] => {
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
  const layer = (s: (typeof list)[number], p: typeof prev, time: number, opacity: number, key: string) => {
    const [x, y, w] = viewAt(s, p, time);
    const k = F.w / w;
    const same = p && p.img === s.img && JSON.stringify(p.boxes) === JSON.stringify(s.boxes);
    return (
      <div key={key} style={{ position: "absolute", inset: 0, opacity }}>
        <Img src={staticFile(s.img)} style={{ position: "absolute", left: -x * k, top: -y * k, width: s.iw * k }} />
        {s.boxes.map((b, j) => {
          const show = same ? 1 : interpolate(time, [s.from + 1.0 + j * 0.35, s.from + 1.35 + j * 0.35], [0, 1], clamp);
          if (b[4] === "u") {
            return (
              <div
                key={j}
                style={{
                  position: "absolute",
                  left: (b[0] - x) * k,
                  top: (b[1] + b[3] - y) * k + 4,
                  width: b[2] * k * show,
                  height: 8,
                  borderRadius: 4,
                  background: th.accent,
                }}
              />
            );
          }
          return (
            <div
              key={j}
              style={{
                position: "absolute",
                left: (b[0] - x) * k - 5,
                top: (b[1] - y) * k - 5,
                width: b[2] * k + 10,
                height: b[3] * k + 10,
                border: `5px solid ${th.accent}`,
                borderRadius: 18,
                boxSizing: "border-box",
                opacity: show,
              }}
            />
          );
        })}
      </div>
    );
  };
  const swapping = prev && prev.img !== cur.img;
  const mix = swapping ? interpolate(t, [cur.from, cur.from + SWAP], [0, 1], clamp) : 1;
  const second = list[1]?.from ?? 0;
  const drop = hookY * (1 - interpolate(t, [second - 0.75, second - 0.05], [0, 1], { ...clamp, easing: ease }));
  const alpha =
    interpolate(t, [list[0].from - 0.5, list[0].from], [0, 1], clamp) * interpolate(t, [end - 0.4, end], [1, 0], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: F.x,
        top: F.y + drop,
        width: F.w,
        height: Math.min(F.h, 1740 - F.y - drop),
        overflow: "hidden",
        borderRadius: 28,
        border: `2px solid ${th.line}`,
        boxSizing: "border-box",
        background: th.panel,
        opacity: alpha,
      }}
    >
      {swapping && mix < 1 && layer(prev, list[i - 2], cur.from, 1, `p${i}`)}
      {layer(cur, prev, t, mix, `c${i}`)}
    </div>
  );
};
