/**
 * Stage — 움직임 연출(무대) 장면. 대본의 `line.stage`를 scripts/stage-plan.ts가 계획으로 바꾸고, 여기서는 그리기만 한다.
 *
 * 12/20 편 움직임 연출판(video/src/MotionSheet.tsx, 승인 12/22)의 그림 규칙을 부품으로 옮겼다:
 *   - 크기는 transform scale이 아니라 치수를 곱해 정한다 — 테두리 3px·선 4px는 크기와 상관없이 그대로
 *   - 연결선은 직각선 + 둥근 모서리(24) + 끝 꺾쇠, 같은 굵기 실선
 *   - 색은 테마 토큰만 (bg·panel·panel2·line·muted·ink·accent·accentInk), 모서리는 테마 radius를 따른다
 */
import React from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { ShortsScript, ShortsTiming } from "../../scripts/shorts-types";
export type { StageBlock } from "../../scripts/stage-plan";
import {
  actionAt,
  arrivalAt,
  along,
  COUNT_SEC,
  cropOf,
  LABEL_GAP,
  LABEL_H,
  linksAt,
  eraseAt,
  holdsAt,
  inLine,
  itemAt,
  labelAt,
  slotRect,
  opacityAt,
  stagePlanFor,
  CARD_FONT,
  type StageBlock,
  rectAt,
  SEND_SEC,
  glide,
  type Rect,
  type StageItem,
  type StagePlan,
} from "../../scripts/stage-plan";
import { pictureShift } from "./Captions";
import { FONT_SANS, type ShortsTheme } from "./theme";

const c01 = (p: number) => Math.min(1, Math.max(0, p));
const BORDER = 7;
/** 보내는 문서 — 짧은 길에서도 보이게 크게, 천천히 */
const TOKEN_W = 84;
const TOKEN_H = 108;
/** 짧은 길에서 문서를 줄이는 한도 */
const FIT_MIN = 0.75;
const TOKEN_DELAY = 0.3;
const TOKEN_GAP = 0.55;
const TRAVEL_SEC = 1.1;
/** 받지 않음: 벽은 받는 쪽 앞 이 거리, 닿은 뒤 머무는 시간과 물러나는 시간 */
const WALL_BACK = 34;
const WALL_W = 12;
const REJECT_HOLD = 0.7;
const REJECT_BACK = 0.6;
const easeInOut = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
function pathLen(pts: [number, number][]) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s || 1;
}
const LINE = 4;
const COOKIE_PATH =
  "M8 13v.01M12 17v.01M12 12v.01M16 14v.01M11 8v.01m2.148-4.534l2.667 1.104a4 4 0 0 0 4.656 6.14l.053.132a3 3 0 0 1 0 2.296Q19.779 14.328 19.5 15q-.283.684-.66 2.216a3 3 0 0 1-1.624 1.623q-1.572.394-2.216.661q-.712.295-1.852 1.024a3 3 0 0 1-2.296 0Q9.649 19.77 9 19.5q-.707-.292-2.216-.66a3 3 0 0 1-1.623-1.624Q4.764 15.639 4.5 15q-.298-.718-1.024-1.852a3 3 0 0 1 0-2.296Q4.195 9.736 4.5 9q.257-.62.66-2.216a3 3 0 0 1 1.624-1.623Q8.331 4.777 9 4.5q.687-.285 1.852-1.024a3 3 0 0 1 2.296 0";

/** 테마 모서리를 부품 크기에 맞춘다 — 각진 테마(4·8)는 각지게, 둥근 테마는 둥글게 */
const rad = (th: ShortsTheme, r: Rect, k = 1) => Math.min(th.radius, 28) * Math.min(1.4, Math.max(0.5, Math.min(r.w, r.h) / 260)) * k;

/** 부품 테두리 — 보조 글자색을 본문 글자색 쪽으로 당겨 바탕에서 또렷하게 */
const edge = (th: ShortsTheme) => `color-mix(in srgb, ${th.muted} 65%, ${th.ink})`;

