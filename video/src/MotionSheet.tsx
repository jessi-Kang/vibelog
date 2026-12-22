/**
 * MotionSheet — **검수용** 컴포지션. 발행 파이프라인은 쓰지 않는다.
 *
 * 쇼츠가 같은 그림을 띄워 둔 채 한 문장(4–6초)을 말해 심심했다. 한 문장 안에서도 말한 단어에 맞춰 화면이
 * 바뀌는 연출 여섯 가지를 12/20 vibelog 편 앞부분(문장 1–6, 저장된 음성 그대로)에 얹어 본다 (12/22 시안).
 *   ① 말 따라 컷        단어가 나오는 순간 물건이 하나씩 들어온다
 *   ② 물건이 움직인다    문서가 서랍에 들어가 잠기고, 카메라가 옆 화면으로 넘어간다
 *   ③ 이어지는 여정      판을 멀리서 보며 문서가 서랍 → 서버 → 탭으로 날아간다
 *   ④ 같은 물건 확대     ③의 브라우저가 그대로 커져 화면이 되고, 말한 곳(오른쪽 위)으로 다가간다
 *   ⑤ 질문 장면 전환     원이 열리며 바탕이 바뀌고 물음표가 찍힌다
 *   ⑥ 숫자와 시간       물음표의 원이 시계 고리가 되어 돌고 숫자가 올라간다
 * 움직임은 모두 빠르게 붙고 천천히 멈추는 곡선 하나(넘치지 않음) — 잔흔들림·떠다니기는 쓰지 않는다.
 *
 * 렌더: cd video && npx remotion render MotionSheet out.mp4 --props=<12/20 ShipIt props 파일>
 */
import React from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { ShortsScript, ShortsTiming } from "../../scripts/shorts-types";
import { Captions } from "./Captions";
import { Background } from "./Scenes";
import { FONT_MONO, FONT_SANS, getTheme, type ShortsTheme } from "./theme";

/** 시안이 시작하는 화면 시각(초) — 문장 1 직전 */
export const MOTION_START = 6.2;
export const MOTION_END = 34.6;
/** 화면 시각 = 오디오 시각 + 이 값 (콜드오픈 2초 + 0.5초) */
const OFF = 2.5;

const c01 = (p: number) => Math.min(1, Math.max(0, p));
const glide = (p: number) => 1 - Math.pow(1 - c01(p), 3.6);
/** 오디오 시각 s부터 d초 동안 0→1 */
const P = (a: number, s: number, d = 0.5) => glide((a - s) / d);
const lerp = (x: number, y: number, p: number) => x + (y - x) * p;

export type MotionSheetProps = {
  script: ShortsScript;
  timing: ShortsTiming;
  /** 한 편 전체 — 앞(콜드오픈·훅)과 끝 카드는 발행본 영상을 그대로 쓰고, 그 사이를 이 연출로 그린다 */
  full?: boolean;
  /** 자막·화면 글자·박자의 언어. 박자는 한국어 단어 시각으로 적어 두고 영어판은 EN_ANCHORS로 옮긴다 */
  lang?: "ko" | "en";
  /** 전체판 끝 시각(초) — 발행본 영상 길이 */
  fullEnd?: number;
  /** 전체판에서 끝 카드(발행본)로 넘기는 화면 시각 — 그 전에 연출 장면이 다 흐려진다 */
  tailSec?: number;
};

/**
 * 한국어 오디오 시각 ↔ 영어 오디오 시각 짝 (12/20 편). 연출 박자는 한국어 단어 시각으로 적혀 있어서,
 * 영어판은 지금 시각을 이 짝 사이에서 선형으로 옮겨 한국어 시각으로 바꾼 뒤 같은 장면을 그린다.
 * 두 말의 어순이 다른 문장은 순서가 뒤집히지 않는 단어만 짝지었다 (문장 시작·끝은 모두 넣는다).
 */
const EN_ANCHORS: [number, number][] = [
  [0, 0], [3.2, 2.64],
  [4.2, 3.64], [4.96, 4.84], [6.44, 6.76], [7.72, 7.0],
  [8.44, 7.56], [10.12, 9.4], [10.6, 9.8], [11.64, 10.96], [12.36, 11.48], [13.24, 11.8],
  [13.96, 12.36], [14.92, 12.96], [15.6, 14.12], [18.36, 15.32], [19.0, 16.36],
  [19.8, 16.96], [20.52, 17.48], [22.0, 18.44], [22.92, 19.36], [23.48, 19.56], [23.96, 20.36], [24.8, 21.08], [25.72, 21.72],
  [26.56, 22.28], [26.92, 22.92], [28.24, 23.68], [28.52, 24.44], [28.92, 24.84],
  [29.64, 25.39], [30.24, 26.23], [31.64, 26.79],
  [32.64, 28.39], [33.08, 28.79], [33.8, 30.23], [35.84, 31.79], [35.9, 32.07], [37.04, 32.87], [37.84, 33.39], [38.72, 34.63], [38.96, 35.11], [40.32, 35.83],
  [41.04, 36.47], [42.24, 37.35], [43.36, 38.55], [45.44, 39.27], [46.64, 41.03],
  [47.44, 41.58], [48.24, 42.14], [48.64, 42.58], [49.6, 42.94], [51.04, 44.62], [52.56, 46.38],
  [53.28, 46.93], [57.52, 50.66],
];
/** 영어 오디오 시각 → 한국어 오디오 시각 */
function koTime(t: number, lang: "ko" | "en"): number {
  if (lang === "ko") return t;
  const A = EN_ANCHORS;
  if (t <= A[0][1]) return A[0][0] + (t - A[0][1]);
  for (let i = 1; i < A.length; i++) {
    const [k0, e0] = A[i - 1];
    const [k1, e1] = A[i];
    if (t <= e1) return k0 + ((t - e0) / (e1 - e0)) * (k1 - k0);
  }
  const [kl, el] = A[A.length - 1];
  return kl + (t - el);
}

