/**
 * 링크·버튼을 누르는 데모 장면 (12/12, 시안 B2안 — docs/shorts-tap.html).
 *
 * 녹화기가 문장의 tap 글자로 링크를 실제로 누르고, 누른 자리와 시각을 구간에 남긴다 (scripts/record.ts).
 * 이 장면은 그것을 이렇게 보여 준다:
 *   가만히 → 손가락 점이 아래에서 들어오며 카메라가 누를 곳을 화면 가운데로 1.6배 끌어온다
 *   → 누름 (점이 작아지고 물결이 두 겹) → 다음 화면이 살짝 올라오며 나타나고 앞 화면은 같이 사라진다
 *   → 같은 곡선으로 물러나 멈춘다.
 *
 * 움직임은 전부 용수철(damping 200)이다 — 처음에 빠르게 붙고 끝에서 천천히 멈추며, 지나쳤다 돌아오지 않는다.
 * 속도가 일정한 곡선은 어설퍼 보였고, 잔흔들림·지나쳤다 돌아오기·느린 떠다님을 섞은 시안은 정신없었다.
 * 그래서 보통 폰 장면의 느린 줌·위아래 흐름도 이 장면에서는 끈다.
 *
 * 누르기 전 화면은 녹화의 한 프레임으로 멈춰 둔다 — 녹화기가 그 화면을 붙잡고 있었으므로 같은 그림이고,
 * 누른 뒤 페이지를 여는 중인 프레임이 새어 나오지 않는다. 다음 화면은 다 뜬 시각(after)부터 튼다.
 */
import React from "react";
import {
  Easing,
  Freeze,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ShortsTheme } from "./theme";

/** 녹화 화면(CSS 390×844) — record.ts의 VIEWPORT와 같다 */
const VIEW_W = 390;
const VIEW_H = 844;
/** 폰 프레임 — Scenes.tsx PhoneFrame의 phone 샷과 같은 자리·크기 */
const PHONE_W = 690;
const PHONE_H = 1130;
const PHONE_TOP = 240;
const BORDER = 6;
const INSET = 14;
const SCREEN_W = PHONE_W - INSET * 2;
const SCREEN_H = PHONE_H - INSET * 2;

/** 누르는 순간을 기준으로 한 박자 (초) */
const ZOOM_IN = 0.95; // 누르기 전 이만큼부터 다가간다
const ZOOM_OUT_AT = 0.35; // 누른 뒤 이만큼 있다가 물러난다
const MOVE = 0.9; // 다가가기·물러나기 한 번의 길이
const SCALE = 1.6;
const CROSS = 0.5; // 다음 화면이 나타나는 길이
const RISE = 30; // 다음 화면이 올라오는 거리 (px, 1080 폭 기준 — 시안 216 폭의 10px)

export interface TapInfo {
  x: number;
  y: number;
  /** 누르기 전 화면의 소스 시각 (초, 영상 파일 기준) */
  beforeSec: number;
  /** 다음 화면이 다 뜬 소스 시각 (초) */
  afterSec: number;
  /** 녹화에서 실제로 누른 때 — 구간 시작에서 몇 초 */
  at: number;
}

/**
 * 블록 안에서 누르는 시각(초, 영상 기준). 다가갈 틈(ZOOM_IN)은 남기고, 녹화에서 실제로 누른 때보다 늦지
 * 않게 한다 — 늦으면 앞 화면이 멈춘 그림인데도 내레이션이 다음 화면 이야기를 먼저 해 버린다.
 */
export function tapMoment(fromSec: number, toSec: number, at: number): number {
  const len = toSec - fromSec;
  const want = Math.max(ZOOM_IN + 0.15, Math.min(len * 0.4, 1.8));
  return fromSec + Math.min(want, Math.max(ZOOM_IN + 0.15, at));
}