type Pt = [number, number];
function elbow(l: Pt[], R = 24) {
  let d = `M${l[0][0]} ${l[0][1]}`;
  for (let i = 1; i < l.length - 1; i++) {
    const [p, c, n] = [l[i - 1], l[i], l[i + 1]];
    const u = (q: Pt, len: number): Pt => {
      const dx = q[0] - c[0];
      const dy = q[1] - c[1];
      const m = Math.hypot(dx, dy) || 1;
      const L = Math.min(len, m / 2);
      return [c[0] + (dx / m) * L, c[1] + (dy / m) * L];
    };
    const a = u(p, R);
    const b = u(n, R);
    d += ` L${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`;
  }
  const e = l[l.length - 1];
  return d + ` L${e[0]} ${e[1]}`;
}
function chevron(l: Pt[]) {
  const e = l[l.length - 1];
  const p = l[l.length - 2];
  const m = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1;
  const ux = (e[0] - p[0]) / m;
  const uy = (e[1] - p[1]) / m;
  const k = 14;
  return `M${e[0] - ux * k - uy * k} ${e[1] - uy * k + ux * k} L${e[0]} ${e[1]} L${e[0] - ux * k + uy * k} ${e[1] - uy * k - ux * k}`;
}

/* ---------- 부품 그림 ---------- */

interface PartProps {
  th: ShortsTheme;
  r: Rect;
  it: StageItem;
  t: number;
  plan: StagePlan;
  lang: "ko" | "en";
  /** 화면 조각 안의 표시가 켜진 정도 0→1 */
  spot?: number;
}

const bar = (th: ShortsTheme, w: number | string, h: number, color = th.line): React.CSSProperties => ({
  width: w,
  height: Math.max(6, h),
  borderRadius: 99,
  background: color,
  maxWidth: "100%",
});

const Doc: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const s = r.w / 220;
  const pen = actionAt(plan, it.id, "fill", t, 0.6);
  const rows = s < 0.6 ? [0.9, 0.6] : [0.95, 0.8, 0.9, 0.6];
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: th.panel2,
        padding: `${Math.max(16, 34 * s)}px ${Math.max(14, 28 * s)}px`,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={bar(th, "70%", 22 * s, th.accent)} />
      {rows.map((q, i) => (
        <div key={i} style={bar(th, `${q * 100 * (i === rows.length - 1 ? 1 + 0.6 * pen : 1)}%`, 14 * s, i === rows.length - 1 && pen > 0 ? th.accent : th.line)} />
      ))}
    </div>
  );
};

const Lines: React.FC<{ th: ShortsTheme; k: number; n: number; scroll: number; fill?: number }> = ({ th, k, n, scroll, fill = 1 }) => (
  <div style={{ position: "absolute", left: 30 * k, right: 30 * k, top: 26 * k - scroll * 120 * k }}>
    <div style={bar(th, "55%", 24 * k, th.ink)} />
    {Array.from({ length: n }, (_, i) => (
      <div key={i} style={{ ...bar(th, `${[1, 0.85, 0.95, 0.7, 0.9, 0.6][i % 6] * 100}%`, 15 * k), marginTop: 22 * k, opacity: c01(fill * n - i) }} />
    ))}
  </div>
);

const Browser: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 440;
  const scroll = actionAt(plan, it.id, "scroll", t, 1.6);
  const head = 54 * k;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel }}>
      <div style={{ height: head, borderBottom: `${BORDER}px solid ${th.line}`, display: "flex", alignItems: "center", gap: 12 * k, paddingLeft: 22 * k }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 15 * k, height: 15 * k, borderRadius: 99, background: th.line }} />
        ))}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: head + BORDER, bottom: 0, overflow: "hidden" }}>
        <Lines th={th} k={k} n={12} scroll={scroll} fill={holdsAt(plan, it.id, t) ? 0 : actionAt(plan, it.id, "fill", t, 0.8) || 1} />
      </div>
    </div>
  );
};

