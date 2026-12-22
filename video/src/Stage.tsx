/**
 * Stage — 움직임 연출(무대) 장면. 대본의 `line.stage`를 scripts/stage-plan.ts가 계획으로 바꾸고, 여기서는 그리기만 한다.
 *
 * 12/20 편 움직임 연출판(video/src/MotionSheet.tsx, 승인 12/22)의 그림 규칙을 부품으로 옮겼다:
 *   - 크기는 transform scale이 아니라 치수를 곱해 정한다 — 테두리 3px·선 4px는 크기와 상관없이 그대로
 *   - 연결선은 직각선 + 둥근 모서리(24) + 끝 꺾쇠, 같은 굵기 실선
 *   - 색은 테마 토큰만 (bg·panel·panel2·line·muted·ink·accent·accentInk), 모서리는 테마 radius를 따른다
 */
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { ShortsScript, ShortsTiming } from "../../scripts/shorts-types";
export type { StageBlock } from "../../scripts/stage-plan";
import {
  actionAt,
  along,
  COUNT_SEC,
  LABEL_GAP,
  LABEL_H,
  linksAt,
  opacityAt,
  stagePlanFor,
  CARD_FONT,
  type StageBlock,
  rectAt,
  SEND_SEC,
  type Rect,
  type StageItem,
  type StagePlan,
} from "../../scripts/stage-plan";
import { FONT_SANS, type ShortsTheme } from "./theme";

const c01 = (p: number) => Math.min(1, Math.max(0, p));
const BORDER = 5;
/** 받지 않는 문서가 멈추는 자리(선 길이의 비율) */
const REJECT_AT = 0.5;
const LINE = 4;

/** 테마 모서리를 부품 크기에 맞춘다 — 각진 테마(4·8)는 각지게, 둥근 테마는 둥글게 */
const rad = (th: ShortsTheme, r: Rect, k = 1) => Math.min(th.radius, 28) * Math.min(1.4, Math.max(0.5, Math.min(r.w, r.h) / 260)) * k;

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
        <Lines th={th} k={k} n={12} scroll={scroll} fill={actionAt(plan, it.id, "fill", t, 0.8) || 1} />
      </div>
    </div>
  );
};

const Phone: React.FC<PartProps> = ({ th, r }) => {
  const k = r.w / 200;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 16 * k, left: "50%", width: 60 * k, height: 12 * k, marginLeft: -30 * k, borderRadius: 99, background: th.line }} />
      <svg width={70 * k} height={70 * k} viewBox="0 0 24 24">
        <path d="M8 5.5v13l11-6.5z" fill={th.ink} />
      </svg>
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

const Lock: React.FC<{ th: ShortsTheme; size: number; o: number }> = ({ th, size, o }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={th.accent} strokeWidth={(LINE * 24) / size} strokeLinecap="round" strokeLinejoin="round" style={{ opacity: o }}>
    <path d="M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
    <path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0-2 0m-3-5V7a4 4 0 1 1 8 0v4" />
  </svg>
);

const Box: React.FC<PartProps> = ({ th, r, it, t, plan }) => {
  const k = r.w / 300;
  const lock = actionAt(plan, it.id, "lock", t, 0.35);
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 34 * k, left: "50%", width: 110 * k, height: 18 * k, marginLeft: -55 * k, borderRadius: 99, background: th.line }} />
      <div style={{ marginTop: 30 * k }}>
        <Lock th={th} size={96 * k} o={lock} />
      </div>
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
  const since = plan.spans.get(it.id)?.[0]?.[0] ?? 0;
  return <Ring th={th} r={r} hand={(t - since) * 2.4} />;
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

const Code: React.FC<PartProps> = ({ th, r }) => {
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
        <div key={i} style={{ ...bar(th, `${w * 100}%`, 14 * k, c), marginLeft: `${ind * 8}%` }} />
      ))}
    </div>
  );
};

const countText = (label: string | undefined, n: number) => (label?.includes("#") ? label.replace("#", String(n)) : label);

const Card: React.FC<PartProps> = ({ th, r, it, t, plan, lang }) => {
  const label = lang === "en" ? it.labelEn ?? it.label : it.label;
  const ev = plan.events.find((e) => e.beat.item === it.id && e.beat.do === "count");
  const n = ev ? Math.round((ev.beat.value ?? 0) * c01((t - ev.t) / COUNT_SEC)) : 0;
  return (
    <div style={{ position: "absolute", inset: 0, background: th.panel2, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_SANS, fontWeight: 900, fontSize: r.h * CARD_FONT, color: th.ink, whiteSpace: "nowrap" }}>
      {/* 한글 잉크가 줄 상자 가운데보다 아래 앉아 글자만 조금 올린다 */}
      <span style={{ transform: `translateY(${-r.h * 0.03}px)` }}>{ev ? countText(label, n) : label}</span>
    </div>
  );
};