/** 화면 글자 — 언어마다 */
const TEXT = {
  ko: { principles: "디자인 원칙", system: "디자인 시스템", version: "버전", updated: "갱신일", min: "분", rows: "줄+", cols: ["이름", "크기", "색"] },
  en: { principles: "Principles", system: "System", version: "Version", updated: "Updated", min: " min", rows: " rows+", cols: ["Name", "Size", "Color"] },
};
type Words = (typeof TEXT)["ko"];
const WordsCtx = React.createContext<Words>(TEXT.ko);
const useWords = () => React.useContext(WordsCtx);
/** 전체판에서 발행본으로 넘기는 화면 시각 — 훅이 끝난 뒤, 끝 카드가 들어오기 직전 */
export const FULL_HEAD = 6.2;
export const FULL_TAIL = 55.4;
export const FULL_END = 63.34;

/* ---------- 부품 ---------- */

// 크기는 transform으로 줄이지 않고 치수를 직접 계산한다 — 통째로 줄이면 테두리와 줄이 머리카락처럼 가늘어졌다.
// 테두리는 3px 그대로, 줄은 6px 아래로 내려가지 않고, 작아지면 줄 수를 줄인다
const Doc: React.FC<{ th: ShortsTheme; x: number; y: number; s?: number; o?: number; pen?: number }> = ({
  th,
  x,
  y,
  s = 1,
  o = 1,
  pen = 0,
}) => {
  const w = 220 * s;
  const h = 280 * s;
  const rows = s < 0.6 ? [0.9, 0.6] : [0.95, 0.8, 0.9, 0.6];
  const last = rows.length - 1;
  const padX = Math.max(14, 28 * s);
  const padY = Math.max(16, 34 * s);
  return (
    <div
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        opacity: o,
        borderRadius: Math.max(12, 22 * s),
        background: th.panel2,
        border: `3px solid ${th.accent}`,
        padding: `${padY}px ${padX}px`,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ height: Math.max(10, 22 * s), width: "70%", borderRadius: 99, background: th.accent }} />
      {rows.map((rw, i) => (
        <div
          key={i}
          style={{
            height: Math.max(6, 14 * s),
            borderRadius: 99,
            width: `${rw * 100 * (i === last ? Math.max(0.0001, 1 - pen) + pen * 1.4 : 1)}%`,
            maxWidth: "100%",
            background: i === last && pen > 0 ? th.accent : th.line,
          }}
        />
      ))}
    </div>
  );
};

const Tag: React.FC<{ th: ShortsTheme; text: string; o: number }> = ({ th, text, o }) => (
  <div
    style={{
      position: "absolute",
      top: 168,
      left: 0,
      right: 0,
      display: "flex",
      justifyContent: "center",
      opacity: o,
    }}
  >
    <div
      style={{
        fontFamily: FONT_SANS,
        fontSize: 30,
        fontWeight: 700,
        color: th.accentInk,
        background: th.accent,
        // 한글 잉크가 줄 상자 가운데보다 2px 아래 앉아(잰 값 위 20·아래 16) 위아래 안쪽 여백을 2px씩 바꾼다
        padding: "8px 26px 12px",
        borderRadius: 30,
      }}
    >
      시안 {text}
    </div>
  </div>
);

const Browser: React.FC<{
  th: ShortsTheme;
  x: number;
  y: number;
  w: number;
  h: number;
  children?: React.ReactNode;
  lit?: number;
  /** 안쪽 치수 배율 — 키울 때 transform 대신 치수를 곱한다. 테두리는 늘 3px */
  k?: number;
}> = ({ th, x, y, w, h, children, lit = 0, k = 1 }) => (
  <div
    style={{
      position: "absolute",
      left: x - w / 2,
      top: y - h / 2,
      width: w,
      height: h,
      borderRadius: 28 * k,
      background: th.panel,
      border: `3px solid ${lit > 0.5 ? th.accent : th.line}`,
      overflow: "hidden",
    }}
  >
    <div style={{ height: 58 * k, borderBottom: `3px solid ${th.line}`, display: "flex", alignItems: "center", gap: 14 * k, paddingLeft: 21 * k }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ width: 16 * k, height: 16 * k, borderRadius: 8 * k, background: th.line }} />
      ))}
    </div>
    <div style={{ position: "absolute", left: 0, right: 0, top: 58 * k + 3, bottom: 0 }}>{children}</div>
  </div>
);

const LockMark: React.FC<{ th: ShortsTheme; x: number; y: number; s: number; color?: string }> = ({
  th,
  x,
  y,
  s,
  color,
}) => (
  <svg
    viewBox="0 0 24 24"
    width={120 * s}
    height={120 * s}
    style={{ position: "absolute", left: x - 60 * s, top: y - 60 * s }}
    fill="none"
    stroke={color ?? th.accent}
    // 키우고 줄여도 화면에서 연결선·테두리와 같은 굵기(4px)
    strokeWidth={0.8 / s}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
    <path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0-2 0m-3-5V7a4 4 0 1 1 8 0v4" />
  </svg>
);

/* ---------- 장면 ---------- */

/** 장면 묶음을 올리는 거리 — 렌더한 화면의 잉크 범위를 재서 정했다 (12/22) */
function liftOf(scene: number, a: number): number {
  switch (scene) {
    case 1:
    case 2:
      return -130;
    case 3:
      return lerp(-130, -72, P(a, 13.8, 0.8));
    case 4:
      return lerp(-72, -110, P(a, 19.7, 0.7));
    case 5:
      return -130;
    default:
      return lerp(-130, -203, P(a, 29.5, 0.6));
  }
}