/** 브라우저 쿠키 — 창 안에 쿠키 그림(Tabler cookie)과 담는 칸. 칸은 비었을 때도 보여 지워진 것이 드러난다 */
const Cookie: React.FC<PartProps> = ({ th, r }) => {
  const k = r.w / 420;
  const head = 54 * k;
  const full = { x: 0, y: 0, w: r.w + 2 * BORDER, h: r.h + 2 * BORDER };
  const s = slotRect(full, "cookie");
  const top = head + BORDER;
  const slotTop = r.h / 2 + s.y - s.h / 2;
  const size = 84 * k;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel }}>
      <div style={{ height: head, borderBottom: `${BORDER}px solid ${th.line}`, display: "flex", alignItems: "center", gap: 12 * k, paddingLeft: 22 * k }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 15 * k, height: 15 * k, borderRadius: 99, background: th.line }} />
        ))}
      </div>
      <svg viewBox="0 0 24 24" width={size} height={size} style={{ position: "absolute", left: r.w / 2 - size / 2, top: (top + slotTop) / 2 - size / 2 }} fill="none" stroke={edge(th)} strokeWidth={(Math.min(BORDER, Math.max(LINE, size * 0.06)) * 24) / size} strokeLinecap="round" strokeLinejoin="round">
        <path d={COOKIE_PATH} />
      </svg>
      <div style={{ position: "absolute", left: r.w / 2 - s.w / 2, top: slotTop, width: s.w, height: s.h, boxSizing: "border-box", borderRadius: rad(th, s), border: `${LINE}px dashed ${th.muted}` }} />
    </div>
  );
};

const Phone: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 200;
  // 안에 다른 부품이 담기면 가운데 재생 표시가 그 뒤로 삐져나온다
  const held = holdsAt(plan, it.id, t);
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 16 * k, left: "50%", width: 60 * k, height: 12 * k, marginLeft: -30 * k, borderRadius: 99, background: th.line }} />
      {held ? null : (
        <svg width={70 * k} height={70 * k} viewBox="0 0 24 24">
          <path d="M8 5.5v13l11-6.5z" fill={th.ink} />
        </svg>
      )}
    </div>
  );
};

const Server: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 230;
  const lit = actionAt(plan, it.id, "mark", t, 0.3);
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel, padding: 22 * k, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 18 * k }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ flex: 1, borderRadius: rad(th, r, 0.4), border: `${BORDER}px solid ${th.line}`, background: th.panel2, display: "flex", alignItems: "center", gap: 12 * k, padding: `0 ${18 * k}px` }}>
          <div style={{ width: 16 * k, height: 16 * k, borderRadius: 99, background: i === 0 && lit > 0.5 ? th.accent : th.muted }} />
          <div style={bar(th, "50%", 10 * k)} />
        </div>
      ))}
    </div>
  );
};

/** 자물쇠 — 선 굵기는 크기에 따라 부품 테두리와 같은 결로: 작으면 연결선 굵기(4), 크면 테두리 굵기(7) */
const Lock: React.FC<{ th: ShortsTheme; size: number; o: number; open?: number; color?: string }> = ({ th, size, o, open = 0, color }) => {
  const sw = Math.min(BORDER, Math.max(LINE, size * 0.055));
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color ?? th.accent} strokeWidth={(sw * 24) / size} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: o, overflow: "visible" }}>
      <path d="M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
      <path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0-2 0" />
      {/* 고리는 풀리면 위로 들리고 오른쪽 다리가 몸통에서 빠진다 */}
      <path d="M8 11V7a4 4 0 1 1 8 0v4" transform={`translate(0 ${-3 * open})`} />
    </svg>
  );
};

/** 풀기 — 체크가 그어지고(0–0.45) 자물쇠 고리가 들린다(0.45–1) */
const SOLVE_SEC = 1.3;

/** 지금 보이는 동안(들어온 뒤)의 풀기 동작 — 나갔다 다시 들어온 상자는 앞에서 푼 것을 잇지 않고 다시 잠긴다 */
function solveEvent(plan: StagePlan, id: string, t: number) {
  const span = (plan.spans.get(id) ?? []).filter(([a]) => a <= t + 1e-6).pop();
  const from = span ? span[0] : -Infinity;
  return plan.events.find((e) => e.beat.item === id && e.beat.do === "solve" && e.t >= from - 0.2);
}

