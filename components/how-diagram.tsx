/**
 * 소개 "어떻게 돌아가나"의 흐름 그림 — 재료 → 매일 밤 AI → 글.
 * 흐름은 FLOWS 배열 한 줄씩이라, 기록 갈래가 늘면 한 줄을 더하면 된다.
 * 가운데 밤 실행 칸은 모든 흐름이 같이 지나가는 한 곳이라 줄을 가로질러 하나로 그린다.
 */

type Text = { ko: string; en: string };

export interface HowFlow {
  key: string;
  icon: keyof typeof ICONS;
  source: Text;
  /** 재료의 실제 항목 */
  parts: Text;
  output: Text;
  /** 같이 나오는 것 (쇼츠 등) */
  extra?: Text;
  outIcon: keyof typeof ICONS;
  /** 아직 열지 않은 갈래 — 점선으로 */
  pending?: boolean;
}

/* Tabler outline 좌표 (@iconify-json/tabler) */
const ICONS = {
  commit: ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0m3-9v6m0 6v6"],
  photo: [
    "M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z",
    "m3 16l5-5c.928-.893 2.072-.893 3 0l5 5",
    "m14 14l1-1c.928-.893 2.072-.893 3 0l3 3",
  ],
  flask: ["M9 3h6m-5 6h4m-4-6v6L6 20a.7.7 0 0 0 .5 1h11a.7.7 0 0 0 .5-1L14 9V3"],
  refresh: ["M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4m-4 4a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"],
  file: ["M14 3v4a1 1 0 0 0 1 1h4", "M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2M9 9h1m-1 4h6m-6 4h6"],
  notes: ["M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zm4 2h6m-6 4h6m-6 4h4"],
} as const;

function Icon({ name, className = "" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      aria-hidden
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** 가로 화살표 — 데스크톱에서 칸 사이 */
function ArrowH({ dashed }: { dashed?: boolean }) {
  return (
    <div aria-hidden className="flex w-full items-center self-center px-2">
      <div className={`h-0 flex-1 border-t-2 ${dashed ? "border-dashed border-line-strong" : "border-line-strong"}`} />
      <svg viewBox="0 0 8 10" width={8} height={10} className="text-line-strong">
        <path d="M0 0l8 5l-8 5z" fill="currentColor" />
      </svg>
    </div>
  );
}

/** 세로 화살표 — 모바일에서 덩어리 사이 */
function ArrowDown() {
  return (
    <div aria-hidden className="flex flex-col items-center py-1.5">
      <div className="h-3 w-0 border-l-2 border-line-strong" />
      <svg viewBox="0 0 10 8" width={10} height={8} className="text-line-strong">
        <path d="M0 0l10 0l-5 8z" fill="currentColor" />
      </svg>
    </div>
  );
}

function Box({
  icon,
  title,
  sub,
  accent,
  pending,
}: {
  icon: keyof typeof ICONS;
  title: string;
  sub?: string;
  accent?: boolean;
  pending?: boolean;
}) {
  const frame = pending ? "border border-dashed border-line-strong bg-transparent" : "bg-panel";
  return (
    <div className={`flex h-full min-w-0 items-start gap-3 rounded-md p-3 ${frame}`}>
      <Icon name={icon} className={accent ? "mt-0.5 text-accent" : "mt-0.5 text-muted"} />
      <div className="flex min-w-0 flex-col gap-1">
        <div className="text-sm font-bold text-ink">{title}</div>
        {sub && <div className="text-xs leading-relaxed text-ink-soft">{sub}</div>}
      </div>
    </div>
  );
}

export function HowDiagram({ flows, lang }: { flows: HowFlow[]; lang: "ko" | "en" }) {
  const run: Text = { ko: "AI 자동 실행", en: "Automatic AI run" };
  const writes: Text = { ko: "AI가 한국어와 영어로 씁니다", en: "AI writes it in Korean and English" };
  const label = lang === "ko" ? "기록이 글이 되는 흐름" : "How records become posts";
  return (
    <figure aria-label={label} className="m-0">
      {/* 데스크톱 — 재료 | → | 자동 실행(한 칸, 줄을 가로지름) | → | 글 */}
      <div
        className="hidden gap-y-3 sm:grid"
        style={{ gridTemplateColumns: "minmax(0,1fr) 44px 128px 44px minmax(0,1fr)" }}
      >
        <div
          className="col-start-3 flex flex-col items-center justify-center gap-2 rounded-md bg-accent-soft p-3 text-center"
          style={{ gridRow: `1 / span ${flows.length}` }}
        >
          <Icon name="refresh" className="text-accent" />
          <div className="text-sm font-bold text-ink">{run[lang]}</div>
          <div className="text-xs leading-relaxed text-ink-soft">{writes[lang]}</div>
        </div>
        {flows.map((f, i) => (
          <div key={f.key} className="contents">
            <div className="col-start-1" style={{ gridRow: i + 1 }}>
              <Box icon={f.icon} title={f.source[lang]} sub={f.parts[lang]} pending={f.pending} />
            </div>
            <div className="col-start-2 flex" style={{ gridRow: i + 1 }}>
              <ArrowH dashed={f.pending} />
            </div>
            <div className="col-start-4 flex" style={{ gridRow: i + 1 }}>
              <ArrowH dashed={f.pending} />
            </div>
            <div className="col-start-5" style={{ gridRow: i + 1 }}>
              <Box icon={f.outIcon} title={f.output[lang]} sub={f.extra?.[lang]} accent={!f.pending} pending={f.pending} />
            </div>
          </div>
        ))}
      </div>

      {/* 모바일 — 데스크톱 그림을 세로로 돌린 꼴: 재료들 ↓ 자동 실행 ↓ 글들 (같은 순서라 줄이 짝이다). 글도 재료처럼 한 줄에 하나씩 — 2단이던 때는 위아래 짝이 안 맞고 셋째 칸 옆이 비었다 (12/15) */}
      <div className="flex flex-col sm:hidden">
        <div className="flex flex-col gap-2">
          {flows.map((f) => (
            <Box key={f.key} icon={f.icon} title={f.source[lang]} sub={f.parts[lang]} pending={f.pending} />
          ))}
        </div>
        <ArrowDown />
        <div className="flex items-center gap-3 rounded-md bg-accent-soft p-3">
          <Icon name="refresh" className="text-accent" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="text-sm font-bold text-ink">{run[lang]}</div>
            <div className="text-xs leading-relaxed text-ink-soft">{writes[lang]}</div>
          </div>
        </div>
        <ArrowDown />
        <div className="flex flex-col gap-2">
          {flows.map((f) => (
            <Box key={f.key} icon={f.outIcon} title={f.output[lang]} sub={f.extra?.[lang]} accent={!f.pending} pending={f.pending} />
          ))}
        </div>
      </div>
    </figure>
  );
}
