"use client";
/**
 * 자동화 화면 (12/30, 시안 v4) — 관리자만 본다. 값은 /api/private/automation(lib/automation-server.ts), 흐름 정의는 lib/automation.ts.
 *
 * 넓은 화면(1140부터)은 한 장의 흐름도, 그보다 좁으면 갈래마다 접고 펴는 칸이다.
 * 선은 가로와 세로만 쓰고 꺾는 곳은 모두 반지름 12의 1/4 원, 세로는 도착 단계 30px 앞 한 줄에 둔다 — 자유 곡선으로
 * 이은 첫 시안은 갈래가 갈리고 모이는 자리마다 휘는 모양이 달랐다.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CLAUDE_TASKS, LANES, whenText, type AutomationNow, type LaneDef, type StepDef, type StepNow, type StepState } from "@/lib/automation";
import { STEP_ICONS, type StepIcon } from "@/lib/automation-icons";
import { AlertNote, ChevronDown, SMALL_BTN } from "./ui";
import { VisibilityToggle } from "./visibility-toggle";

const REFRESH = 60_000;

// ── 그림의 치수 ────────────────────────────────────────
const COL = 108;
const PAD = 24; // 화면의 모든 칸이 같은 안쪽 여백을 쓴다 — 칸마다 글자 시작선이 달랐다
const LEFT = 236;
const TOP = PAD;
const ROW = 112; // 한 갈래 안의 줄 사이. 갈래 사이(위아래 24와 24)가 이것의 1.5배를 넘어야 갈래끼리 묶인다
const BLOCK = 86;
const HALF = 22; // 단계 칸 한 변 44의 절반
const HALF_ME = 24; // 내가 하는 단계는 지름 48의 원
const BEND = 12;
const STOP = 34;
const GAP = 5; // 선 끝과 칸 테두리 사이
const WIDTH = 1062;
const DEPLOY_X = 1002; // 이름의 오른쪽 끝에서 테두리까지도 24
const POP = 280;

type At = { x: number; y: number };
const PLACE = (() => {
  const pos: Record<string, At> = {};
  const heads: number[] = [];
  let y = 0;
  for (const l of LANES) {
    heads.push(y + TOP);
    for (const s of l.steps) pos[s.id] = { x: LEFT + s.x * COL, y: y + TOP + HALF + s.y * ROW };
    y += TOP * 2 + BLOCK + (l.rows - 1) * ROW;
  }
  const rules = LANES.map((_, i) => heads[i] - TOP).slice(1);
  return { pos, heads, rules, height: y, deploy: { x: DEPLOY_X, y: pos.cw.y } };
})();

function route(x1: number, y1: number, x2: number, y2: number): string {
  if (y1 === y2) return `M${x1} ${y1}H${x2}`;
  const b = x2 - STOP;
  const d = y2 > y1 ? 1 : -1;
  const cw = d > 0 ? 1 : 0;
  return `M${x1} ${y1}H${b - BEND}A${BEND} ${BEND} 0 0 ${cw} ${b} ${y1 + d * BEND}V${y2 - d * BEND}A${BEND} ${BEND} 0 0 ${1 - cw} ${b + BEND} ${y2}H${x2}`;
}

const STEPS = LANES.flatMap((l) => l.steps);
const defOf = Object.fromEntries(STEPS.map((s) => [s.id, s])) as Record<string, StepDef>;
const half = (s: StepDef) => (s.who === "me" ? HALF_ME : HALF);

/** 선이 닿는 쪽의 꺾쇠 — 어느 쪽으로 흐르는지 선만 보고 안다 */
const tip = (x: number, y: number) => `M${x - 4} ${y - 4}L${x} ${y}L${x - 4} ${y + 4}`;

/** 지나온 길인가 — 앞 단계가 끝났고 뒤 단계도 시작했을 때. 배포로 가는 선은 마지막 단계가 끝났을 때 */
function passed(from: StepState, to?: StepState): boolean {
  const off = (x: StepState) => x === "skip" || x === "wait";
  return to === undefined ? from === "done" : from !== "bad" && !off(from) && !off(to);
}

