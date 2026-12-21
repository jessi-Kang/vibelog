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
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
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
};

/* ---------- 부품 ---------- */

const Doc: React.FC<{ th: ShortsTheme; x: number; y: number; s?: number; o?: number; pen?: number }> = ({
  th,
  x,
  y,
  s = 1,
  o = 1,
  pen = 0,
}) => (
  <div
    style={{
      position: "absolute",
      left: x - 110,
      top: y - 140,
      width: 220,
      height: 280,
      opacity: o,
      transform: `scale(${s})`,
      borderRadius: 22,
      background: th.panel2,
      border: `3px solid ${th.accent}`,
      padding: "34px 28px",
      boxSizing: "border-box",
    }}
  >
    <div style={{ height: 22, width: "70%", borderRadius: 11, background: th.accent }} />
    {[0.95, 0.8, 0.9, 0.6].map((w, i) => (
      <div
        key={i}
        style={{
          marginTop: 33,
          height: 14,
          borderRadius: 7,
          width: `${w * 100 * (i === 3 ? Math.max(0.0001, 1 - pen) + pen * 1.4 : 1)}%`,
          maxWidth: "100%",
          background: i === 3 && pen > 0 ? th.accent : th.line,
        }}
      />
    ))}
  </div>
);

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
}> = ({ th, x, y, w, h, children, lit = 0 }) => (
  <div
    style={{
      position: "absolute",
      left: x - w / 2,
      top: y - h / 2,
      width: w,
      height: h,
      borderRadius: 28,
      background: th.panel,
      border: `3px solid ${lit > 0.5 ? th.accent : th.line}`,
      overflow: "hidden",
    }}
  >
    <div style={{ height: 58, borderBottom: `3px solid ${th.line}`, display: "flex", alignItems: "center", gap: 14, paddingLeft: 21 }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ width: 16, height: 16, borderRadius: 8, background: th.line }} />
      ))}
    </div>
    <div style={{ position: "absolute", left: 0, right: 0, top: 61, bottom: 0 }}>{children}</div>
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
    width={120}
    height={120}
    style={{ position: "absolute", left: x - 60, top: y - 60, transform: `scale(${s})` }}
    fill="none"
    stroke={color ?? th.accent}
    strokeWidth={2}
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

export const MotionSheet: React.FC<MotionSheetProps> = ({ script, timing }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Sequence from={-Math.round(MOTION_START * fps)}>
        <Inner script={script} timing={timing} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Inner: React.FC<MotionSheetProps> = ({ script, timing }) => {
  const th = getTheme(script.theme);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = frame / fps - OFF; // 오디오 시각
  const scene =
    a < 8.3 ? 1 : a < 13.8 ? 2 : a < 19.7 ? 3 : a < 26.4 ? 4 : a < 29.5 ? 5 : 6;
  const tags = ["", "① 말 따라 컷", "② 물건이 움직인다", "③ 이어지는 여정", "④ 같은 물건 확대", "⑤ 질문 장면 전환", "⑥ 숫자와 시간"];
  const starts = [0, 4.0, 8.3, 13.8, 19.7, 26.4, 29.5];
  const tagO = P(a, starts[scene], 0.3);

  return (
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
          // 다가간 브라우저가 자막 자리를 덮지 않게 아래를 흐리게 지운다 — 곧은 선으로 자르면 화면 중간에서 잘린 물건처럼 보였다
          <AbsoluteFill style={{ maskImage: "linear-gradient(to bottom, #000 0, #000 1250px, transparent 1450px)", WebkitMaskImage: "linear-gradient(to bottom, #000 0, #000 1250px, transparent 1450px)" }}>
            <S4 th={th} a={a} />
          </AbsoluteFill>
        )}
        {scene === 5 && <S5 th={th} a={a} />}
        {scene === 6 && <S6 th={th} a={a} />}
      </AbsoluteFill>
      <Tag th={th} text={tags[scene]} o={tagO} />
      <Captions script={script} timing={timing} lang="ko" th={th} offsetSec={OFF} />
    </AbsoluteFill>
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
          left: 540 - 220,
          top: 1030,
          width: 440,
          height: 240,
          borderRadius: 30,
          background: th.panel2,
          border: `4px solid ${th.line}`,
          opacity: box,
          transform: `scale(${0.85 + 0.15 * box})`,
        }}
      >
        <div style={{ position: "absolute", left: 150, right: 150, top: 26, height: 14, borderRadius: 7, background: th.line }} />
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
function cub(p: number, a: Pt, c1: Pt, c2: Pt, b: Pt) {
  const q = 1 - p;
  const k = (u: number, v: number, w: number, z: number) => q * q * q * u + 3 * q * q * p * v + 3 * q * p * p * w + p * p * p * z;
  return { x: k(a.x, c1.x, c2.x, b.x), y: k(a.y, c1.y, c2.y, b.y) };
}
// 길은 상자 테두리에서 16px 떨어진 곳에서 시작하고 끝난다 — 상자 안으로 들어가거나 상자 사이로 삐져나오지 않게.
// 서랍 오른쪽(398) → 서버 윗칸 왼쪽(594), 서버 아랫칸 왼쪽 → 브라우저 위쪽(1004). 접선이 수평·수직으로 들어가는 3차 곡선
const L1 = [{ x: 398, y: 600 }, { x: 500, y: 600 }, { x: 500, y: 758 }, { x: 594, y: 758 }] as const;
const L2 = [{ x: 594, y: 878 }, { x: 550, y: 878 }, { x: 540, y: 960 }, { x: 540, y: 1004 }] as const;
const dOf = (l: readonly Pt[]) => `M${l[0].x} ${l[0].y} C${l[1].x} ${l[1].y} ${l[2].x} ${l[2].y} ${l[3].x} ${l[3].y}`;