export const MotionSheet: React.FC<MotionSheetProps> = (props) => {
  const { script, timing, full } = props;
  const { fps } = useVideoConfig();
  if (full) return <Full {...props} />;
  return (
    <AbsoluteFill>
      <Sequence from={-Math.round(MOTION_START * fps)}>
        <Inner script={script} timing={timing} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Full: React.FC<MotionSheetProps> = ({ script, timing, lang = "ko", fullEnd = FULL_END }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  // 앞은 훅 문장이 끝나고 첫 본문 문장 0.5초 전까지, 뒤는 마지막 문장(끝 카드)이 시작하는 때부터 발행본을 쓴다.
  // 그보다 일찍 넘기면 발행본의 앞 장면(달력 아이콘)이 흐려지며 비쳤다 — 그 장면은 끝 문장 시작에 다 사라진다
  const S = timing.sentences;
  const headSec = S[1].start + OFF - 0.5;
  const tailSec = S[S.length - 1].start + OFF + 0.02;
  const head = Math.round(headSec * fps);
  const tail = Math.round(tailSec * fps);
  const X = 0.3; // 이어 붙이는 곳은 0.3초 겹쳐 흐려 넘긴다
  const src = staticFile(`bm-orig.${lang}.mp4`);
  return (
    <AbsoluteFill>
      <Inner script={script} timing={timing} lang={lang} fullEnd={fullEnd} full tailSec={tailSec} />
      <Sequence durationInFrames={head + Math.round(X * fps)}>
        <AbsoluteFill style={{ opacity: 1 - c01((t - headSec) / X) }}>
          <OffthreadVideo src={src} muted />
        </AbsoluteFill>
      </Sequence>
      <Sequence from={tail}>
        <AbsoluteFill style={{ opacity: c01((t - tailSec) / X) }}>
          <OffthreadVideo src={src} startFrom={tail} muted />
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};

const fmtT = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** 발행본과 같은 머리글·진행 막대·바닥글 (ShipIt과 같은 자리·크기) */
const Chrome: React.FC<{ th: ShortsTheme; script: ShortsScript; t: number; end: number }> = ({ th, script, t, end }) => (
  <>
    <div
      style={{
        position: "absolute",
        top: 88,
        left: 80,
        right: 80,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        fontFamily: FONT_MONO,
        fontSize: 30,
        fontWeight: 700,
        letterSpacing: "0.08em",
        color: th.muted,
        textTransform: "uppercase",
      }}
    >
      <span>
        <span style={{ color: th.accent }}>vibelog</span> · day {String(script.day).padStart(2, "0")}
      </span>
      <span style={{ border: `2px solid ${th.line}`, borderRadius: th.badgeRadius, padding: "10px 24px", color: th.ink }}>ship it</span>
    </div>
    <div style={{ position: "absolute", left: 80, right: 80, bottom: 110, height: 8, background: th.line, borderRadius: 99, overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${Math.min(100, (t / end) * 100)}%`, background: th.accent }} />
    </div>
    <div
      style={{
        position: "absolute",
        left: 80,
        right: 80,
        bottom: 44,
        display: "flex",
        justifyContent: "space-between",
        fontFamily: FONT_MONO,
        fontSize: 24,
        color: th.muted,
        letterSpacing: "0.06em",
      }}
    >
      <span>© {script.date.slice(0, 4)} vibelog · Jessi</span>
      <span>
        {fmtT(t)} / {fmtT(end)}
      </span>
    </div>
  </>
);

const Inner: React.FC<MotionSheetProps> = ({ script, timing, full, lang = "ko", fullEnd = FULL_END, tailSec }) => {
  const th = getTheme(script.theme);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = koTime(frame / fps - OFF, lang); // 오디오 시각 (한국어 박자 기준)
  const scene =
    a < 8.3 ? 1 : a < 13.8 ? 2 : a < 19.7 ? 3 : a < 26.4 ? 4 : a < 29.5 ? 5 : a < 32.3 ? 6 : a < 47.1 ? 7 : 9;
  const tags = ["", "① 말 따라 컷", "② 물건이 움직인다", "③ 이어지는 여정", "④ 같은 물건 확대", "⑤ 질문 장면 전환", "⑥ 숫자와 시간"];
  const starts = [0, 4.0, 8.3, 13.8, 19.7, 26.4, 29.5];
  const tagO = P(a, starts[scene], 0.3);

  return (
    <WordsCtx.Provider value={TEXT[lang]}>
    <AbsoluteFill style={{ background: th.bg }}>
      <Background th={th} />
      {/* 장면마다 그림 묶음을 위 알약 아래(231)와 자막 위(1607) 사이 가운데보다 30px 위(시각 중심)에 둔다 —
          잉크 범위를 재서 정한 값. 이어지는 장면은 앞 장면 값에서 옮겨 가 같은 물건이 튀지 않는다 */}
      <AbsoluteFill style={{ transform: `translateY(${liftOf(scene, a)}px)` }}>
        {scene === 1 && <S1 th={th} a={a} />}
        {scene === 2 && <S2 th={th} a={a} />}
        {scene === 3 && (
          // 서랍·서버·브라우저 묶음 잉크가 80–909로 가운데보다 45px 왼쪽이라, 서랍이 물러나는 동안 오른쪽으로 옮긴다
          <AbsoluteFill style={{ transform: `translateX(${45 * P(a, 13.8, 0.8)}px)` }}>
            <S3 th={th} a={a} />
          </AbsoluteFill>
        )}
        {scene === 4 && (
          <AbsoluteFill>
            <S4 th={th} a={a} />
          </AbsoluteFill>
        )}
        {scene === 5 && <S5 th={th} a={a} />}
        {scene === 6 && <S6 th={th} a={a} />}
      </AbsoluteFill>
      {scene === 7 && <S78 th={th} a={a} />}
      {/* 표가 사라지는 동안 문서가 들어와 빈 화면이 끼지 않게 겹쳐 그린다 */}
      {a >= 46.85 && (
        <AbsoluteFill style={{ opacity: tailSec ? 1 - c01((frame / fps - (tailSec - 0.45)) / 0.45) : 1 }}>
          <S9 th={th} a={a} />
        </AbsoluteFill>
      )}
      {full ? <Chrome th={th} script={script} t={frame / fps} end={fullEnd} /> : <Tag th={th} text={tags[scene] ?? ""} o={tagO} />}
      <Captions script={script} timing={timing} lang={lang} th={th} offsetSec={OFF} />
    </AbsoluteFill>
    </WordsCtx.Provider>
  );
};

/** ① 스터디노트 영상은(4.2) … 디자인 문서를(6.04) 따라(6.84) 만들거든요 */
const S1: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const v = P(a, 4.2, 0.55);
  const d = P(a, 6.04, 0.5);
  const line = P(a, 6.84, 0.45);
  // 혼자 있을 땐 가운데, 문서가 들어오면 왼쪽으로 비켜 둘이 한 묶음으로 가운데에 선다
  const vx = d > 0 ? lerp(540, 330, d) : lerp(1300, 540, v);
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: vx - 160,
          top: 1020 - 280,
          width: 320,
          height: 560,
          borderRadius: 40,
          border: `4px solid ${th.ink}`,
          background: th.panel,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={110} height={110} viewBox="0 0 24 24">
          <path d="M7 4v16l13-8z" fill={th.ink} />
        </svg>
      </div>
      {/* 따라 — 문서에서 영상으로 선이 그어진다 */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <line
          x1={640}
          y1={1020}
          x2={lerp(640, 524, line)}
          y2={1020}
          stroke={th.accent}
          strokeWidth={6}
          strokeLinecap="round"
          opacity={line > 0 ? 1 : 0}
        />
        {line > 0.95 && <path d="M542 996 L520 1020 L542 1044" fill="none" stroke={th.accent} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
      <Doc th={th} x={780} y={lerp(700, 1020, d)} o={c01(d * 2)} />
    </>
  );
};

/** ② 그 문서가(9.52) 비공개(10.12) 레포에 있어서 / 사이트에서는(11.64) 볼 수 없었습니다(12.6) */
const S2: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const toCenter = P(a, 8.44, 0.6);
  const box = P(a, 9.5, 0.45);
  const bz = 0.85 + 0.15 * box;
  const sink = P(a, 10.3, 0.55);
  const lock = P(a, 10.85, 0.35);
  const pan = P(a, 11.55, 0.7);
  const strike = P(a, 12.55, 0.4);
  const dx = -1080 * pan;
  return (
    <div style={{ position: "absolute", inset: 0, transform: `translateX(${dx}px)` }}>
      {/* 서랍 앞판이 문서보다 위에 그려져 문서가 안으로 들어간다 */}
      <div style={{ position: "absolute", inset: 0, clipPath: sink > 0 ? `inset(0 0 ${1920 - 1030}px 0)` : undefined }}>
        <Doc th={th} x={lerp(780, 540, toCenter)} y={sink > 0 ? lerp(890, 1150, sink) : lerp(1020, 890, toCenter)} />
      </div>
      {/* 서랍 — 아래에서 밀려 올라오지 않고 제자리에서 커지며 나타난다 (자막 밑을 지나가면 엉성했다) */}
      <div
        style={{
          position: "absolute",
          // 커지는 동안 테두리 4px 그대로 — transform으로 키우면 테두리도 같이 변했다
          left: 540 - 220 * bz,
          top: 1150 - 120 * bz,
          width: 440 * bz,
          height: 240 * bz,
          borderRadius: 30 * bz,
          background: th.panel2,
          border: `4px solid ${th.line}`,
          opacity: box,
        }}
      >
        <div style={{ position: "absolute", left: 150 * bz, right: 150 * bz, top: 26 * bz, height: 14 * bz, borderRadius: 99, background: th.line }} />
      </div>
      {/* 손잡이 줄 아래와 서랍 아래 끝 사이 가운데에서 3px 위 — 자물쇠는 아래 몸통이 무겁다 */}
      {lock > 0 && <LockMark th={th} x={540} y={1167} s={0.7 + 0.3 * lock} />}
      {/* 옆 화면: 사이트 — 문서가 없다 */}
      <Browser th={th} x={540 + 1080} y={1020} w={760} h={620}>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: 300, height: 200, borderRadius: 20, border: `4px dashed ${th.line}` }} />
        </div>
        <svg width={760} height={560} style={{ position: "absolute", inset: 0 }}>
          <line x1={150} y1={420} x2={lerp(150, 610, strike)} y2={lerp(420, 140, strike)} stroke={th.warn} strokeWidth={10} strokeLinecap="round" opacity={strike > 0 ? 1 : 0} />
        </svg>
      </Browser>
    </div>
  );
};

/** 문서가 날아가는 길: 서랍(250,560) → 서버(540,880) → 브라우저 탭(800,1180) */
const BOX = { x: 250, y: 600 };
const SRV = { x: 760, y: 820 };
const WEB = { x: 380, y: 1230, w: 600, h: 420 };
type Pt = { x: number; y: number };
// 연결선은 draw.io의 직각 연결선처럼 — 가로·세로 토막만 쓰고 꺾이는 곳만 반지름 24로 둥글게, 같은 굵기의 실선, 끝은 선 꺾쇠.
// 시작과 끝은 상자 테두리에서 16px 떨어진 곳
const L1: Pt[] = [{ x: 398, y: 600 }, { x: 500, y: 600 }, { x: 500, y: 758 }, { x: 594, y: 758 }];
const L2: Pt[] = [{ x: 594, y: 878 }, { x: 540, y: 878 }, { x: 540, y: 1004 }];
const R = 24;
function elbow(l: Pt[]) {
  let d = `M${l[0].x} ${l[0].y}`;
  for (let i = 1; i < l.length - 1; i++) {
    const [p, c, n] = [l[i - 1], l[i], l[i + 1]];
    const u = (q: Pt, len: number) => {
      const dx = q.x - c.x, dy = q.y - c.y, m = Math.hypot(dx, dy);
      return { x: c.x + (dx / m) * len, y: c.y + (dy / m) * len };
    };
    const a = u(p, R), b = u(n, R);
    d += ` L${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`;
  }
  const e = l[l.length - 1];
  return d + ` L${e.x} ${e.y}`;
}
/** 끝 꺾쇠 — 마지막 토막 방향으로 */
function head(l: Pt[]) {
  const e = l[l.length - 1], p = l[l.length - 2];
  const m = Math.hypot(e.x - p.x, e.y - p.y), ux = (e.x - p.x) / m, uy = (e.y - p.y) / m;
  const k = 14;
  return `M${e.x - ux * k - uy * k} ${e.y - uy * k + ux * k} L${e.x} ${e.y} L${e.x - ux * k + uy * k} ${e.y - uy * k - ux * k}`;
}
/** 꺾인 길 위의 한 점 — 길이 비율로 */
function along(l: Pt[], t: number) {
  const seg = l.slice(1).map((q, i) => Math.hypot(q.x - l[i].x, q.y - l[i].y));
  let left = seg.reduce((x, y) => x + y, 0) * t;
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] || i === seg.length - 1) {
      const f = Math.min(1, left / seg[i]);
      return { x: l[i].x + (l[i + 1].x - l[i].x) * f, y: l[i].y + (l[i + 1].y - l[i].y) * f };
    }
    left -= seg[i];
  }
  return l[l.length - 1];
}

/** ③ 이제는(13.96) 사이트 서버가(14.52) GitHub에서(15.6) 그 문서를(16.56) 받아 와 / 채널 페이지(17.72) 탭에 띄워요(18.68) */
const S3: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const zoom = P(a, 13.8, 0.8); // 앞 장면의 서랍이 작아지며 왼쪽 위로
  const srv = P(a, 14.52, 0.45);
  const sz = 0.8 + 0.2 * srv;
  const gh = P(a, 15.6, 0.4);
  const leg1 = P(a, 16.5, 0.8);
  const web = P(a, 17.5, 0.45);
  const leg2 = P(a, 17.75, 0.85);
  const land = P(a, 18.6, 0.3);
  const boxX = lerp(540, BOX.x, zoom);
  const boxY = lerp(1092, BOX.y, zoom);
  const bs = lerp(1, 0.6, zoom);
  const at =
    leg2 > 0
      ? along(L2, leg2)
      : along(L1, leg1);
  const docS = leg2 > 0 ? lerp(0.45, 0.32, leg2) : 0.45;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {[L1, L2].map((l, i) => (
          <g key={i} fill="none" stroke={th.muted} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={i === 0 ? srv : web}>
            <path d={elbow(l)} />
            <path d={head(l)} />
          </g>
        ))}
      </svg>
      <div
        style={{
          position: "absolute",
          left: boxX - 220 * bs,
          top: boxY - 120 * bs,
          width: 440 * bs,
          height: 240 * bs,
          borderRadius: 30 * bs,
          background: th.panel2,
          border: `4px solid ${th.line}`,
        }}
      />
      <LockMark th={th} x={boxX} y={boxY} s={bs} />
      {/* 서버 */}
      <div style={{ position: "absolute", left: SRV.x - 150 * sz, top: SRV.y - 110 * sz, width: 300 * sz, height: 220 * sz, opacity: c01(srv * 2) }}>
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              height: 96 * sz,
              marginBottom: 24 * sz,
              borderRadius: 22 * sz,
              background: th.panel2,
              border: `4px solid ${leg1 > 0.98 && leg2 < 0.1 ? th.accent : th.line}`,
              display: "flex",
              alignItems: "center",
              paddingLeft: 30 * sz,
              gap: 16 * sz,
            }}
          >
            <div style={{ width: 18 * sz, height: 18 * sz, borderRadius: 99, background: th.accent }} />
            <div style={{ width: 120 * sz, height: 14 * sz, borderRadius: 99, background: th.line }} />
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: SRV.x - 150,
          top: SRV.y + 130,
          width: 300,
          textAlign: "center",
          fontFamily: FONT_MONO,
          fontSize: 34,
          color: th.ink,
          opacity: gh,
          transform: `translateY(${(1 - gh) * 20}px)`,
        }}
      >
        GitHub
      </div>
      <Browser th={th} x={WEB.x} y={WEB.y} w={WEB.w * (0.8 + 0.2 * web)} h={WEB.h * (0.8 + 0.2 * web)} lit={land}>
        <div style={{ display: "flex", gap: 16, padding: 24, opacity: web }}>
          <div style={{ width: 140, height: 44, borderRadius: 22, background: land > 0.5 ? th.accent : th.panel2 }} />
          <div style={{ width: 140, height: 44, borderRadius: 22, background: th.panel2 }} />
        </div>
      </Browser>
      {leg1 > 0 && land < 1 && <Doc th={th} x={at.x} y={at.y} s={docS} o={1 - land} />}
    </>
  );
};

/** ④ 탭에서(19.8) 두 문서 중 하나를(21.12) 고르면 / 오른쪽 위에(22.92) 버전과(23.96) 갱신일이(24.8) */
const S4: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const W = useWords();
  const grow = P(a, 19.7, 0.7);
  const pick = P(a, 21.12, 0.35);
  const doc = P(a, 21.4, 0.5);
  const corner = P(a, 22.85, 0.8);
  const v1 = P(a, 23.96, 0.35);
  const v2 = P(a, 24.8, 0.35);
  const x = lerp(WEB.x + 45, 540, grow);
  const y = lerp(WEB.y, 1000, grow);
  const w = lerp(WEB.w, 920, grow);
  const h0 = lerp(WEB.h, 820, grow);
  // 오른쪽 위로 다가간다 — 그 모서리가 화면 가운데 위로 오게 1.7배
  const S = lerp(1, 1.9, corner);
  const ox = x + w / 2 - 60;
  const oy = y - h0 / 2 + 120;
  // transform으로 키우면 테두리가 같이 굵어지거나 1px 단위로 끊겨 가늘어졌다 — 화면 좌표를 직접 계산하고 안쪽 치수에 S를 곱한다
  const top = y - h0 / 2;
  const mx = (X: number) => ox + (X - ox) * S + (540 - ox) * corner;
  const my = (Y: number) => oy + (Y - oy) * S + (900 - oy) * corner;
  const L = mx(x - w / 2);
  const T = my(top);
  const W2 = w * S;
  // 아래 테두리는 1450을 넘지 않는다 — 자막 자리를 덮지 않게
  const H2 = Math.min(h0 * S, 1450 - T);
  return (
    <Browser th={th} x={L + W2 / 2} y={T + H2 / 2} w={W2} h={H2} lit={1} k={S}>
      <div style={{ display: "flex", gap: 20 * S, padding: 32 * S }}>
        {[W.principles, W.system].map((t, i) => (
          <div
            key={t}
            style={{
              fontFamily: FONT_SANS,
              fontSize: 32 * S,
              fontWeight: 700,
              padding: `${10 * S}px ${26 * S}px ${14 * S}px`,
              borderRadius: 30 * S,
              whiteSpace: "nowrap",
              color: i === 0 && pick > 0.5 ? th.accentInk : th.muted,
              background: i === 0 ? (pick > 0.5 ? th.accent : th.panel2) : th.panel2,
              opacity: grow,
            }}
          >
            {t}
          </div>
        ))}
      </div>
      {/* 고른 문서가 아래에서 올라온다 */}
      <div style={{ position: "absolute", left: 32 * S, right: 32 * S, top: 130 * S, opacity: doc, transform: `translateY(${(1 - doc) * 60}px)` }}>
        <div style={{ height: 30 * S, width: "55%", borderRadius: 99, background: th.ink }} />
        {[1, 0.9, 0.95, 0.7, 0.85, 0.6].map((q, i) => (
          <div key={i} style={{ marginTop: 26 * S, height: 18 * S, borderRadius: 99, width: `${q * 100}%`, background: th.line }} />
        ))}
      </div>
      <div style={{ position: "absolute", right: 28 * S, top: 30 * S, display: "flex", gap: 12 * S }}>
        {[
          [W.version, v1],
          [W.updated, v2],
        ].map(([t, p]) => {
          const z = S * (0.6 + 0.4 * (p as number));
          return (
            <div
              key={t as string}
              style={{
                fontFamily: FONT_SANS,
                fontSize: 26 * z,
                fontWeight: 700,
                padding: `${7 * z}px ${18 * z}px ${9 * z}px`,
                borderRadius: 12 * z,
                whiteSpace: "nowrap",
                border: `3px solid ${th.accent}`,
                color: th.ink,
                background: th.panel2,
                opacity: p as number,
              }}
            >
              {t as string}
            </div>
          );
        })}
      </div>
    </Browser>
  );
};

/** ⑤ 문서를(26.56) 고치면(26.92) 화면에는 언제(28.24) 나올까요 — 원이 열리며 바탕이 바뀐다 */
const S5: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const iris = P(a, 26.4, 0.6);
  const pen = P(a, 26.92, 0.9);
  const q = P(a, 28.2, 0.4);
  const rz = 0.7 + 0.3 * q;
  const r = lerp(0, 1500, iris);
  return (
    <>
      {/* 바탕은 장면을 올린 만큼(최대 203px) 아래가 비지 않게 위아래로 400px 넓게 깐다 — 자막 밑이 옛 바탕색으로 남았다 */}
      <div style={{ position: "absolute", left: 0, right: 0, top: -400, bottom: -400, background: th.panel, clipPath: `circle(${r}px at 540px 1420px)` }} />
      {/* 문서(폭 283)·틈 118·고리(320)를 한 묶음으로 화면 가운데에 둔다 — 문서 380·고리 800일 때 묶음이 60px 오른쪽이었다 */}
      <Doc th={th} x={lerp(540, 320, q)} y={1020} s={1.3} pen={pen} o={iris} />
      <div
        style={{
          position: "absolute",
          // 커지는 동안 고리 굵기 8px 그대로 — 치수를 직접 키운다 (가운데 748, 1020)
          left: 748 - (320 * rz + 16) / 2,
          top: 1020 - (320 * rz + 16) / 2,
          width: 320 * rz,
          height: 320 * rz,
          borderRadius: 999,
          border: `8px solid ${th.accent}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FONT_SANS,
          fontWeight: 800,
          fontSize: 200 * rz,
          color: th.accent,
          opacity: q,
        }}
      >
        {/* 물음표 잉크가 고리 가운데보다 10px 아래였다 (잰 값) */}
        <span style={{ transform: `translateY(${-10 * rz}px)`, display: "block" }}>?</span>
      </div>
    </>
  );
};

/** ⑥ 늦어도(29.64) 10분(30.24) 안에 — 물음표의 원이 시계 고리가 된다 */
const S6: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const W = useWords();
  const move = P(a, 29.5, 0.6);
  const sweep = c01((a - 30.0) / 1.4);
  const sw = glide(sweep);
  const n = Math.round(10 * sw);
  const cx = lerp(740, 540, move);
  const R = lerp(160, 300, move);
  const C = 2 * Math.PI * (R - 10);
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: -400, bottom: -400, background: th.panel, opacity: 1 - move }} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <circle cx={cx} cy={1020} r={R - 10} fill="none" stroke={th.line} strokeWidth={16} />
        <circle
          cx={cx}
          cy={1020}
          r={R - 10}
          fill="none"
          stroke={th.accent}
          strokeWidth={16}
          strokeLinecap="round"
          strokeDasharray={`${C * sw} ${C}`}
          transform={`rotate(-90 ${cx} 1020)`}
          opacity={move < 1 ? 1 : 1}
        />
        <line
          x1={cx}
          y1={1020}
          x2={cx + Math.sin(sw * 2 * Math.PI) * (R - 70)}
          y2={1020 - Math.cos(sw * 2 * Math.PI) * (R - 70)}
          stroke={th.ink}
          strokeWidth={10}
          strokeLinecap="round"
          opacity={move}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1020 + R + 8,
          textAlign: "center",
          fontFamily: FONT_SANS,
          fontWeight: 800,
          fontSize: 110,
          color: th.ink,
          opacity: c01(sweep * 4),
        }}
      >
        {/* 숫자와 "분"을 같은 글꼴로 — 고정폭 숫자는 같은 크기에서도 한글보다 작고 가늘어 보였다. 셀 때 폭이 흔들리지 않게 고른 폭 숫자 */}
        <span style={{ color: th.accent, fontVariantNumeric: "tabular-nums" }}>{n}</span>{W.min}
      </div>
    </>
  );
};