const EDGES = STEPS.flatMap((a) =>
  a.to.map((t) => {
    const b = defOf[t];
    const p = PLACE.pos[a.id];
    const q = b ? PLACE.pos[b.id] : PLACE.deploy;
    return { from: a.id, to: b?.id, d: route(p.x + half(a) + GAP, p.y, q.x - (b ? half(b) : HALF) - GAP, q.y), tip: tip(q.x - (b ? half(b) : HALF) - GAP, q.y) };
  }),
);

// ── 상태의 모양과 말 ────────────────────────────────────
const BOX: Record<StepState, string> = {
  done: "border-ink-soft bg-panel2 text-ink",
  run: "border-preview bg-panel text-preview shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-preview)_16%,transparent)]",
  ask: "border-warn bg-warn text-bg-deep shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-warn)_20%,transparent)]",
  bad: "border-danger bg-panel text-danger shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-danger)_16%,transparent)]",
  skip: "border-dashed border-line-strong bg-panel text-muted",
  wait: "border-line-strong bg-panel text-muted",
};
const TONE: Record<StepState, string> = { done: "text-muted", run: "text-preview", ask: "text-warn", bad: "text-danger", skip: "text-muted", wait: "text-muted" };
const WORD: Record<StepState, string> = { done: "끝남", run: "도는 중", ask: "확인 대기", bad: "실패", skip: "건너뜀", wait: "대기" };
/** 결과가 비었거나 상태를 그대로 적은 것("도는 중")이면 바로 옆 글자와 같다 — 언제 시작했는지, 무엇을 기다리는지로 바꾼다 */
const IDLE: Partial<Record<StepState, string>> = { wait: "앞 단계를 기다림", skip: "이번에는 하지 않음" };
const resultOf = (n: StepNow, now: number) => {
  if (n.text && n.text !== WORD[n.state]) return n.text;
  return n.state === "run" && n.at ? `${whenText(n.at, now)}에 시작` : IDLE[n.state] ?? WORD[n.state];
};
const WHO = { auto: "자동", claude: "Claude", me: "나" } as const;

/** 칸 모서리의 상태 표시 — 색을 구분하지 못해도 모양으로 읽는다. 원과 안쪽 모양을 한 그림에 그려 서로 밀리지 않는다(원을 h-4로 따로 두면 rem이 14px이라 14px이 되어, 16px 모양이 오른쪽 아래로 1px 밀렸다). 건너뜀과 대기는 흐린 칸이 말하므로 붙이지 않는다 */
const MARK: Partial<Record<StepState, { d: string; fill: string; ink?: string }>> = {
  done: { d: "M4.6 8l2.3 2.3l4.5-4.8", fill: "var(--color-line-strong)", ink: "var(--color-ink)" },
  run: { d: "M6.6 5.2l4 2.8l-4 2.8z", fill: "var(--color-preview)" },
  ask: { d: "M8 4.7v4.2M8 11.7v.01", fill: "var(--color-warn)" },
  bad: { d: "M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8", fill: "var(--color-danger)" },
};

function Mark({ state, ring = false, className = "" }: { state: StepState; ring?: boolean; className?: string }) {
  const m = MARK[state];
  if (!m) return null;
  return (
    <svg aria-hidden viewBox="0 0 16 16" width={16} height={16} fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={`block h-[16px] w-[16px] flex-none overflow-visible ${className}`}>
      {ring && <circle cx={8} cy={8} r={10.5} fill="var(--mark-ring)" />}
      <circle cx={8} cy={8} r={8} fill={m.fill} />
      <path d={m.d} stroke={m.ink ?? "var(--color-bg-deep)"} fill={state === "run" ? "var(--color-bg-deep)" : "none"} />
    </svg>
  );
}