const PARTS: Record<StageItem["kind"], React.FC<PartProps>> = {
  doc: Doc,
  browser: Browser,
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
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {links.map((l, i) => (
          <g key={i} opacity={l.o} fill="none" stroke={l.reject && t >= l.t + 0.25 + SEND_SEC * REJECT_AT ? th.refuse : th.muted} strokeWidth={LINE} strokeLinecap="round" strokeLinejoin="round">
            {/* 길이 0짜리 칸이 끝에 점을 찍지 않게 "1 2"와 1.06에서 시작 */}
            <path d={elbow(l.pts)} pathLength={1} strokeDasharray="1 2" strokeDashoffset={1.06 - 1.06 * l.draw} />
            <path d={chevron(l.pts)} opacity={c01((l.draw - 0.85) / 0.15)} />
          </g>
        ))}
      </svg>
      {[...plan.items.values()].map((it) => {
        const o = opacityAt(plan, it.id, t);
        const r = rectAt(plan, it.id, t);
        if (!r || o <= 0.005) return null;
        const Part = PARTS[it.kind];
        const lit =
          actionAt(plan, it.id, "mark", t, 0.3) > 0.5 ||
          plan.events.some((e) => e.beat.do === "send" && e.beat.to === it.id && t >= e.t + SEND_SEC);
        // 받지 않은 쪽은 문서가 멈춘 뒤 잠깐 경고색 테두리
        const refused = plan.events.some(
          (e) => e.beat.do === "reject" && e.beat.to === it.id && t >= e.t + 0.25 + SEND_SEC * REJECT_AT && t < e.t + 0.25 + SEND_SEC * REJECT_AT + 1.2,
        );
        const label = it.kind === "card" ? undefined : lang === "en" ? it.labelEn ?? it.label : it.label;
        const ev = plan.events.find((e) => e.beat.item === it.id && e.beat.do === "count");
        const shown = ev ? countText(label, Math.round((ev.beat.value ?? 0) * c01((t - ev.t) / COUNT_SEC))) : label;
        const rise = (1 - o) * 30;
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
                border: BARE.has(it.kind) ? undefined : `${BORDER}px solid ${refused ? th.refuse : lit ? th.accent : th.muted}`,
                boxSizing: "border-box",
                overflow: BARE.has(it.kind) ? "visible" : "hidden",
              }}
            >
              <Part th={th} r={{ ...r, w: r.w - (BARE.has(it.kind) ? 0 : 2 * BORDER), h: r.h - (BARE.has(it.kind) ? 0 : 2 * BORDER) }} it={it} t={t} plan={plan} lang={lang} />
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
      {/* 보내는 문서 — 선이 그려진 뒤 길을 따라 날아간다 */}
      {links.map((l, i) => {
        const p = c01((t - l.t - 0.25) / SEND_SEC);
        // 받지 않음: 선 끝 앞에서 멈추고 X가 찍힌 채 1.2초 머물다 사라진다
        const stopAt = REJECT_AT;
        const held = l.reject ? (t - l.t - 0.25 - SEND_SEC * stopAt) : -1;
        if (p <= 0 || (!l.reject && p >= 1) || (l.reject && held > 1.6)) return null;
        const q = l.reject ? Math.min(p / stopAt, 1) : p;
        const [x, y] = along(l.pts, (l.reject ? stopAt : 1) * (1 - Math.pow(1 - q, 2.2)));
        const w = 66;
        const h = 84;
        const shake = l.reject && held > 0 && held < 0.3 ? Math.sin(held * 60) * 6 * (1 - held / 0.3) : 0;
        const fade = l.reject && held > 1.2 ? 1 - (held - 1.2) / 0.4 : 1;
        const xMark = l.reject ? c01(held / 0.18) : 0;
        return (
          <div
            key={`tok${i}`}
            style={{
              position: "absolute",
              left: x - w / 2 + shake,
              top: y - h / 2,
              opacity: fade,
              width: w,
              height: h,
              borderRadius: Math.min(th.radius, 12),
              background: th.panel2,
              border: `${BORDER}px solid ${xMark > 0 ? th.refuse : th.accent}`,
              boxSizing: "border-box",
              padding: "14px 12px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div style={bar(th, "70%", 8, th.accent)} />
            <div style={bar(th, "90%", 6)} />
            <div style={bar(th, "60%", 6)} />
            {xMark > 0 && (
              <svg width={88} height={88} viewBox="0 0 88 88" style={{ position: "absolute", left: (w - 88) / 2 - BORDER, top: (h - 88) / 2 - BORDER, opacity: xMark }}>
                <circle cx={44} cy={44} r={42} fill={th.refuse} />
                <path d="M30 30 L58 58 M58 30 L30 58" stroke="#FFFFFF" strokeWidth={LINE + 3} strokeLinecap="round" />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
};