/* ---------- 전체판의 뒷부분 (문장 7–9) — 화면 좌표 그대로 (올리기 없음), 묶음 가운데 860 ---------- */


const ROW_H = 56;
const HEAD_H = 68;

/** 표 한 줄 — 헤더면 민트 바탕에 열 이름 */
const TableRow: React.FC<{ th: ShortsTheme; head?: boolean; i?: number; o?: number; outline?: boolean }> = ({ th, head, i = 0, o = 1, outline }) => (
  <div
    style={{
      height: head ? HEAD_H : ROW_H,
      display: "grid",
      gridTemplateColumns: "1.3fr 1fr 1fr",
      alignItems: "center",
      padding: "0 28px",
      columnGap: 28,
      boxSizing: "border-box",
      background: head ? th.accent : th.panel,
      borderBottom: head ? "none" : `2px solid ${th.line}`,
      outline: outline ? `3px solid ${th.ink}` : undefined,
      outlineOffset: -3,
      borderRadius: head ? 14 : 0,
      opacity: o,
    }}
  >
    {useWords().cols.map((c, k) =>
      head ? (
        <div key={c} style={{ fontFamily: FONT_SANS, fontSize: 30, fontWeight: 800, color: th.accentInk, transform: "translateY(-2px)" }}>
          {c}
        </div>
      ) : (
        <div key={c} style={{ height: 14, borderRadius: 99, background: th.line, width: `${[78, 52, 64, 44, 70][(i * 3 + k) % 5]}%` }} />
      ),
    )}
  </div>
);