export const TapPhone: React.FC<{
  videoFile: string;
  tap: TapInfo;
  fromSec: number;
  toSec: number;
  fromFrame: number;
  durationInFrames: number;
  th: ShortsTheme;
}> = ({ videoFile, tap, fromSec, toSec, fromFrame, durationInFrames, th }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = frame / fps;
  const tapT = tapMoment(fromSec, toSec, tap.at);
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const smooth = { damping: 200 } as const;
  const springAt = (startSec: number) =>
    spring({ frame: frame - Math.round(startSec * fps), fps, config: smooth, durationInFrames: Math.round(MOVE * fps) });

  // 카메라: 다가갔다가(k 0→1) 물러난다(1→0)
  const k = springAt(tapT - ZOOM_IN) - springAt(tapT + ZOOM_OUT_AT);
  const s = 1 + (SCALE - 1) * k;
  // 녹화 화면을 폰 화면에 cover로 깐다 — 남는 위아래(또는 양옆)를 같은 만큼 잘라 낸다
  const cover = Math.max(SCREEN_W / VIEW_W, SCREEN_H / VIEW_H);
  const offX = (VIEW_W * cover - SCREEN_W) / 2;
  const offY = (VIEW_H * cover - SCREEN_H) / 2;
  const px = tap.x * VIEW_W * cover - offX;
  const py = tap.y * VIEW_H * cover - offY;
  // 누를 곳을 가운데로 끌어오되, 키운 화면의 가장자리가 폰 화면 안으로 들어오지 않게 막는다 (빈 곳이 보인다)
  const fit = (want: number, p: number, size: number) => {
    const lo = size - (p + s * (size - p)); // 오른쪽(아래) 끝이 화면 끝에 닿는 이동
    const hi = -(p * (1 - s)); // 왼쪽(위) 끝이 화면 끝에 닿는 이동
    return Math.min(hi, Math.max(lo, want));
  };
  const tx = fit((SCREEN_W / 2 - px) * k, px, SCREEN_W);
  const ty = fit((SCREEN_H / 2 - py) * k, py, SCREEN_H);
  // 누를 곳이 지금 화면에서 놓인 자리 — 손가락과 물결은 확대 밖에서 이 자리에 그린다 (크기가 함께 커지지 않게)
  const hx = px + tx;
  const hy = py + ty;

  // 손가락 점: 아래 오른쪽에서 들어와 누를 곳에 멈추고, 누를 때 작아졌다 돌아온 뒤 사라진다
  const fIn = springAt(tapT - 0.85);
  const fOpacity =
    interpolate(t, [tapT - 0.85, tapT - 0.7], [0, 0.92], clamp) *
    interpolate(t, [tapT + 0.25, tapT + 0.45], [1, 0], clamp);
  const press = interpolate(t, [tapT - 0.08, tapT, tapT + 0.16], [1, 0.7, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const fx = hx + 170 * (1 - fIn);
  const fy = hy + 360 * (1 - fIn);

  // 물결 두 겹 — 누른 순간부터 퍼지며 옅어진다
  const ring = (delay: number, grow: number, alpha: number) => {
    const p = interpolate(t, [tapT + delay, tapT + delay + 0.55], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    return { r: 20 + grow * p, o: p <= 0 || p >= 1 ? 0 : alpha * (1 - p) };
  };
  const r1 = ring(0, 110, 1);
  const r2 = ring(0.12, 160, 0.7);

  // 화면 바꾸기: 다음 화면은 0.5초 동안 살짝 올라오며 나타나고, 앞 화면은 같이 사라진다
  const nextIn = interpolate(t, [tapT + 0.05, tapT + 0.05 + CROSS], [0, 1], {
    ...clamp,
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const prevOut = interpolate(t, [tapT + 0.05, tapT + 0.45], [1, 0], { ...clamp, easing: Easing.in(Easing.quad) });

  const tilt = interpolate(t, [fromSec, fromSec + 1.1], [5, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const tapFrame = Math.round(tapT * fps);
  const endFrame = fromFrame + durationInFrames;
  const video: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: PHONE_TOP,
        transform: `translateX(-50%) perspective(1400px) rotateY(${tilt}deg)`,
        width: PHONE_W,
        height: PHONE_H,
        borderRadius: Math.max(24, th.radius * 2.3),
        background: th.light ? "#fff" : "#000",
        border: `${BORDER}px solid ${th.light ? "#D5DAE0" : th.line}`,
        boxShadow: th.light
          ? "0 30px 90px rgba(23,26,31,.18)"
          : `0 40px 120px rgba(0,0,0,.6), 0 0 0 2px ${th.bg}`,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: INSET,
          borderRadius: Math.max(16, th.radius * 1.8),
          overflow: "hidden",
          background: th.panel,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformOrigin: `${px}px ${py}px`,
            transform: `translate(${tx}px, ${ty}px) scale(${s})`,
          }}
        >
          {/* 누르기 전 화면 — 녹화가 붙잡아 둔 화면의 한 프레임 */}
          <Sequence from={fromFrame} durationInFrames={Math.max(1, Math.min(endFrame, tapFrame + Math.round(0.6 * fps)) - fromFrame)} layout="none">
            <div style={{ position: "absolute", inset: 0, opacity: prevOut }}>
              <Freeze frame={Math.round(0.3 * fps)}>
                <OffthreadVideo src={staticFile(videoFile)} muted startFrom={Math.round(tap.beforeSec * fps)} style={video} />
              </Freeze>
            </div>
          </Sequence>
          {/* 다음 화면 — 다 뜬 시각부터 */}
          <Sequence from={tapFrame} durationInFrames={Math.max(1, endFrame - tapFrame)} layout="none">
            <div
              style={{
                position: "absolute",
                inset: 0,
                opacity: nextIn,
                transform: `translateY(${RISE * (1 - nextIn)}px)`,
              }}
            >
              <OffthreadVideo src={staticFile(videoFile)} muted startFrom={Math.round(tap.afterSec * fps)} style={video} />
            </div>
          </Sequence>
        </div>
        {r1.o > 0 && <Ring x={hx} y={hy} r={r1.r} o={r1.o} w={6} color={th.accent} />}
        {r2.o > 0 && <Ring x={hx} y={hy} r={r2.r} o={r2.o} w={3} color={th.accent} />}
        {fOpacity > 0 && (
          <div
            style={{
              position: "absolute",
              left: fx - 26,
              top: fy - 26,
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "rgba(243,239,230,.92)",
              boxShadow: "0 0 0 5px rgba(10,14,20,.35)",
              opacity: fOpacity,
              transform: `scale(${press})`,
            }}
          />
        )}
      </div>
    </div>
  );
};

const Ring: React.FC<{ x: number; y: number; r: number; o: number; w: number; color: string }> = ({ x, y, r, o, w, color }) => (
  <div
    style={{
      position: "absolute",
      left: x - r,
      top: y - r,
      width: r * 2,
      height: r * 2,
      borderRadius: "50%",
      border: `${w}px solid ${color}`,
      boxSizing: "border-box",
      opacity: o,
    }}
  />
);
