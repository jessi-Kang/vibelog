/**
 * 캡처 장면 — 문장이 말하는 실제 화면을 한 장씩 크게 보여 준다.
 *
 * 캡처는 말하는 카드와 그 이웃만 통째로 찍은 그림이고(scripts/capture.ts), 틀이 그림의 비율을 따른다. 그래서
 * 카드가 틀에 잘리지 않고, 화면을 옮겨 가며 보여 줄 필요도 없다. 이어진 문장이 같은 그림을 쓰면 그대로 두고
 * 가리키는 곳만 바꾼다. 캡처가 없는 문장은 무대(Stage.tsx)가 맡고, 훅에는 캡처를 두지 않는다.
 *
 * 말이 그 단어에 닿으면 나머지 화면이 어두워지고 가리킨 곳에 테두리가 둘린다. 글자는 옆 글자를 덮지 않는
 * 크기까지 앞으로 나온다. 그 크기는 찍을 때 화면에서 재서 정한다.
 */
import React from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CAPTURE_AREA, CAPTURE_PACE, type CaptureFrame } from "../../scripts/capture-types";
import { wordIndex } from "../../scripts/stage-plan";
import type { ShortsScript, ShortsTiming } from "../../scripts/shorts-types";
import { pictureShift } from "./Captions";
import type { ShortsTheme } from "./theme";

/** 캡처가 있는 문장들. 훅에는 캡처를 두지 않는다 */
function shotsOf(script: Pick<ShortsScript, "lines">, lang: "ko" | "en") {
  return script.lines.flatMap((l, line) =>
    l.capture?.shot && l.scene !== "hook" ? [{ line, frame: l.capture.shot[lang], at: lang === "en" ? (l.capture.atEn ?? l.capture.at) : l.capture.at }] : [],
  );
}

/** 캡처가 나타나고 사라지는 시간 */
const FADE = 0.35;
/** 나타나며 올라오는 거리 (px) */
const RISE = 26;
/** 조각이 앞으로 나오는 시간, 여럿일 때 하나씩 나오는 사이 — 쉼을 정하는 쪽(shorts-types.ts)과 같은 값 */
const { settle: SETTLE, lift: LIFT, stagger: STAGGER } = CAPTURE_PACE;
/** 가리키는 동안 나머지 화면을 덮는 바탕색의 진하기 */
const DIM = 0.55;
const EDGE = 8;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.out(Easing.cubic);
const src = (f: CaptureFrame) => (/^https?:/.test(f.img) ? f.img : staticFile(f.img));