/** ⑦ 100줄이(33.8) 넘는 표 — 페이지를(35.84) 내리면 헤더가(37.04) 올라가(37.84) 무슨 칸인지(38.72) 모른다
 *  ⑧ 그래서(41.04) 머리글과 똑같은 줄을(42.24) 하나 더 만들어서(43.36) 내리는 동안(44.32) 메뉴 아래에(45.44) */
const S78: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const Wd = useWords();
  const inB = P(a, 32.3, 0.6);
  // 문서에는(33.08) 헤더가 먼저, 100줄이(33.8) 줄들이 차례로
  const rowsIn = (i: number) => (i === 0 ? P(a, 33.08, 0.35) : P(a, 33.8 + i * 0.03, 0.3));
  const count = P(a, 34.16, 0.35);
  // 첫 번째 내리기 → 되돌리기 → 두 번째 내리기
  const SCROLL = 520;
  const s1 = P(a, 35.9, 2.2) * (1 - P(a, 41.6, 0.6));
  const s2 = P(a, 44.32, 1.6);
  const scroll = SCROLL * Math.max(s1, s2);
  const ask = P(a, 38.72, 0.3) * (1 - P(a, 41.04, 0.3));
  const copyIn = P(a, 42.24, 0.4);
  const copyDock = P(a, 43.36, 0.5);
  const menu = P(a, 45.44, 0.3) * (1 - P(a, 46.6, 0.5));
  const out = P(a, 46.85, 0.25);
  const W = 860;
  const H = 1000;
  const cx = 540;
  const cy = 860 + (1 - inB) * 40;
  const MENU = 76;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: inB * (1 - out) }}>
      <Browser th={th} x={cx} y={cy} w={W} h={H}>
        {/* 사이트 메뉴 줄 */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: MENU,
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "0 32px",
            borderBottom: `3px solid ${menu > 0.5 ? th.accent : th.line}`,
            background: th.panel2,
            zIndex: 2,
          }}
        >
          <div style={{ width: 22, height: 22, borderRadius: 99, background: th.accent }} />
          {[110, 80, 96].map((w, i) => (
            <div key={i} style={{ width: w, height: 14, borderRadius: 99, background: th.line }} />
          ))}
          <div
            style={{
              marginLeft: "auto",
              fontFamily: FONT_SANS,
              fontSize: 28,
              fontWeight: 800,
              color: th.accent,
              opacity: count,
              transform: "translateY(-2px)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {Math.round(100 * count)}{Wd.rows}
          </div>
        </div>
        {/* 표 — 메뉴 줄 아래에서 위로 내려간다 */}
        <div style={{ position: "absolute", left: 32, right: 32, top: MENU + 3 + 28, bottom: 0, overflow: "hidden" }}>
          <div style={{ transform: `translateY(${-scroll}px)` }}>
            <TableRow th={th} head o={rowsIn(0)} />
            {Array.from({ length: 30 }, (_, i) => (
              <TableRow key={i} th={th} i={i} o={rowsIn(i + 1)} />
            ))}
          </div>
          {/* 무슨 칸인지 모르는 열마다 물음표 */}
          {ask > 0 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 14,
                display: "grid",
                gridTemplateColumns: "1.3fr 1fr 1fr",
                columnGap: 28,
                padding: "0 28px",
              }}
            >
              {Wd.cols.map((c, k) => {
                const q = P(a, 38.72 + k * 0.2, 0.3) * (1 - P(a, 41.04, 0.3));
                return (
                  <div
                    key={c}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 99,
                      border: `3px solid ${th.accent}`,
                      background: th.panel2,
                      color: th.accent,
                      fontFamily: FONT_SANS,
                      fontWeight: 800,
                      fontSize: 32,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: q,
                    }}
                  >
                    <span style={{ transform: "translateY(-2px)" }}>?</span>
                  </div>
                );
              })}
            </div>
          )}
          {/* 헤더와 똑같은 줄 — 옆에 하나 더 생겼다가 헤더 자리에 겹쳐 붙고, 내려도 메뉴 줄 바로 아래에 머문다 */}
          {copyIn > 0 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: lerp(HEAD_H + 24, 0, copyDock),
                opacity: copyIn,
              }}
            >
              <TableRow th={th} head outline />
            </div>
          )}
        </div>
      </Browser>
    </div>
  );
};