const Box: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 300;
  const lock = actionAt(plan, it.id, "lock", t, 0.35);
  const solveE = solveEvent(plan, it.id, t);
  const sv = solveE ? c01((t - solveE.t) / SOLVE_SEC) : 0;
  const check = glide(sv / 0.45);
  const open = glide((sv - 0.45) / 0.55);
  // 풀 문제가 있는 상자는 자물쇠가 처음부터 잠겨 있다
  const lockO = solveE ? Math.max(lock, 1) : lock;
  const cb = 64 * k;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center", gap: 36 * k }}>
      {solveE ? (
        <>
          <svg width={cb} height={cb} viewBox="0 0 64 64" style={{ overflow: "visible" }}>
            <rect x={2} y={2} width={60} height={60} rx={14} fill={check > 0 ? th.accent : th.panel} stroke={check > 0 ? th.accent : edge(th)} strokeWidth={(BORDER * 64) / cb} opacity={1} />
            <path d="M18 33 L28 43 L47 22" fill="none" stroke={th.panel} strokeWidth={(BORDER * 64) / cb} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 2" strokeDashoffset={1.06 - 1.06 * check} />
          </svg>
          <Lock th={th} size={96 * k} o={lockO} open={open} color={sv > 0.45 ? th.accent : th.muted} />
        </>
      ) : (
        <>
          <div style={{ position: "absolute", top: 34 * k, left: "50%", width: 110 * k, height: 18 * k, marginLeft: -55 * k, borderRadius: 99, background: th.line }} />
          <div style={{ marginTop: 30 * k }}>
            <Lock th={th} size={96 * k} o={lock} />
          </div>
        </>
      )}
    </div>
  );
};

const Table: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 440;
  const scroll = actionAt(plan, it.id, "scroll", t, 1.6);
  const fillE = plan.events.some((e) => e.beat.item === it.id && e.beat.do === "fill");
  const fill = fillE ? actionAt(plan, it.id, "fill", t, 0.9) : 1;
  const rowH = 40 * k;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 70 * k - scroll * 200 * k }}>
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} style={{ height: rowH, display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", alignItems: "center", columnGap: 22 * k, padding: `0 ${24 * k}px`, borderBottom: `2px solid ${th.line}`, opacity: c01(fill * 14 - i) }}>
            {[0.8, 0.6, 0.5].map((q, j) => (
              <div key={j} style={bar(th, `${q * 100}%`, 10 * k)} />
            ))}
          </div>
        ))}
      </div>
      {/* 헤더는 내려도 맨 위에 있다 */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 66 * k, background: th.accent, display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", alignItems: "center", columnGap: 22 * k, padding: `0 ${24 * k}px` }}>
        {[0.7, 0.55, 0.45].map((q, j) => (
          <div key={j} style={bar(th, `${q * 100}%`, 12 * k, th.accentInk)} />
        ))}
      </div>
    </div>
  );
};