export const CaptureTrack: React.FC<{
  script: Pick<ShortsScript, "lines">;
  lang: "ko" | "en";
  timing: ShortsTiming;
  offset: number;
  /** 끝 카드가 들어오는 시각 */
  end: number;
  th: ShortsTheme;
}> = ({ script, lang, timing, offset, end, th }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const sent = (line: number) => timing.sentences.find((s) => s.index === line);
  const start = (line: number) => (sent(line) ? sent(line)!.start + offset : end);
  const shots = shotsOf(script, lang);
  const list = shots.map((s, i) => {
    const w = sent(s.line)?.words ?? [];
    const k = s.at ? wordIndex(w, s.at) : -1;
    const prev = shots[i - 1];
    const next = shots[i + 1];
    return {
      ...s,
      from: start(s.line),
      till: start(s.line + 1),
      // 화면이 자리를 다 잡은 뒤에 가리킨다
      on: Math.max(start(s.line) + SETTLE, k >= 0 ? w[k].start + offset - 0.1 : 0),
      /** 앞 문장과 같은 그림이면 새로 들어오지 않는다 */
      held: prev?.line === s.line - 1 && prev.frame.img === s.frame.img,
      kept: next?.line === s.line + 1 && next.frame.img === s.frame.img,
    };
  });
  const i = list.findIndex((s) => t >= s.from && t < s.till);
  if (i < 0) return null;
  const s = list[i];
  const prev = s.held ? list[i - 1] : undefined;
  const same = prev && JSON.stringify(prev.frame.marks) === JSON.stringify(s.frame.marks);
  const f = s.frame;
  const A = CAPTURE_AREA;
  const k = Math.min(A.w / f.w, A.h / f.h);
  const W = f.w * k;
  const H = f.h * k;
  // 같은 그림을 이어 쓰는 문장들은 한 자리에 둔다
  let [a, b] = [i, i];
  while (list[a].held) a--;
  while (list[b].kept) b++;
  const shift = pictureShift(script, timing, list.slice(a, b + 1).map((x) => x.line), lang, th);
  const enter = s.held ? 1 : interpolate(t, [s.from, s.from + FADE], [0, 1], { ...clamp, easing: out });
  const leave = s.kept ? 1 : interpolate(t, [s.till - 0.25, s.till], [1, 0], clamp);
  const show = (j: number) => (same ? 1 : interpolate(t, [s.on + j * STAGGER, s.on + j * STAGGER + LIFT], [0, 1], { ...clamp, easing: out }));
  // 같은 그림에서 가리키는 곳이 바뀌면 앞 문장의 표시를 먼저 거둔다
  const leaving = prev && !same ? interpolate(t, [s.from, s.from + 0.3], [1, 0], clamp) : 0;
  const dim = Math.max(f.marks.length ? show(0) : 0, prev?.frame.marks.length ? leaving : 0);

  const mark = (m: CaptureFrame["marks"][number], j: number, p: number) => {
    const at = (a: number, b: number) => (a + (b - a) * p) * k;
    const x = at(m.x, m.to.x);
    const y = at(m.y, m.to.y);
    const w = at(m.w, m.to.w);
    const h = at(m.h, m.to.h);
    const g = w / m.w;
    const r = m.text ? 12 : m.r * k;
    return (
      <React.Fragment key={j}>
        <div style={{ position: "absolute", left: x, top: y, width: w, height: h, overflow: "hidden", borderRadius: r, background: m.bg ?? th.panel, opacity: Math.min(1, p * 2), ...(m.text ? { filter: "brightness(1.4)" } : {}) }}>
          <div style={{ position: "absolute", inset: ((m.pad ?? 1) - 1) * g, overflow: "hidden" }}>
            <Img src={src(f)} style={{ position: "absolute", left: -(m.x + (m.pad ?? 1) - 1) * g, top: -(m.y + (m.pad ?? 1) - 1) * g, width: f.w * g, maxWidth: "none" }} />
          </div>
        </div>
        {/* 테두리는 조각 바깥에 둘러 안의 글자를 가리지 않는다 */}
        <div
          style={{
            position: "absolute",
            left: x - EDGE,
            top: y - EDGE,
            width: w + EDGE * 2,
            height: h + EDGE * 2,
            borderRadius: r + EDGE,
            border: `${EDGE}px solid ${th.accent}`,
            boxSizing: "border-box",
            opacity: Math.min(1, p * 2),
          }}
        />
      </React.Fragment>
    );
  };

  return (
    <div
      style={{
        position: "absolute",
        left: A.x + (A.w - W) / 2,
        top: A.y + (A.h - H) / 2 + shift + RISE * (1 - enter),
        width: W,
        height: H,
        opacity: enter * leave,
      }}
    >
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: 28, background: th.panel }}>
        <Img src={src(f)} style={{ width: W, height: H }} />
        <div style={{ position: "absolute", inset: 0, background: th.bg, opacity: DIM * dim }} />
      </div>
      <div style={{ position: "absolute", inset: 0, borderRadius: 28, border: `2px solid ${th.line}`, boxSizing: "border-box" }} />
      {leaving > 0 && prev!.frame.marks.map((m, j) => mark(m, j, leaving))}
      {f.marks.map((m, j) => show(j) > 0 && mark(m, j, show(j)))}
    </div>
  );
};