const LEGEND: [string, ReactNode][] = [
  ...(["done", "run", "ask", "bad"] as const).map((s): [string, ReactNode] => [s === "ask" ? "내 확인 대기" : WORD[s], <Mark key={s} state={s} />]),
  ["건너뜀", <span key="skip" aria-hidden className="h-[14px] w-[14px] flex-none rounded-[4px] border-[1.5px] border-dashed border-muted" />],
  ["내가 하는 단계", <span key="me" aria-hidden className="h-[14px] w-[14px] flex-none rounded-full border-[1.5px] border-ink-soft" />],
];

const label = (s: StepNow, now: number) => (s.state === "done" && s.at ? whenText(s.at, now) : WORD[s.state]);

function Icon({ name }: { name: StepIcon }) {
  return (
    // 공책은 책갈피가 아래로 나와 그려진 모양이 0.8px 낮다 — 다른 아이콘은 가운데와 0.5px 안이다(재생은 무게 가운데로 맞춰져 있다)
    <svg viewBox={name === "notebook" ? "0 1 24 24" : "0 0 24 24"} width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="block flex-none">
      {STEP_ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

function Box({ def, state, className = "" }: { def: { icon: StepIcon; who: StepDef["who"] }; state: StepState; className?: string }) {
  const me = def.who === "me";
  return (
    <span className={`relative grid flex-none place-items-center border-[1.5px] ${me ? "-m-[2px] h-[48px] w-[48px] rounded-full" : "h-[44px] w-[44px] rounded-[10px]"} ${BOX[state]} ${className}`}>
      <Icon name={def.icon} />
      <Mark state={state} ring className={`absolute ${me ? "-bottom-px -right-px" : "-bottom-[4px] -right-[4px]"}`} />
    </span>
  );
}

/** 누가 하는지와 언제 끝났는지는 다른 정보라 얇은 선으로 나눈다 */
function Meta({ who, state, children }: { who: StepDef["who"]; state: StepState; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap text-xs leading-[18px] tabular-nums ${TONE[state]}`}>
      {who !== "auto" && (
        <>
          <span className="text-muted">{WHO[who]}</span>
          <span aria-hidden className="mx-1.5 h-2.5 w-px bg-line-strong" />
        </>
      )}
      <span>{children}</span>
    </span>
  );
}

function ReviewButtons({ step }: { step: StepNow }) {
  if (!step.review) return null;
  return (
    // 넓힌 누르는 영역이 서로 겹치지 않게 12px 띄운다
    <div className="flex flex-wrap gap-[12px]">
      <Link
        href={step.review.href}
        className={`${SMALL_BTN} bg-warn text-bg-deep hover:bg-warn/90`}
      >
        글 보기
      </Link>
      <VisibilityToggle kind="post" id={step.review.id} hidden name={{ ko: step.review.title }} text="바로 공개" />
    </div>
  );
}

// ── 넓은 화면: 흐름도 ───────────────────────────────────
function Canvas({ data, now }: { data: AutomationNow; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest("[data-step], [data-pop]")) setOpen(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setOpen(null);
      buttons.current[open]?.focus();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const st = (id: string) => data.steps[id].state;
  const edges = EDGES.map((e) => ({ ...e, run: Boolean(e.to && st(e.to) === "run"), on: passed(st(e.from), e.to ? st(e.to) : undefined) }))
    // 지나온 길을 위에 그린다 — 갈래가 모이는 자리에서 어두운 선이 밝은 선을 덮지 않게
    .sort((a, b) => Number(a.on) + Number(a.run) - Number(b.on) - Number(b.run));

  return (
    <div ref={root} className="relative hidden rounded-lg border border-line bg-bg-deep min-[1140px]:block [--mark-ring:var(--color-bg-deep)]" style={{ height: PLACE.height + 2 }}>
      <svg width={WIDTH} height={PLACE.height} aria-hidden className="absolute left-0 top-0">
        {PLACE.rules.map((y) => (
          <path key={y} d={`M${PAD} ${y}H${DEPLOY_X - HALF - STOP - PAD}`} stroke="var(--color-panel2)" />
        ))}
        {edges.map((e) => (
          <g
            key={`${e.from}-${e.to ?? "deploy"}`}
            fill="none"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            stroke={e.run ? "var(--color-preview)" : e.on ? "var(--color-ink-soft)" : "var(--color-line-strong)"}
          >
            <path d={e.d} strokeDasharray={e.run ? "4 5" : undefined} />
            <path d={e.tip} />
          </g>
        ))}
      </svg>
      {LANES.map((l, i) => (
        <section key={l.id} aria-label={l.name}>
          <div className="absolute w-[150px]" style={{ left: PAD, top: PLACE.heads[i] - 5 }}>
            <h3 className="m-0 text-lg font-bold leading-[1.4] text-ink">{l.name}</h3>
            <p className="m-0 mt-[2px] text-xs leading-[18px] text-muted">{l.when}</p>
            <p className="m-0 mt-[12px] text-md leading-[1.4] text-ink-soft">{data.lanes[l.id]}</p>
          </div>
          {l.steps.map((s) => {
            const n = data.steps[s.id];
            const p = PLACE.pos[s.id];
            const dim = n.state === "wait" || n.state === "skip";
            return (
              <div key={s.id}>
                <button
                  ref={(el) => {
                    buttons.current[s.id] = el;
                  }}
                  type="button"
                  data-step={s.id}
                  aria-expanded={open === s.id}
                  aria-label={`${s.name}, ${WHO[s.who]}, ${WORD[n.state]}`}
                  onClick={() => setOpen(open === s.id ? null : s.id)}
                  className="group absolute flex w-[108px] cursor-pointer flex-col items-center rounded-md text-center"
                  style={{ left: p.x - 54, top: p.y - HALF }}
                >
                  <Box def={s} state={n.state} className={`transition-colors duration-150 ${dim || n.state === "done" ? "group-hover:border-ink group-hover:text-ink" : ""} ${open === s.id && (dim || n.state === "done") ? "!border-ink !text-ink" : ""}`} />
                  <span className={`mt-2 whitespace-nowrap text-md leading-[1.35] ${dim ? "text-muted" : "font-medium text-ink"}`}>{s.name}</span>
                  <Meta who={s.who} state={n.state}>
                    {label(n, now)}
                  </Meta>
                </button>
                {open === s.id && <Pop def={s} n={n} now={now} at={p} />}
              </div>
            );
          })}
        </section>
      ))}
      <div className="absolute flex w-[108px] flex-col items-center text-center" style={{ left: DEPLOY_X - 54, top: PLACE.deploy.y - HALF }}>
        <span
          className={`relative grid h-[44px] w-[44px] place-items-center rounded-[10px] border-[1.5px] ${data.deploy.state === "done" ? "border-accent bg-panel2 text-accent" : BOX[data.deploy.state]}`}
        >
          <Icon name="world" />
        </span>
        <span className="mt-2 whitespace-nowrap text-md font-medium leading-[1.35] text-ink">사이트 배포</span>
        <span className={`whitespace-nowrap text-xs leading-[18px] tabular-nums ${TONE[data.deploy.state]}`}>{label({ ...data.deploy, text: "" }, now)}</span>
      </div>
    </div>
  );
}

/**
 * 단계 아래 말풍선 — 단계 이름, 담당, 상태는 바로 위에 보이므로 되풀이하지 않고 결과와 다음에 일어날 일만 적는다.
 * 폭은 내용에 맞춘다. 가장 바깥 단계에서도 그림 밖으로 나가지 않는 폭(POP)까지만 넓어진다
 */
function Pop({ def, n, now, at }: { def: StepDef; n: StepNow; now: number; at: At }) {
  const head = n.review?.title ?? resultOf(n, now);
  const more = [
    n.review ? n.text : "",
    n.state === "bad" && n.at ? `${whenText(n.at, now)}에 실패` : "",
    n.next ? `다음 실행은 ${whenText(n.next, now, true)}` : "",
  ].filter(Boolean);
  const style: CSSProperties = { left: at.x, top: at.y + HALF + 8 + 20 + 18 + 14, maxWidth: POP };
  return (
    <div data-pop role="group" aria-label={def.name} className="absolute z-[3] w-max min-w-[144px] -translate-x-1/2 rounded-lg border border-line-strong bg-panel2 p-[20px] text-left" style={style}>
      <span aria-hidden className="absolute -top-[7px] left-1/2 -ml-[6px] h-[12px] w-[12px] rotate-45 border-l border-t border-line-strong bg-panel2" />
      <p className={`m-0 text-md leading-[1.45] text-ink [overflow-wrap:anywhere] ${n.review ? "font-semibold" : ""}`}>{head}</p>
      {more.map((m) => (
        <p key={m} className="m-0 mt-[6px] text-xs leading-[18px] tabular-nums text-ink-soft">
          {m}
        </p>
      ))}
      {n.review && (
        <div className="mt-[20px]">
          <ReviewButtons step={n} />
        </div>
      )}
    </div>
  );
}

// ── 좁은 화면: 갈래마다 한 칸 ────────────────────────────
function Lane({ lane, data, now, startOpen }: { lane: LaneDef; data: AutomationNow; now: number; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const ask = lane.steps.some((s) => data.steps[s.id].state === "ask");
  // 여러 곳에서 모이는 원료 단계는 들여쓰고 왼쪽 줄기로 잇는다
  const src = lane.steps.filter((s) => s.x === 0 && lane.steps.some((o) => o !== s && o.x === 0));
  const rest = lane.steps.filter((s) => !src.includes(s));
  const st = (s: StepDef) => data.steps[s.id].state;
  return (
    <section className={`break-inside-avoid rounded-lg border bg-panel ${ask ? "border-warn" : "border-line"}`}>
      <h3 className="m-0">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-[16px] py-[12px] text-left md:px-[24px] md:py-[20px]">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-bold leading-[1.4] text-ink">{lane.name}</span>
              <span className="text-xs font-normal leading-normal text-muted">{lane.when}</span>
            </span>
            <span className={`mt-1 block text-md font-normal leading-normal ${ask ? "text-warn" : "text-ink-soft"}`}>{data.lanes[lane.id]}</span>
          </span>
          <ChevronDown size={20} className={`text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      {open && (
        <ol className="m-0 flex list-none flex-col border-t border-line p-[16px] md:p-[24px] [--mark-ring:var(--color-panel)]">
          {[...src, ...rest].map((s, i, all) => {
            const n = data.steps[s.id];
            const inSrc = src.includes(s);
            const next = inSrc ? rest[0] : all[i + 1];
            const on = next ? passed(n.state, st(next)) : false;
            const run = next ? st(next) === "run" : false;
            const tone = (lit: boolean) => `${run ? "border-dashed border-preview" : lit ? "border-ink-soft" : "border-line-strong"} ${lit || run ? "z-[1]" : ""}`;
            const line = tone(on);
            const trunk = tone(inSrc && src.slice(0, i + 1).some((o) => passed(st(o), st(rest[0]))));
            const dim = n.state === "wait" || n.state === "skip";
            const gap = i === 0 ? "" : inSrc ? "mt-3" : "mt-6";
            return (
              <li key={s.id} className={`relative flex min-h-[44px] gap-3 ${gap} ${inSrc ? "ml-[44px]" : ""}`}>
                {next &&
                  (inSrc ? (
                    // 가로로 나와 반지름 12로 꺾이고, 줄기는 다음 원료의 꺾인 자리까지 잇는다
                    <>
                      <span aria-hidden className={`absolute -left-[22.75px] top-[21.25px] h-[12.75px] w-[22.75px] rounded-tl-[12px] border-l-[1.5px] border-t-[1.5px] ${line}`} />
                      <span aria-hidden className={`absolute -left-[22.75px] top-[34px] border-l-[1.5px] ${trunk} ${i === src.length - 1 ? "-bottom-6" : "-bottom-[46px]"}`} />
                    </>
                  ) : (
                    <span aria-hidden className={`absolute -bottom-6 left-[21.25px] top-[44px] border-l-[1.5px] ${line}`} />
                  ))}
                <Box def={s} state={n.state} className="z-[2]" />
                <div className="min-w-0 flex-1 pt-px">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`min-w-0 text-md leading-[1.35] ${dim ? "text-muted" : "font-medium text-ink"}`}>{s.name}</span>
                    <Meta who={s.who} state={n.state}>
                      {label(n, now)}
                    </Meta>
                  </div>
                  <div className={`mt-[2px] text-md leading-[1.45] ${dim ? "text-muted" : "text-ink-soft"}`}>{resultOf(n, now)}</div>
                  {n.review && (
                    <div className="mt-[16px]">
                      <ReviewButtons step={n} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// ── 위쪽 숫자와 아래 두 칸 ───────────────────────────────
function Kpi({ name, count, tone, what }: { name: string; count: number; tone: string; what?: string }) {
  return (
    <div className="border-line px-[16px] py-[12px] [&:not(:first-child)]:border-l md:px-[24px] md:py-[20px]">
      <div className="text-xs leading-normal text-muted">{name}</div>
      <div className="mt-[4px] flex items-baseline gap-2">
        <span className={`text-xl leading-[1.35] tabular-nums ${count ? `font-bold ${tone}` : "text-muted"}`}>{count}</span>
        {count > 0 && what && <span className={`hidden min-w-0 text-md leading-normal min-[1140px]:inline ${tone}`}>{what}</span>}
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-panel px-[16px] pt-[12px] md:px-[24px] md:pb-[4px] md:pt-[20px]">
      <h2 className="m-0 text-lg font-bold leading-[1.4] text-ink">{title}</h2>
      {children}
    </section>
  );
}

const ROW_CLASS = "flex items-baseline gap-3 border-t border-line py-[16px] text-md leading-normal text-ink-soft first:border-0";

/** 끝 글자의 받침에 맞춰 "을"이나 "를"을 붙인다 */
const withObject = (s: string) => `${s}${(s.charCodeAt(s.length - 1) - 0xac00) % 28 ? "을" : "를"}`;

function Body({ data }: { data: AutomationNow }) {
  const now = Date.parse(data.now);
  const by = (state: StepState) => STEPS.filter((s) => data.steps[s.id].state === state);
  const ask = by("ask");
  const run = by("run");
  // 실패는 오늘 기록에서 센다 — 흐름에 없는 정기 점검과 워크플로의 실패도 같은 자리에 적힌다
  const bad = data.log.filter((l) => l.bad);
  const laneOf = (s: StepDef) => LANES.find((l) => l.steps.includes(s))!;
  const busy = LANES.filter((l) => l.steps.some((s) => ["ask", "run", "bad"].includes(data.steps[s.id].state)));
  const opened = busy.length ? busy : [LANES[0]];
  return (
    <>
      <div>
        {/* 아래 줄을 격자 밖에 둔다 — 세 칸을 합친 폭은 반올림으로 모자라 구분선이 오른쪽 테두리에 1px 못 미쳤다 */}
        <div className="rounded-lg border border-line bg-panel min-[1140px]:flex">
          <div className="grid grid-cols-3 min-[1140px]:flex-[3]">
            <Kpi name="내 확인 대기" count={ask.length} tone="text-warn" what={ask[0] && `${laneOf(ask[0]).name} ${ask[0].name}`} />
            <Kpi name="도는 중" count={run.length} tone="text-preview" what={run[0]?.name} />
            <Kpi name="오늘 실패" count={bad.length} tone="text-danger" />
          </div>
          <div className="border-t border-line px-[16px] py-[12px] md:px-[24px] md:py-[20px] min-[1140px]:flex-[1.5] min-[1140px]:border-l min-[1140px]:border-t-0">
            <div className="text-xs leading-normal text-muted">다음 실행</div>
            <div className="mt-[4px] flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-bold leading-[1.35] tabular-nums text-ink">{whenText(data.next.at, now, true)}</span>
              <span className="min-w-0 text-md leading-normal text-ink-soft">{data.next.name}</span>
            </div>
          </div>
        </div>
        {data.missing.length > 0 && <AlertNote className="mt-[12px] text-warn">{withObject(data.missing.join(", "))} 읽지 못했습니다.</AlertNote>}
      </div>

      <section aria-labelledby="flow">
        <h2 id="flow" className="sr-only">
          흐름
        </h2>
        <Canvas data={data} now={now} />
        {/* 칸마다 높이가 달라 격자로 짝지으면 짧은 칸 아래가 빈다 — 두 단으로 이어 채운다 */}
        <div className="flex flex-col gap-[16px] md:block md:columns-2 md:gap-[24px] md:[&>*+*]:mt-[24px] min-[1140px]:hidden">
          {LANES.map((l) => (
            <Lane key={l.id} lane={l} data={data} now={now} startOpen={opened.includes(l)} />
          ))}
        </div>
        <ul className="m-0 mt-[12px] grid list-none grid-cols-[repeat(3,auto)] justify-start gap-x-[20px] gap-y-[4px] p-0 md:flex md:flex-wrap md:gap-x-[16px] min-[1140px]:justify-end">
          {LEGEND.map(([t, c]) => (
            <li key={t} className="flex items-center gap-[6px] text-xs leading-[18px] text-muted">
              {c}
              {t}
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-[16px] md:grid-cols-2 md:gap-[24px]">
        <Panel title="오늘 기록">
          <ol className="m-0 list-none p-0">
            {data.log.length === 0 && <li className={ROW_CLASS}>아직 없습니다.</li>}
            {data.log.map((l) => (
              <li key={`${l.at}${l.name ?? ""}${l.text}`} className={ROW_CLASS}>
                <time dateTime={l.at} className="w-9 flex-none text-xs tabular-nums text-muted">
                  {whenText(l.at, now)}
                </time>
                <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${l.bad ? "text-danger" : ""}`}>
                  {l.name && <span className={`mb-[4px] block ${l.bad ? "" : "text-ink"}`}>{l.name}</span>}
                  {l.text}
                </span>
                {l.claude && <span className="flex-none text-xs text-muted">Claude</span>}
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Claude 정기 점검">
          <ul className="m-0 list-none p-0">
            {data.checks.map((c) => {
              const t = CLAUDE_TASKS.find((x) => x.id === c.id)!;
              return (
                <li key={c.id} className={ROW_CLASS}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-ink">{t.name}</span>
                      {/* 다음 시각 하나에 언제 도는지가 들어 있다 — 주기와 지난 실행까지 적으면 같은 시각이 한 줄에 세 번 나온다 */}
                      <span className="flex-none text-xs tabular-nums text-muted">다음 {whenText(c.next, now, true)}</span>
                    </div>
                    <p className={`m-0 mt-[4px] [overflow-wrap:anywhere] ${c.last ? (c.ok ? "" : "text-danger") : "text-muted"}`}>{c.text || (c.last ? "끝남" : "아직 기록이 없습니다")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export function Automation() {
  const [data, setData] = useState<AutomationNow | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/private/automation", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setData((await r.json()) as AutomationNow);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    // 보고 있는 동안만 다시 받는다
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const t = setInterval(tick, REFRESH);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  return (
    <div className="flex flex-col gap-[24px] md:gap-[32px]">
      <div className="flex flex-col gap-4">
        <h1 className="m-0 text-xl font-bold leading-[1.35] text-ink">자동화</h1>
        <div role="status" className={failed || !data ? "text-md text-ink-soft" : "sr-only"}>
          {failed ? (
            <AlertNote className="text-warn">{data ? "새 값을 받지 못했습니다. 아래는 마지막으로 받은 값입니다." : "불러오지 못했습니다. 잠시 뒤 다시 열어 주세요."}</AlertNote>
          ) : data ? (
            ""
          ) : (
            "불러오는 중"
          )}
        </div>
      </div>
      {data && <Body data={data} />}
    </div>
  );
}