/** ③ 이제는(13.96) 사이트 서버가(14.52) GitHub에서(15.6) 그 문서를(16.56) 받아 와 / 채널 페이지(17.72) 탭에 띄워요(18.68) */
const S3: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const zoom = P(a, 13.8, 0.8); // 앞 장면의 서랍이 작아지며 왼쪽 위로
  const srv = P(a, 14.52, 0.45);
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
      ? cub(leg2, L2[0], L2[1], L2[2], L2[3])
      : cub(leg1, L1[0], L1[1], L1[2], L1[3]);
  const docS = leg2 > 0 ? lerp(0.45, 0.32, leg2) : 0.45;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {[L1, L2].map((l, i) => (
          <path
            key={i}
            d={dOf(l)}
            fill="none"
            stroke={th.line}
            strokeWidth={6}
            // 점 간격을 길 길이에 맞춰 양 끝이 점으로 끝나게 (pathLength 100, 점 0 + 간격 100/12)
            pathLength={100}
            strokeDasharray={`0 ${100 / 12}`}
            strokeLinecap="round"
            opacity={i === 0 ? srv : web}
          />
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
      <div style={{ position: "absolute", left: SRV.x - 150, top: SRV.y - 110, width: 300, height: 220, opacity: c01(srv * 2), transform: `scale(${0.8 + 0.2 * srv})` }}>
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              height: 96,
              marginBottom: 24,
              borderRadius: 22,
              background: th.panel2,
              border: `4px solid ${leg1 > 0.98 && leg2 < 0.1 ? th.accent : th.line}`,
              display: "flex",
              alignItems: "center",
              paddingLeft: 30,
              gap: 16,
            }}
          >
            <div style={{ width: 18, height: 18, borderRadius: 9, background: th.accent }} />
            <div style={{ width: 120, height: 14, borderRadius: 7, background: th.line }} />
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
  const grow = P(a, 19.7, 0.7);
  const pick = P(a, 21.12, 0.35);
  const doc = P(a, 21.4, 0.5);
  const corner = P(a, 22.85, 0.8);
  const v1 = P(a, 23.96, 0.35);
  const v2 = P(a, 24.8, 0.35);
  const x = lerp(WEB.x + 45, 540, grow);
  const y = lerp(WEB.y, 1000, grow);
  const w = lerp(WEB.w, 920, grow);
  const h = lerp(WEB.h, 820, grow);
  // 오른쪽 위로 다가간다 — 그 모서리가 화면 가운데 위로 오게 1.7배
  const S = lerp(1, 1.9, corner);
  const ox = x + w / 2 - 60;
  const oy = y - h / 2 + 120;
  return (
    <div style={{ position: "absolute", inset: 0, transformOrigin: `${ox}px ${oy}px`, transform: `translate(${(540 - ox) * corner}px, ${(900 - oy) * corner}px) scale(${S})` }}>
      <Browser th={th} x={x} y={y} w={w} h={h} lit={1}>
        <div style={{ display: "flex", gap: 20, padding: 32 }}>
          {["디자인 원칙", "디자인 시스템"].map((t, i) => (
            <div
              key={t}
              style={{
                fontFamily: FONT_SANS,
                fontSize: 32,
                fontWeight: 700,
                padding: "10px 26px 14px",
                borderRadius: 30,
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
        <div style={{ position: "absolute", left: 32, right: 32, top: 130, opacity: doc, transform: `translateY(${(1 - doc) * 60}px)` }}>
          <div style={{ height: 30, width: "55%", borderRadius: 15, background: th.ink }} />
          {[1, 0.9, 0.95, 0.7, 0.85, 0.6].map((q, i) => (
            <div key={i} style={{ marginTop: 26, height: 18, borderRadius: 9, width: `${q * 100}%`, background: th.line }} />
          ))}
        </div>
        <div style={{ position: "absolute", right: 28, top: 30, display: "flex", gap: 12 }}>
          {[
            ["버전", v1],
            ["갱신일", v2],
          ].map(([t, p]) => (
            <div
              key={t as string}
              style={{
                fontFamily: FONT_SANS,
                fontSize: 26,
                fontWeight: 700,
                padding: "7px 18px 9px",
                borderRadius: 12,
                border: `3px solid ${th.accent}`,
                color: th.ink,
                background: th.panel2,
                opacity: p as number,
                transform: `scale(${0.6 + 0.4 * (p as number)})`,
              }}
            >
              {t as string}
            </div>
          ))}
        </div>
      </Browser>
    </div>
  );
};

/** ⑤ 문서를(26.56) 고치면(26.92) 화면에는 언제(28.24) 나올까요 — 원이 열리며 바탕이 바뀐다 */
const S5: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
  const iris = P(a, 26.4, 0.6);
  const pen = P(a, 26.92, 0.9);
  const q = P(a, 28.2, 0.4);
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
          left: 580,
          top: 1020 - 160,
          width: 320,
          height: 320,
          borderRadius: 160,
          border: `8px solid ${th.accent}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FONT_SANS,
          fontWeight: 800,
          fontSize: 200,
          color: th.accent,
          opacity: q,
          transform: `scale(${0.7 + 0.3 * q})`,
        }}
      >
        {/* 물음표 잉크가 고리 가운데보다 10px 아래였다 (잰 값) */}
        <span style={{ transform: "translateY(-10px)", display: "block" }}>?</span>
      </div>
    </>
  );
};

/** ⑥ 늦어도(29.64) 10분(30.24) 안에 — 물음표의 원이 시계 고리가 된다 */
const S6: React.FC<{ th: ShortsTheme; a: number }> = ({ th, a }) => {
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
        <span style={{ color: th.accent, fontFamily: FONT_MONO }}>{n}</span>분
      </div>
    </>
  );
};