const Ring: React.FC<{ th: ShortsTheme; r: Rect; children?: React.ReactNode; hand?: number; color?: string }> = ({ th, r, children, hand, color }) => {
  const d = Math.min(r.w, r.h);
  const sw = 8;
  return (
    <svg width={r.w} height={r.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <circle cx={r.w / 2} cy={r.h / 2} r={d / 2 - sw / 2} fill={th.panel} stroke={color ?? th.accent} strokeWidth={sw} />
      {hand != null && (
        <line
          x1={r.w / 2}
          y1={r.h / 2}
          x2={r.w / 2 + Math.sin(hand) * d * 0.32}
          y2={r.h / 2 - Math.cos(hand) * d * 0.32}
          stroke={th.ink}
          strokeWidth={LINE + 2}
          strokeLinecap="round"
        />
      )}
      {children}
    </svg>
  );
};

const Clock: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  // 타이머 — 회색 고리 위로 강조색 호가 12시부터 시계 방향으로 찬다. 숫자를 세면 그 동안, 아니면 들어온 뒤 1.4초
  const since = plan.spans.get(it.id)?.[0]?.[0] ?? 0;
  const ev = plan.events.find((e) => e.beat.item === it.id && e.beat.do === "count");
  const fill = ev ? c01((t - ev.t) / COUNT_SEC) : c01((t - since - 0.3) / 1.4);
  const g = 1 - Math.pow(1 - fill, 3);
  const d = Math.min(r.w, r.h);
  const sw = 14;
  const R = d / 2 - sw / 2;
  const cx = r.w / 2;
  const cy = r.h / 2;
  const C = 2 * Math.PI * R;
  const ang = g * 2 * Math.PI;
  return (
    <svg width={r.w} height={r.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <circle cx={cx} cy={cy} r={R} fill={th.panel} stroke={th.line} strokeWidth={sw} />
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={th.accent} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${C * g} ${C}`} transform={`rotate(-90 ${cx} ${cy})`} opacity={g > 0.01 ? 1 : 0} />
      <line x1={cx} y1={cy} x2={cx + Math.sin(ang) * R * 0.62} y2={cy - Math.cos(ang) * R * 0.62} stroke={th.ink} strokeWidth={LINE + 2} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={LINE + 4} fill={th.ink} />
    </svg>
  );
};

const Question: React.FC<PartProps> = ({ th, r }) => (
  <Ring th={th} r={r} color={th.muted}>
    <text x={r.w / 2} y={r.h / 2} dy="0.36em" textAnchor="middle" fontFamily={FONT_SANS} fontWeight={900} fontSize={Math.min(r.w, r.h) * 0.5} fill={th.accent}>
      ?
    </text>
  </Ring>
);

const User: React.FC<PartProps> = ({ th, r }) => (
  <svg width={r.w} height={r.h} viewBox="0 0 200 230" style={{ position: "absolute", inset: 0 }}>
    <circle cx={100} cy={78} r={44} fill={th.panel2} stroke={th.muted} strokeWidth={(BORDER * 200) / r.w} />
    <path d="M28 214c0-46 32-72 72-72s72 26 72 72" fill={th.panel2} stroke={th.muted} strokeWidth={(BORDER * 200) / r.w} strokeLinecap="round" />
  </svg>
);

const Chart: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 360;
  const fillE = plan.events.some((e) => e.beat.item === it.id && e.beat.do === "fill");
  const g = fillE ? actionAt(plan, it.id, "fill", t, 0.9) : 1;
  const hs = [0.35, 0.55, 0.45, 0.8];
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel, display: "flex", alignItems: "flex-end", gap: 26 * k, padding: `${30 * k}px ${40 * k}px`, boxSizing: "border-box" }}>
      {hs.map((h, i) => (
        <div key={i} style={{ flex: 1, height: `${h * 100 * c01(g * 1.6 - i * 0.2)}%`, borderRadius: `${10 * k}px ${10 * k}px 0 0`, background: i === hs.length - 1 ? th.accent : th.muted }} />
      ))}
    </div>
  );
};

const Code: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const holds = holdsAt(plan, it.id, t);
  const k = r.w / 420;
  const rows: [number, number, string][] = [
    [0, 0.45, th.accent],
    [1, 0.6, th.line],
    [1, 0.5, th.muted],
    [2, 0.4, th.line],
    [1, 0.55, th.line],
    [0, 0.2, th.accent],
  ];
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, padding: `${34 * k}px ${30 * k}px`, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      {rows.map(([ind, w, c], i) => (
        <div key={i} style={{ ...bar(th, `${w * 100}%`, 14 * k, c), marginLeft: `${ind * 8}%`, opacity: holds && i > 1 && i < 5 ? 0 : 1 }} />
      ))}
    </div>
  );
};

const Card: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_SANS, fontWeight: 900, fontSize: r.h * CARD_FONT, color: th.ink, whiteSpace: "nowrap" }}>
      {/* 한글 잉크가 줄 상자 가운데보다 아래 앉아 글자만 조금 올린다 */}
      <span style={{ transform: `translateY(${-r.h * 0.03}px)` }}>{labelAt(plan, it.id, t)}</span>
    </div>
  );
};

/** 실제 화면에서 오려 낸 조각 */
const Shot: React.FC<PartProps> = ({ r, it, plan, th, spot = 0 }) => {
  const c = cropOf(it, plan.lang);
  if (!c) return null;
  const k = r.w / c.w;
  const m = c.spot;
  const at = (q: "x" | "y" | "w" | "h") => (m![q] + ((m!.to ?? m!)[q] - m![q]) * spot) * k;
  /** 표시 안 그림의 배율 */
  const g = m ? at("w") / m.w : k;
  const pad = (m?.pad ?? 1) - 1;
  return (
    <>
      <Img src={staticFile(c.img)} style={{ position: "absolute", left: -c.x * k, top: -c.y * k, width: c.iw * k, maxWidth: "none" }} />
      {/* 조각 안에서 말하는 곳 — 테두리를 두르고 나머지를 어둡게 덮는다 */}
      {m && spot > 0 && (
        <div style={{ position: "absolute", left: at("x"), top: at("y"), width: at("w"), height: at("h"), borderRadius: 12, opacity: Math.min(1, spot * 2), background: m.bg, boxShadow: `0 0 0 ${BORDER}px ${th.accent}, 0 0 0 4000px ${th.bg}80` }}>
          {m.bg && (
            <div style={{ position: "absolute", inset: pad * g, overflow: "hidden" }}>
              <Img src={staticFile(c.img)} style={{ position: "absolute", left: -(c.x + m.x + pad) * g, top: -(c.y + m.y + pad) * g, width: c.iw * g, maxWidth: "none", filter: "brightness(1.4)" }} />
            </div>
          )}
        </div>
      )}
    </>
  );
};

const PARTS: Record<StageItem["kind"], React.FC<PartProps>> = {
  doc: Doc,
  browser: Browser,
  cookie: Cookie,
  phone: Phone,
  server: Server,
  box: Box,
  table: Table,
  clock: Clock,
  question: Question,
  user: User,
  chart: Chart,
  code: Code,
  card: Card,
  shot: Shot,
};
/** 테두리 상자를 따로 그리지 않는 부품 (svg가 제 모양을 그린다) */
const BARE = new Set<StageItem["kind"]>(["clock", "question", "user"]);

/* ---------- 무대 ---------- */

export const StageScene: React.FC<{
  script: ShortsScript;
  timing: ShortsTiming;
  lang: "ko" | "en";
  th: ShortsTheme;
  /** 화면 시각 = 오디오 시각 + offset */
  offset: number;
  block: StageBlock;
}> = ({ script, timing, lang, th, offset, block }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const plan = React.useMemo(() => stagePlanFor(script, timing, lang, block), [script, timing, lang, block]);
  const t = frame / fps - offset;
  const links = linksAt(plan, t);
  const shift = React.useMemo(() => pictureShift(script, timing, block.lines, lang, th), [script, timing, lang, th, block]);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: shift, height: 1920 }}>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {links.map((l, i) => (
          <g key={i} opacity={l.o} fill="none" stroke={th.muted} strokeWidth={LINE} strokeLinecap="round" strokeLinejoin="round">
            {/* 길이 0짜리 칸이 끝에 점을 찍지 않게 "1 2"와 1.06에서 시작 */}
            <path d={elbow(l.pts)} pathLength={1} strokeDasharray="1 2" strokeDashoffset={1.06 - 1.06 * l.draw} />
            <path d={chevron(l.pts)} opacity={c01((l.draw - 0.85) / 0.15)} />
          </g>
        ))}
      </svg>
      {/* 담길 수 있는 부품은 담은 부품 위에 그린다 */}
      {[...plan.items.values()].sort((a, b) => Number(plan.heldIn.has(a.id)) - Number(plan.heldIn.has(b.id))).map(({ id }) => {
        const it = itemAt(plan, id, t);
        const o = opacityAt(plan, it.id, t);
        const r0 = rectAt(plan, it.id, t);
        if (!r0 || o <= 0.005) return null;
        const gone = eraseAt(plan, it.id, t);
        const sk = 1 - 0.3 * (gone?.shrink ?? 0);
        const c = it.kind === "shot" ? cropOf(it, lang) : undefined;
        const w = r0.w * sk;
        // 화면 조각은 그림 높이까지만 — 다른 조각으로 바뀌며 칸이 줄어드는 동안 그림 아래가 비어 보이지 않게 한다
        const r = { ...r0, w, h: Math.min(r0.h * sk, c ? ((w - 2 * BORDER) * c.h) / c.w + 2 * BORDER : Infinity) };
        const Part = PARTS[it.kind];
        const lit =
          actionAt(plan, it.id, "mark", t, 0.3) > 0.5 ||
          (solveEvent(plan, it.id, t)?.t ?? Infinity) + SOLVE_SEC * 0.45 <= t ||
          plan.events.some((e) => e.beat.do === "send" && e.beat.to === it.id && t >= e.t + TOKEN_DELAY + TRAVEL_SEC && inLine(plan, e, t) > 0.5);
        // 받지 않은 쪽은 문서가 멈춘 뒤 잠깐 경고색 테두리
        const refused = plan.events.some(
          (e) => e.beat.do === "reject" && e.beat.to === it.id && t >= e.t + TOKEN_DELAY + TRAVEL_SEC && t < e.t + TOKEN_DELAY + TRAVEL_SEC + REJECT_HOLD + REJECT_BACK && inLine(plan, e, t) > 0.5,
        );
        // 표시할 자리가 있는 조각은 바깥 테두리 대신 그 자리를 켠다 — 바뀐 글자가 어디인지 바로 보이게
        const spot = c?.spot;
        const spotIn = !spot ? 0 : spot.row ? c01(o * 2 - 1) : Math.max(actionAt(plan, it.id, "mark", t, 0.3), arrivalAt(plan, it.id, t));
        const shown = it.kind === "card" ? undefined : labelAt(plan, it.id, t);
        const rise = plan.heldIn.has(it.id) ? 0 : (1 - o) * 30;
        return (
          <React.Fragment key={it.id}>
            <div
              style={{
                position: "absolute",
                left: r.x - r.w / 2,
                top: r.y - r.h / 2 + rise,
                width: r.w,
                height: r.h,
                opacity: o,
                borderRadius: BARE.has(it.kind) ? 0 : rad(th, r),
                border: BARE.has(it.kind) ? undefined : `${BORDER}px solid ${refused ? th.refuse : lit && !spot ? th.accent : edge(th)}`,
                boxSizing: "border-box",
                overflow: BARE.has(it.kind) ? "visible" : "hidden",
              }}
            >
              <Part th={th} r={{ ...r, w: r.w - (BARE.has(it.kind) ? 0 : 2 * BORDER), h: r.h - (BARE.has(it.kind) ? 0 : 2 * BORDER) }} it={it} t={t} plan={plan} lang={lang} spot={spotIn} />
              {gone && <div style={{ position: "absolute", left: "10%", top: "50%", width: `${80 * gone.strike}%`, height: BORDER, marginTop: -BORDER / 2, borderRadius: 99, background: th.refuse }} />}
            </div>
            {shown && (
              <div
                style={{
                  position: "absolute",
                  left: r.x - 300,
                  width: 600,
                  top: r.y + r.h / 2 + LABEL_GAP + rise,
                  height: LABEL_H,
                  textAlign: "center",
                  fontFamily: FONT_SANS,
                  fontSize: 34,
                  lineHeight: `${LABEL_H}px`,
                  fontWeight: 700,
                  color: lit ? th.accent : th.ink,
                  opacity: o,
                  whiteSpace: "nowrap",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {shown}
              </div>
            )}
          </React.Fragment>
        );
      })}
      {/* 보내는 문서 — 선이 그려진 뒤 길을 따라 간다. value가 있으면 그 수만큼 줄지어 간다 */}
      {links.flatMap((l, i) => {
        const n = l.reject ? 1 : Math.max(1, Math.min(4, l.count));
        const len = pathLen(l.pts);
        return Array.from({ length: n }, (_, k) => {
          const t0 = l.t + TOKEN_DELAY + k * TOKEN_GAP;
          const el = t - t0;
          if (el <= 0) return null;
          const fit = Math.min(1, Math.max(FIT_MIN, len / 380));
          const flat = Math.abs(l.pts[1][0] - l.pts[0][0]) > Math.abs(l.pts[1][1] - l.pts[0][1]);
          // 문서가 부품 테두리나 라벨을 덮지 않게 길 안쪽에서 나타나고 사라진다
          const inset = Math.min(0.3, ((flat ? TOKEN_W : TOKEN_H) * fit) / 2 / len);
          // 받지 않음: 받는 쪽 앞에 벽이 서고, 문서는 벽에 닿아 흔들린 뒤 왔던 길로 물러나며 사라진다
          const stop = l.reject ? Math.max(0, len - WALL_BACK - (TOKEN_H * Math.min(1, Math.max(FIT_MIN, len / 380))) / 2 - 10) / len : 1 - inset;
          const go = easeInOut(el / TRAVEL_SEC);
          const after = el - TRAVEL_SEC;
          if (!l.reject && go >= 1) return null;
          if (l.reject && after > REJECT_HOLD + REJECT_BACK) return null;
          const back = l.reject && after > REJECT_HOLD ? easeInOut((after - REJECT_HOLD) / REJECT_BACK) : 0;
          const p = inset + (stop - inset) * go - back * stop * 0.35;
          const [x, y] = along(l.pts, p);
          const shake = l.reject && after > 0 && after < 0.32 ? Math.sin(after * 70) * 7 * (1 - after / 0.32) : 0;
          // 크기는 조금만, 투명도를 빠르게 — 작게 줄이면 굵은 테두리만 뭉쳐 점처럼 보인다
          const seen = c01(Math.min(el / 0.18, l.reject ? 1 : (TRAVEL_SEC - el) / 0.18));
          const fade = (1 - back) * seen * l.o;
          const w = TOKEN_W * fit * (0.85 + 0.15 * seen);
          const h = TOKEN_H * fit * (0.85 + 0.15 * seen);
          const hit = l.reject && after > 0;
          return (
            <div
              key={`tok${i}-${k}`}
              style={{
                position: "absolute",
                left: x - w / 2 + shake,
                top: y - h / 2,
                width: w,
                height: h,
                opacity: fade,
                borderRadius: Math.min(th.radius, 14),
                background: th.panel2,
                border: `${BORDER}px solid ${hit ? th.refuse : th.accent}`,
                boxSizing: "border-box",
                padding: l.erase ? 4 : `${h * 0.17}px ${w * 0.18}px`,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              {l.erase ? (
                // 지우기 문서 — Tabler trash 모양
                <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke={th.accent} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" />
                </svg>
              ) : (
                <>
                  <div style={bar(th, "70%", h * 0.09, hit ? th.refuse : th.accent)} />
                  <div style={bar(th, "90%", h * 0.07)} />
                  <div style={bar(th, "60%", h * 0.07)} />
                </>
              )}
            </div>
          );
        });
      })}
      {/* 받지 않음의 벽 — 받는 쪽 바로 앞, 선과 직각 */}
      {links.map((l, i) => {
        if (!l.reject) return null;
        const el = t - l.t - TOKEN_DELAY - TRAVEL_SEC + 0.12;
        if (el <= 0) return null;
        const len = pathLen(l.pts);
        const [x, y] = along(l.pts, Math.max(0, len - WALL_BACK) / len);
        const e = l.pts[l.pts.length - 1];
        const q = l.pts[l.pts.length - 2];
        const horiz = Math.abs(e[0] - q[0]) > Math.abs(e[1] - q[1]);
        const L = 150 * glide(el / 0.18);
        const o = el > REJECT_HOLD + REJECT_BACK + 0.6 ? Math.max(0, 1 - (el - REJECT_HOLD - REJECT_BACK - 0.6) / 0.4) : 1;
        return (
          <div
            key={`wall${i}`}
            style={{
              position: "absolute",
              left: horiz ? x - WALL_W / 2 : x - L / 2,
              top: horiz ? y - L / 2 : y - WALL_W / 2,
              width: horiz ? WALL_W : L,
              height: horiz ? L : WALL_W,
              borderRadius: 99,
              background: th.refuse,
              opacity: o,
            }}
          />
        );
      })}
    </div>
  );
};
