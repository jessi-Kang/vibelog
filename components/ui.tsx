/**
 * 코어 UI — .claude/skills/vibelog-design/components/{core,navigation,feedback} 재구현.
 * 값(색·크기·간격·라운드)은 핸드오프 그대로, 표현만 Tailwind로.
 */
import { materialLabel } from "@/lib/source-count";
import Link from "@/components/intent-link";
import type { ReactNode, CSSProperties } from "react";
import { ev } from "@/lib/track";
import { T } from "./lang";

export function Wordmark({ size = 18 }: { size?: number }) {
  // 헤더 로고는 모노 — 터미널 톤과 맞춘다
  return (
    <span
      className="font-mono font-bold leading-none tracking-[.01em] text-ink"
      style={{ fontSize: size }}
    >
      vibelog
    </span>
  );
}

/** 글 끝에 붙는 작은 값(날짜·번호·해시) 앞의 간격 6px — 여백으로 두면 값만 다음 줄로 넘어갈 때 들여쓴 것처럼 밀렸다. 빈칸은 줄이 꺾이는 자리에서 사라진다 */
export const TailSpace = () => <span className="[word-spacing:.17em]"> </span>;

export function Card({
  stripe,
  inset,
  dim,
  interactive,
  className = "",
  style,
  children,
}: {
  stripe?: string; // 상단 3px 상태 띠 색
  inset?: boolean;
  dim?: boolean;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={`rounded-lg border border-line ${inset ? "bg-bg" : "bg-panel"} ${
        dim ? "opacity-80" : ""
      } ${interactive ? "transition-colors duration-150 hover:border-line-strong" : ""} ${className}`}
      style={{
        ...(stripe ? { borderTop: `3px solid ${stripe}` } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * 목록 머리 오른쪽의 정렬 기준과 개수 — 홈·목록 페이지의 프로젝트·채널·실험실 칸이 같이 쓴다 (12/12).
 * 프로젝트 칸에만 있고, 그것도 5개부터 붙어서 채널·실험실 칸에는 나오지 않았다. 세 칸 모두 최근 활동순으로 세운다.
 */
export function recentAside(count: number, en: boolean): string | undefined {
  if (count === 0) return undefined;
  return en ? `by recent activity · ${count}` : `최근 활동순 · ${count}`;
}

export function SectionHeader({
  title,
  aside,
  href,
  level = 2,
}: {
  title: ReactNode;
  aside?: ReactNode;
  href?: string;
  /** 페이지 자신의 제목이면 1 — 목록·로그·소개 페이지에 h1이 없어 화면 읽기 프로그램이 페이지 제목을 찾지 못했다 (12/15) */
  level?: 1 | 2;
}) {
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className="flex items-baseline justify-between gap-3">
      {/* 섹션 제목은 이름표 — 카드 왼쪽 선과 같은 자리에서 시작한다 (12/12, 1px 안쪽에 떠 있었다) — 내용보다 약하게 (10/11, 시안 2안) */}
      <H className="text-base font-medium text-muted">{title}</H>
      {aside &&
        (href ? (
          <Link
            href={href}
            {...ev("section-more", href, false)}
            className="hit font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85"
          >
            {aside}
          </Link>
        ) : (
          <span className="font-sans text-xs tabular-nums text-muted">{aside}</span>
        ))}
    </div>
  );
}

export function EmptyState({
  title,
  titleAs: TitleTag = "div",
  body,
  hint,
  action,
  compact,
  fill,
}: {
  title: ReactNode;
  /** 이 상태가 페이지의 본문 전부일 때는 h1으로 — 페이지에 제목이 하나는 있어야 한다 */
  titleAs?: "div" | "h1";
  body?: ReactNode;
  hint?: string;
  action?: ReactNode;
  compact?: boolean;
  /**
   * 프로젝트·채널·실험실 탭 칸의 빈 화면 — 브라우저 화면 아래, 푸터 위 기본 여백까지 늘리고
   * 글은 상자 한가운데에 둔다. 글 몇 줄 높이의 점선 상자만 위에 떠 있으면 그 아래가 통째로 비어
   * 화면이 덜 된 것처럼 보였다 (12/12). 늘어나는 높이는 main(flex-1) → 2단 격자 → 탭 칸 →
   * 이 상자로 이어지는 flex-1 줄에서 온다.
   */
  fill?: boolean;
}) {
  return (
    <div
      role="status"
      className={`flex flex-col gap-2 rounded-lg border border-dashed border-line-strong ${
        compact ? "px-[18px] py-4" : "px-[22px] py-7"
      }${fill ? " flex-1 items-center justify-center text-center" : " items-start"}`}
    >
      <TitleTag className="m-0 text-md font-bold leading-snug">{title}</TitleTag>
      {body && (
        <p className="m-0 text-base leading-relaxed text-muted">
          {body}
        </p>
      )}
      {hint && (
        <code className="mt-0.5 rounded-sm bg-panel2 px-2 py-1 font-mono text-xs text-ink-soft">
          {hint}
        </code>
      )}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

const STATUS_META: Record<
  string,
  { label: string; text: string; stripe: string }
> = {
  idea: { label: "idea", text: "text-ink-soft", stripe: "#a3acb8" },
  building: { label: "building", text: "text-warn", stripe: "#ffb454" },
  // 배포는 됐지만 아직 릴리즈 선언 전 — live(민트)와 구분되는 블루
  preview: { label: "preview", text: "text-preview", stripe: "#7fb0ff" },
  live: { label: "live", text: "text-accent", stripe: "#5ee1c3" },
  // 만들다 멈춘 프로젝트 — 회색 PAUSED는 끝난 것처럼 보여 이름과 색을 바꿨다 (10/17, 시안
  // docs/project-status-and-private.html)
  resting: { label: "resting", text: "text-rest", stripe: "#b8a6e8" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS_META[status] ?? STATUS_META.building;
  return (
    <span
      className={`whitespace-nowrap font-mono text-2xs font-medium uppercase tracking-[.08em] ${s.text}`}
    >
      ● {s.label}
    </span>
  );
}

/**
 * 쇼츠가 있는 글 표시 — 글자("쇼츠 ▶") 대신 Tabler `movie` 아이콘 (시안 docs/post-short-icon.html D안).
 * 쇼츠가 없는 글에는 아무것도 붙이지 않는다. SVG의 <title>은 React 19 SSR에서 비므로
 * 이름은 aria-label, 마우스를 올렸을 때 뜨는 설명은 바깥 span의 title로 남긴다.
 */
export function ShortMark({ label, size = 12, inRow = false }: { label: string; size?: number; inRow?: boolean }) {
  return (
    // inRow: 글 목록의 메타 줄(MonoMeta)은 줄 상자 가운데에 맞추는데, 옆 글자의 잉크가 줄 상자 가운데보다
    // 아래에 앉아 아이콘이 1.9px 떠 보였다 (4배 화면에서 잰 값). 그만큼 내린다
    <span className={`inline-flex text-accent${inRow ? " translate-y-[2px]" : ""}`} title={label}>
      <svg
        role="img"
        aria-label={label}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="block shrink-0"
      >
        <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm4-2v16m8-16v16M4 8h4m-4 8h4m-4-4h16m-4-4h4m-4 8h4" />
      </svg>
    </span>
  );
}

/** 삽질 표시 — 그날 이야기의 중심이 삽질인 글 (frontmatter failStory). 되돌아오는 화살표 선 아이콘(Tabler
 *  `arrow-loop-left`, 12/13). 글자 배지("삽질")는 낡아 보였고, 삽 그림은 한국어 속어를 옮긴 것이라
 *  영어 화면에서 뜻이 통하지 않았다. 쇼츠 필름 표시(ShortMark)와 같은 크기·자리 */
export function FailMark({ label, size = 12, inRow = false }: { label: string; size?: number; inRow?: boolean }) {
  return (
    <span className={`inline-flex text-warn${inRow ? " translate-y-[2px]" : ""}`} title={label}>
      <svg
        role="img"
        aria-label={label}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="block shrink-0"
      >
        <path d="M13 21V8a4 4 0 1 1 4 4H4m4 4-4-4 4-4" />
      </svg>
    </span>
  );
}

export function MonoMeta({
  items,
  className = "",
}: {
  items: (string | { text: ReactNode; tone?: "warn" | "accent" | "soft"; className?: string })[];
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2.5 font-sans text-2xs tabular-nums text-muted ${className}`}
    >
      {items.map((m, i) => {
        const t = typeof m === "string" ? { text: m } : m;
        const tone =
          t.tone === "warn"
            ? "text-warn"
            : t.tone === "accent"
              ? "text-accent"
              : t.tone === "soft"
                ? "text-ink-soft"
                : "";
        return (
          <span key={i} className={`${tone} ${"className" in t ? (t.className ?? "") : ""}`}>
            {t.text}
          </span>
        );
      })}
    </div>
  );
}

/** 글 목록 정보 줄의 원료 수 — "커밋 N"이나 "소스 N", 셀 것이 없으면 빈 목록 (lib/source-count.ts) */
export function materialMeta(d: { commits?: number; sources?: number }): { text: ReactNode }[] {
  const ko = materialLabel(d, false);
  return ko ? [{ text: <T ko={ko} en={materialLabel(d, true)} /> }] : [];
}

/**
 * 소개 카드의 바깥 링크 — 한 줄에 하나씩, 이름은 왼쪽·화살표는 오른쪽 끝.
 * 한 줄에 이어 두던 때는 셋째 링크만 아랫줄로 떨어져 버튼이 깨진 것처럼 보였다 (12/12).
 * 한글 링크 이름이 고정폭 폰트로 나와 글자 사이가 벌어졌던 것도 여기서 한글 폰트로 맞춘다.
 * 한글은 줄 상자 가운데보다 아래에 잉크가 앉아서 글자만 1px 올린다 (광학 가운데).
 */
export function LinkRows({
  links,
}: {
  links: { href: string; label: ReactNode; external?: boolean; color?: string; tone?: "accent" | "muted" }[];
}) {
  return (
    <ul data-link-rows className="m-0 flex list-none flex-col self-stretch border-y border-line p-0">
      {links.map((l, i) => {
        const cls = `group flex min-h-[44px] items-center justify-between gap-3 font-sans text-sm transition-colors duration-150 ${
          l.tone === "muted" ? "text-muted hover:text-ink" : l.color ? "hover:opacity-85" : "text-accent hover:opacity-85"
        }`;
        const inner = (
          <>
            {/* 기준은 위아래 선 사이의 가운데다 — 글자와 화살표의 잉크 가운데를 각각 그 줄에 맞춘다. 화살표를
                글자에 맞추던 때는 둘 다 가운데보다 위에 떴다 (12/16). 글자가 15px로 커진 뒤로는 0.9px 처져 있어 글자만 1px 올린다 (12/23). 화살표 크기는 접힌 정보 줄의 펼침 표시와 같다 */}
            <span className="-translate-y-px truncate">{l.label}</span>
            <span aria-hidden className="flex-none -translate-y-[0.5px] text-base opacity-70">
              <Arrow bare dir={l.external ? "out" : "right"} />
            </span>
          </>
        );
        return (
          <li key={i} className={i > 0 ? "border-t border-line" : ""}>
            {l.external ? (
              <a href={l.href} target="_blank" rel="noopener noreferrer" className={cls} style={l.color ? { color: l.color } : undefined}>
                {inner}
              </a>
            ) : (
              <Link href={l.href} {...ev("card-link", l.href, false)} className={cls} style={l.color ? { color: l.color } : undefined}>
                {inner}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 정보 표의 이름 칸·값 칸 — 접은 줄(`CardFacts`)도 같은 칸을 써서 값이 한 세로줄에서 시작한다 */
const FACT_GRID = "grid grid-cols-[88px_minmax(0,1fr)] items-baseline gap-x-4 font-sans text-sm tabular-nums";

/**
 * 소개 카드의 정보 표 — 뜻이 같은 것끼리 이어 놓는다(상태·스택 / 활동 / 기록). 줄 간격은 모두 같다 —
 * 묶음 사이만 6px 더 띄우던 때는 묶음이 한두 줄뿐이라 묶음으로 읽히지 않고 간격이 들쭉날쭉해 보였다 (12/24).
 * 이름은 한글 폰트로 — 고정폭 폰트에는 한글이 없다.
 */
export function FactGroups({ groups }: { groups: [string, ReactNode, ReactNode][][] }) {
  return (
    <dl className={`m-0 w-full gap-y-2.5 ${FACT_GRID}`}>
      {groups.flat().map(([key, k, v]) => (
        <div key={key} className="contents">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="m-0 text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 소개 카드 아래 칸의 정보 표 — 좁은 화면(한 줄로 쌓일 때)은 위에 선을 긋는다.
 * 바로 위 칸이 링크 목록(`LinkRows`)으로 끝나면 그 목록의 아랫선이 이미 있어 선을 긋지 않는다 —
 * 둘 다 긋던 때는 폰에서 링크 아래에 선 두 줄이 16px 틈을 두고 겹쳐 보였다 (12/13).
 */
export function CardFacts({ groups, summary }: { groups: [string, ReactNode, ReactNode][][]; summary?: string[] }) {
  const cls =
    "w-full border-t border-line pt-4 md:border-t-0 md:pt-0 lg:pt-1 [:has(>[data-link-rows]:last-child)+&]:border-t-0 max-md:[:has(>[data-link-rows]:last-child)+&]:pt-0";
  if (!summary?.length) return <div className={cls}><FactGroups groups={groups} /></div>;
  // 폰에서는 정보 표를 한 줄로 접는다 (12/15) — 소개 카드가 첫 화면의 70%를 차지해, 탭 주소로 들어와도
  // 내용이 첫 화면 아래에 있었다. 접은 줄은 고른 항목만 "이름 값"으로(앞에 !를 붙인 항목은 값만) 덩어리째 잇는다.
  // 접은 줄은 링크 목록의 한 줄과 같은 44px 줄로 둔다 — 바로 앞 형제는 숨긴 넓은 화면 표라 `+`로는 링크 목록을
  // 못 찾아 위에 16px 틈이 남았고, 아래는 카드 여백까지 더해져 접힌 카드가 길어 보였다 (12/15). 링크 목록이 없으면 위에 선을 긋는다.
  // 접힌 줄은 윗선부터 카드 아래 테두리까지가 한 칸이다 — 카드 아래 여백(p-5)을 통째로 당겨 줄이 그 칸을 채우고, 글자와 펼침 표시는
  // 칸 가운데에 온다. 12px만 당기던 때는 남은 8px이 아래에만 붙어 글자 위 11px·아래 17px이었고 펼침 표시도 3.5px 떠 있었다 (12/23).
  // 위아래 12px이면 한 줄일 때 링크 줄과 같은 높이다. 한글은 줄 상자 가운데보다 낮게 앉아 글자만 1px 올린다.
  // 접은 줄은 한 줄에 드는 만큼만 고른다 — 글 개수는 바로 아래 탭 숫자와 같아서 뺐다. 셋을 이어 두던 때는 폭이 모자라
  // 글 개수는 상태 옆, 마지막 활동은 아랫줄로 갈려 같은 급의 정보가 다른 급처럼 보였다 (12/23)
  // 펼침 표시는 링크 줄 화살표와 오른쪽 끝선을 맞춘다(아이콘 안 여백만큼 밀어 낸다)
  const all = groups.flat();
  const picked = summary.flatMap((k) => {
    const bare = k.startsWith("!");
    const hit = all.find(([key]) => key === (bare ? k.slice(1) : k));
    return hit ? [{ key: hit[0], bare, label: hit[1], value: hit[2] }] : [];
  });
  // 펼친 표에는 접은 줄에 이미 있는 항목을 넣지 않는다 — 펼쳐도 그 줄이 남아 상태와 마지막 활동이 두 번씩 보였다 (12/23)
  const rest = groups.flat().filter(([key]) => !picked.some((p) => p.key === key));
  // 접은 줄이 "이름 값" 하나면 펼친 표와 같은 칸에 놓는다 — 이름 바로 뒤에 값을 두던 때는 펼쳤을 때 그 값만
  // 아래 값들보다 왼쪽에서 시작하고 이름 글자도 혼자 컸다 (12/24)
  const single = picked.length === 1 && !picked[0].bare ? picked[0] : null;
  return (
    <>
      <div className={`hidden md:block ${cls}`}>
        <FactGroups groups={groups} />
      </div>
      <details className="group w-full border-t border-line md:hidden [&:last-child:not([open])]:-mb-5 [:has(>[data-link-rows]:last-child)~&]:-mt-4 [:has(>[data-link-rows]:last-child)~&]:border-t-0">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 py-3 font-sans text-sm text-ink-soft [&::-webkit-details-marker]:hidden">
          {/* 가운뎃점은 덩어리 앞에 두고 줄 첫머리의 점은 왼쪽 밖으로 밀어 가린다 — 뒤에 붙이던 때는 줄이 꺾이면
              윗줄 끝에 점이 혼자 남았다 (12/15). 영문 상태값은 한글보다 낮게 앉아 기준선을 맞춘 뒤 1.25px 올린다 —
              상자 가운데로 맞추면 화면 폭에 따라 0.3px나 1.3px로 달라졌다 (12/23) */}
          {single ? (
            <span className={`min-w-0 -translate-y-px ${FACT_GRID}`}>
              <span className="text-xs text-muted">{single.label}</span>
              <span className="text-ink">{single.value}</span>
            </span>
          ) : (
          <span className="min-w-0 -translate-y-px overflow-hidden">
            <span className="-ml-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
              {picked.map((p) => (
                <span key={p.key} className="flex items-baseline gap-2 whitespace-nowrap">
                  <span aria-hidden className="w-1 text-center text-line-strong">·</span>
                  {!p.bare && <span className="text-muted">{p.label}</span>}
                  <span className={`text-ink ${p.bare ? "-translate-y-[1.25px]" : ""}`}>{p.value}</span>
                </span>
              ))}
            </span>
          </span>
          )}
          <ChevronDown size={16} className="-mr-[3px] text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="border-t border-line pt-4">
          <FactGroups groups={[rest]} />
        </div>
      </details>
    </>
  );
}

/**
 * 펼침 표시 (Tabler chevron-down) — 누르면 목록이 열리는 칩·고르기 칸 오른쪽에 둔다. 글자 ▾를 쓰던 때는
 * 폰에서 점처럼 작게 보여 화살표로 읽히지 않았다 (12/13). 색은 부모 글자색을 따른다
 */
export function ChevronDown({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9l6 6l6-6" />
    </svg>
  );
}

/** 넘어가기 표시 (Tabler chevron-right) — 상자 전체가 링크일 때 오른쪽 끝에 둔다 (글의 프로젝트 설명 상자). 색은 부모 글자색 */
export function ChevronRight({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6l6 6l-6 6" />
    </svg>
  );
}

/** 고른 항목 표시 (Tabler check) — 글자 ✓는 폰트마다 굵기·높이가 달라 옆 글자와 어긋났다 (12/13). */
export function CheckMark({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

/** 닫기·풀기 표시 — Tabler x. 글자 ✕는 폰트마다 굵기·높이가 달라 옆 글자와 어긋난다 */
export function XMark({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

/**
 * 링크 화살표 (Tabler arrow-right·arrow-left·arrow-up-right) — 사이트에는 글자 화살표(→ ← ↗)를 쓰지 않는다.
 * 글자 화살표는 폰트마다 굵기·높이가 달라 옆 글자와 어긋나 보였다 (12/13). 크기는 옆 글자에 맞춰 1em,
 * 세로는 글자 가운데에 맞춘다. 색은 부모 글자색을 따른다.
 * 글자와의 간격은 아이콘이 직접 띄운다(0.4em) — 쓰는 곳에서 띄어쓰기로 띄우던 때는 부모가 flex면
 * 띄어쓰기가 지워져 화살표가 글자에 붙었고, flex가 아닌 곳은 띄어쓰기 한 칸이 화살표 안 여백과 겹쳐 좁았다 (12/13).
 * 그래서 쓰는 곳은 띄어쓰기 없이 글자 바로 뒤(왼쪽 화살표는 바로 앞)에 둔다. 혼자 서거나 부모 gap이 띄우는 자리는 `bare`
 * 그림 칸은 선이 그려진 폭만큼만 잡는다(VIEW). 24칸 그대로 두던 때는 화살표 양옆에 0.2em씩 빈 칸이 붙어,
 * 테두리 버튼 끝에 놓이면 오른쪽 여백이 왼쪽보다 넓어 보였다 (12/13 "전체 로그" 버튼).
 */
const ARROW_PATHS = {
  right: "M5 12h14m-6 6l6-6m-6-6l6 6",
  left: "M5 12h14M5 12l6 6m-6-6l6-6",
  out: "M17 7L7 17M8 7h9v9",
  up: "M12 5v14m6-8l-6-6m-6 6l6-6",
} as const;

/** 선 굵기 2의 반(1)까지 넣은 가로 범위 — 세로는 24칸 그대로 두어 글자 가운데 맞춤을 바꾸지 않는다 */
const ARROW_VIEW = {
  right: { x: 4, w: 16 },
  left: { x: 4, w: 16 },
  out: { x: 6, w: 12 },
  up: { x: 4, w: 16 },
} as const;

export function Arrow({
  dir = "right",
  bare = false,
  className = "",
}: {
  dir?: keyof typeof ARROW_PATHS;
  bare?: boolean;
  className?: string;
}) {
  const gap = bare ? "" : dir === "left" ? "mr-[0.4em]" : "ml-[0.4em]";
  const v = ARROW_VIEW[dir];
  return (
    <svg
      viewBox={`${v.x} 0 ${v.w} 24`}
      width={`${v.w / 24}em`}
      height="1em"
      aria-hidden
      className={`inline-block flex-none align-[-0.125em] ${gap} ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ARROW_PATHS[dir]} />
    </svg>
  );
}


/** Tabler info-circle — 안내 문구 앞에 단다 */
export function InfoIcon({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={`flex-none ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0-18 0" />
      <path d="M12 9h.01" />
      <path d="M11 12h1v4h1" />
    </svg>
  );
}

/**
 * 안내 문구(기준일·그래프 읽는 법·비교 조건) — 데이터와 섞여 그 줄의 값처럼 읽히지 않게 인포 아이콘을 앞에 달고,
 * `divided`면 위에 선을 그어 떼어 놓는다 (12/14 — "2026-12-14 기준 값"이 마지막 게시물 줄에 붙어 그 게시물 정보로 읽혔다).
 */
export function InfoNote({ children, divided = false, className = "" }: { children: ReactNode; divided?: boolean; className?: string }) {
  return (
    <p className={`m-0 flex items-start gap-1.5 text-xs leading-[1.6] text-muted ${divided ? "mt-1 border-t border-line pt-3" : ""} ${className}`}>
      <InfoIcon size={14} className="mt-[2px]" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** 읽지 못했거나 실패한 것을 알리는 원 안 느낌표 — 댓글의 실패 안내와 같은 모양 */
export function AlertIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={`block flex-none ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

/**
 * 칸 밖에 홀로 놓이는 알림 한 줄 (12/30) — 앞에 아이콘이 없으면 바로 위아래 칸의 설명인지 따로 알리는 말인지 구분되지 않는다.
 * 글이 두 줄이 되어도 아이콘은 첫 줄에 맞춘다. 색은 쓰는 곳에서 더한다
 */
export function AlertNote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-start gap-[8px] text-md leading-[22px] ${className}`}>
      {/* 그림 양옆이 1.3px씩 비어 있어 원의 왼쪽 끝을 위아래 칸 테두리에 맞추고, 높이는 글자 가운데에 맞춘다 */}
      <AlertIcon className="-ml-[1.3px] mt-[3.5px]" />
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** 줄글 속 링크 (12/31, 시안 A안) — 글자색은 본문 그대로 두고 민트 밑줄로만 알린다. 글자색까지 바꾸면
 *  한 문단에서 링크, 용어, 형광펜이 저마다 다른 색이 되어 형광펜이 묻혔다. 글 본문(.post-body)도 같은 모양이다 */
export const PROSE_LINK = "text-inherit underline decoration-accent decoration-1 underline-offset-4 transition-colors duration-150 hover:text-ink";

/**
 * 팝업과 목록 끝의 작은 버튼 (12/30) — 보이는 크기는 32px, 누르는 영역은 `.hit`이 44px로 넓힌다.
 * 버튼 자체를 44px로 그리면 옆의 12–15px 글보다 버튼이 먼저 보였다. 나란히 둘 때는 12px 띄워 넓힌 영역이 겹치지 않게 한다.
 * 색과 테두리는 쓰는 곳에서 더한다
 */
export const SMALL_BTN = "hit inline-flex h-[32px] flex-none cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-[12px] font-sans text-xs font-semibold leading-none transition-colors duration-150";

/**
 * 탭 안의 하위 고르기 줄 (12/21) — 성과 탭의 기간 버튼과 디자인 가이드의 문서 고르기가 같은 짜임을 쓴다.
 * 왼쪽에 고르기 버튼 묶음, 오른쪽에 안내 줄(기준일·버전)과 공유·눈 아이콘.
 * 1024 미만은 고르기와 아이콘이 첫 줄, 안내 줄은 그 아래 줄. 넓은 화면은 한 줄이고 안내 줄과 아이콘이 오른쪽에 붙는다
 */
export const SEG_WRAP = "inline-flex self-start rounded-lg border border-line p-1";
export function segBtn(on: boolean): string {
  return `min-h-[36px] cursor-pointer rounded-md border-0 px-3.5 font-sans text-sm font-bold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
    on ? "bg-panel2 text-ink" : "bg-transparent text-muted hover:text-ink"
  }`;
}
export function SubBar({ control, info, actions }: { control: ReactNode; info?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      {control}
      <span aria-hidden className="flex-1 max-lg:hidden" />
      {info && (
        <p className="m-0 flex items-center gap-1.5 font-sans text-xs text-muted max-lg:order-2 max-lg:w-full">
          <InfoIcon size={14} />
          <span className="min-w-0">{info}</span>
        </p>
      )}
      {actions && <span className="ml-auto flex max-lg:order-1">{actions}</span>}
    </div>
  );
}