/** ⑨ 다음에(47.44) 디자인 문서가(48.24) 고쳐지면(48.64) 갱신일이(49.6) 10분(50.36) 안에 바뀌는지(51.04) 탭을 열어(51.76) */
const S9: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const W = useWords();
  const docIn = P(a, 46.95, 0.4);
  const pen = P(a, 48.64, 0.9);
  const web = P(a, 49.4, 0.45);
  const arrow = P(a, 50.2, 0.5);
  const ten = P(a, 50.36, 0.35);
  const flip = P(a, 51.04, 0.35);
  const tab = P(a, 51.76, 0.3);
  const Y = 860;
  // 문서(폭 286)·틈 150·브라우저(폭 420)를 한 묶음으로 가운데에
  const DS = 1.3;
  const DX = 255;
  const WX = 758;
  const WW = 420;
  const WH = 364;
  const x1 = DX + 143 + 16;
  const x2 = WX - WW / 2 - 16;
  return (
    <>
      {/* 혼자 있을 땐 가운데, 브라우저가 들어오면 왼쪽으로 비켜 둘이 한 묶음으로 가운데에 선다 */}
      <Doc th={th} x={lerp(540, DX, web)} y={Y + (1 - docIn) * 30} s={DS} o={docIn} pen={pen} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g fill="none" stroke={th.muted} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={arrow}>
          <path d={`M${x1} ${Y} L${lerp(x1, x2, arrow)} ${Y}`} />
          {arrow > 0.95 && <path d={`M${x2 - 14} ${Y - 14} L${x2} ${Y} L${x2 - 14} ${Y + 14}`} />}
        </g>
      </svg>
      {/* 화살표 위 — 걸리는 시간 */}
      <div
        style={{
          position: "absolute",
          left: (x1 + x2) / 2 - 80,
          width: 160,
          top: Y - 78,
          textAlign: "center",
          fontFamily: FONT_SANS,
          fontWeight: 800,
          fontSize: 40,
          color: th.ink,
          opacity: ten,
          transform: `translateY(${(1 - ten) * 12}px)`,
        }}
      >
        <span style={{ color: th.accent }}>10</span>{W.min}
      </div>
      <div style={{ opacity: web }}>
        <Browser th={th} x={WX} y={Y + (1 - web) * 30} w={WW} h={WH} lit={tab}>
          <div style={{ display: "flex", padding: 20, gap: 10 }}>
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 22,
                fontWeight: 700,
                padding: "6px 16px 9px",
                borderRadius: 99,
                whiteSpace: "nowrap",
                color: tab > 0.5 ? th.accentInk : th.muted,
                background: tab > 0.5 ? th.accent : th.panel2,
              }}
            >
              {W.principles}
            </div>
          </div>
          <div
            style={{
              position: "absolute",
              right: 18,
              top: 18,
              fontFamily: FONT_SANS,
              fontSize: 22,
              fontWeight: 700,
              padding: "5px 12px 8px",
              borderRadius: 10,
              border: `3px solid ${flip > 0.5 ? th.accent : th.line}`,
              color: th.ink,
              background: th.panel2,
              whiteSpace: "nowrap",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {W.updated} {flip > 0.5 ? "12/22" : "12/20"}
          </div>
          {[0.9, 0.7, 0.8].map((q, i) => (
            <div key={i} style={{ margin: "18px 20px 0", height: 12, borderRadius: 99, width: `${q * 80}%`, background: th.line }} />
          ))}
        </Browser>
      </div>
    </>
  );
};
