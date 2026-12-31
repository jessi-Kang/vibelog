"use client";
/** vibelog 도메인 컴포넌트 — 핸드오프 components/vibelog/ 재구현.
 * 라벨은 전역 언어 설정을 따르고, 데이터 텍스트(제목 등)는 호출부가
 * <T>로 언어별 값을 넘긴다 (props가 ReactNode인 이유). */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import Image from "next/image";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Project } from "@/lib/content";
import { RUN_LOGS, runLogGroups, type RunLog as RunLogData, type RunLogId, type RunLogLine } from "@/lib/run-log";
import { publicHomepage } from "@/lib/public-homepage";
import { fmtKstStamp, fmtNum, humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { T, useLang } from "./lang";
import { firstSentence, projectBlurb, projectIconOf, projectName } from "@/lib/project-name";
import type { ProjectIcon as Icon } from "@/lib/project-icon";
import { ProjectIcon } from "./project-icon";
import { Arrow, Card, MonoMeta, StatusBadge } from "./ui";
import { HiddenChip, usePrivate } from "./private-data";

/**
 * 방문자에게 보이는 미공개 프로젝트 — 이름 대신 "미공개 A", 설명·주소 없이 상태·스택·마지막
 * 활동만. 누를 수 없다(상세 페이지 없음). 점선 테두리에 바탕 없이 한 단계 물러나 보이게 한다
 * (시안 docs/project-status-and-private.html)
 */
/** 프로젝트 목록 페이지의 넓은 카드 오른쪽 칸 — 그 프로젝트의 최근 글 (12/12) */
export type ProjectLatest = { href: string; date: string; dateEn?: string; title: string; titleEn?: string };

/**
 * 카드 오른쪽에 최근 글 칸을 두는 폭 — 목록 페이지의 한 줄 카드는 넓은 화면(lg), 홀수라 한 줄을 다 쓰는
 * 첫 카드는 두 열이 되는 폭(md)부터, 홈의 첫 카드는 태블릿만(tablet — 넓은 화면에서는 홈이 반쪽 칸이다)
 */
export type CardPanel = "lg" | "md" | "tablet";
export const PANEL_GRID: Record<CardPanel, string> = {
  lg: "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-x-8",
  md: "md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-x-8",
  tablet: "md:max-lg:grid md:max-lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:max-lg:gap-x-8",
};
const PANEL_SHOW: Record<CardPanel, string> = { lg: "hidden lg:flex", md: "hidden md:flex", tablet: "hidden md:max-lg:flex" };

/** 카드가 홀수일 때 첫 카드가 두 열을 다 쓴다. 넓은 화면에서 한 열이 되는 목록은 태블릿에서만 */
export const LEAD_SPAN = {
  always: "md:[&>*:first-child:nth-last-child(odd)]:col-span-2",
  tablet: "md:max-lg:[&>*:first-child:nth-last-child(odd)]:col-span-2",
};

/** 이 카드에 오른쪽 칸을 둘지 — 홈과 메뉴별 목록 페이지가 같이 쓴다 */
export function cardPanel({ lead, home, oneColumn }: { lead: boolean; home?: boolean; oneColumn?: boolean }): CardPanel | undefined {
  if (lead) return home ? "tablet" : "md";
  return oneColumn ? "lg" : undefined;
}

/**
 * 넓은 카드의 오른쪽 칸. 1280에서 설명 한 줄짜리 카드가 1,064px로 늘어나 오른쪽 절반이
 * 비어 있었다 (12/12). 카드 링크(스트레치) 위로 올려 글 링크를 따로 누를 수 있게 한다
 */
export function LatestPanel({ at, latest, anon, label }: { at: CardPanel; latest?: ProjectLatest; anon?: boolean; label?: { ko: string; en: string } }) {
  const { lang } = useLang();
  const en = lang === "en";
  return (
    <div className={`${PANEL_SHOW[at]} min-w-0 flex-col justify-center gap-1.5 border-l border-line pl-7`}>
      <span className="font-sans text-xs tabular-nums text-muted">
        {label ? label[en ? "en" : "ko"] : en ? "Latest log" : "최근 로그"}
        {latest ? ` · ${en ? (latest.dateEn ?? latest.date) : latest.date}` : ""}
      </span>
      {latest ? (
        <Link
          href={latest.href}
          {...ev("latest-log", latest.href)}
          className="relative z-[1] line-clamp-2 font-sans text-md font-semibold leading-snug text-ink transition-colors duration-150 hover:text-accent"
        >
          {en ? (latest.titleEn ?? latest.title) : latest.title}
        </Link>
      ) : (
        <span className="font-sans text-md leading-snug text-muted">
          {anon ? (en ? "Logs stay hidden until launch." : "공개 전이라 글은 숨겨 둡니다.") : en ? "No logs yet." : "아직 글이 없습니다."}
        </span>
      )}
    </div>
  );
}

/**
 * 카드 이름 줄 — 프로젝트·채널·실험실 카드와 미공개 카드가 같이 쓴다 (12/28). 세 가지를 섞어 두는 홈에서는
 * 오른쪽 끝에 종류(kind)를 적는다. 긴 이름은 자르지 않고 두 줄로, 아이콘과 종류는 첫 줄에 맞춘다 (12/24)
 */
export function CardTitle({
  icon,
  color,
  name,
  chip,
  kind,
  anon,
}: {
  icon?: Icon | null;
  color?: string;
  name: ReactNode;
  /** 관리자 화면의 숨김 표시 */
  chip?: ReactNode;
  kind?: string;
  anon?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <h3 className={`m-0 flex min-w-0 items-start gap-2 text-lg ${anon ? "font-medium text-ink-soft" : "font-semibold text-ink"}`}>
        <ProjectIcon icon={anon ? LOCK : icon} size={20} className={`mt-1 flex-none ${anon ? "text-muted" : ""}`} style={anon ? undefined : { color }} />
        {/* 숨김 표시는 이름과 같은 글줄에 둔다 — 칸을 따로 두면 두 칸의 기준선이 따로 반올림돼 눈이 이름과 어긋난다 */}
        <span className="min-w-0 py-0.5 leading-6">{name}{chip && <span className="ml-2 whitespace-nowrap">{chip}</span>}</span>
      </h3>
      {kind && <span className="flex-none whitespace-nowrap py-0.5 font-sans text-xs leading-6 text-muted">{kind}</span>}
    </div>
  );
}

/**
 * 숨긴 대상의 익명 카드 — 프로젝트·채널·실험실 주제가 같이 쓴다 (12/12). 이름 대신 "미공개 A",
 * 점선 테두리, 누를 수 없음. 이름 줄과 맨 아래 줄(meta)은 공개 카드와 같은 것을 같은 자리에 둔다 (12/28)
 */
export function AnonCard({ name, meta, panel, kind, label }: { name: string; meta: ReactNode; panel?: CardPanel; kind?: string; label?: { ko: string; en: string } }) {
  return (
    <div
      className={`h-full rounded-lg border border-dashed border-line px-5 py-[18px] ${
        panel ? PANEL_GRID[panel] : ""
      }`}
    >
      <div className="flex h-full flex-col gap-2.5">
        <CardTitle name={glueTail(name)} kind={kind} anon />
        <CardFoot>{meta}</CardFoot>
      </div>
      {panel && <LatestPanel at={panel} anon label={label} />}
    </div>
  );
}

/**
 * 카드 맨 아래 줄 — 어느 종류든 상태 배지(StatusBadge) 다음에 "이름 · 마지막 날짜"(CardMeta) (12/28).
 * 이름 자리에는 프로젝트가 스택, 채널이 플랫폼, 실험실이 랩로그 수를 둔다. 이번 주 기록 수는 홈 통계 줄에 있어 뺐다
 */
export function CardFoot({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex items-baseline gap-3 pt-0.5 font-sans text-xs tabular-nums text-muted">{children}</div>;
}

/** 쉬는 것 목록의 한 줄에 드는 값 — 프로젝트·채널·실험실 칸이 만들고 RestList가 그린다 */
export type RestItem = {
  key: string;
  icon?: Icon | null;
  color?: string;
  name: string;
  chip?: ReactNode;
  kind?: string;
  /** "8일 전" — 기록이 없으면 "게시물 없음" */
  when: string;
  /** 없으면 미공개라 누를 수 없는 줄이다 */
  href?: string;
  /** 클릭 기록의 자리와 대상 (lib/track.ts) */
  track: [string, string];
};

/** 쉬는 것 목록 — 홈과 메뉴별 목록 페이지가 같이 쓴다. 이름과 마지막 날짜만 두고, 홈에서는 그 사이에 종류를 적는다.
 * 넓은 화면(1024부터)은 두 칸이다 (12/31) — 한 줄에 하나씩이면 이름과 날짜 사이가 비고 세로로 길었다. 순서는 카드와 같이 왼쪽,
 * 오른쪽, 다음 줄이고, 홀수면 마지막 오른쪽 칸을 비운다. 하나뿐이면 줄 전체를 쓴다. 목록 폭이 672px보다 좁은 자리(홈의 왼쪽 칸
 * 514px)는 넓은 화면에서도 한 칸이다 — 나누면 이름이 두 줄로 꺾여 오히려 길어졌다 */
export function RestList({ title, items, below }: { title: string; items: RestItem[]; below: boolean }) {
  const two = items.length > 1;
  return (
    <Card className={`@container p-0 ${below ? "mt-1.5" : ""}`}>
      <div className="border-b border-line px-[18px] py-2.5 font-sans text-xs text-muted">{title}</div>
      <div className={two ? "lg:@2xl:grid lg:@2xl:grid-cols-2" : ""}>
        {items.map((x, i) => {
          // 아래 선은 마지막 줄만 빼고 긋는다 — 두 칸이고 짝수면 마지막 줄에 둘이 있다. 세로선은 왼쪽 칸이 맡는다
          const line = [
            i < items.length - 1 ? "border-b" : "",
            two && items.length % 2 === 0 && i === items.length - 2 ? "lg:@2xl:border-b-0" : "",
            two && i % 2 === 0 ? "lg:@2xl:border-r" : "",
          ].join(" ");
          const row = `flex min-w-0 items-center gap-3 border-line px-[18px] py-3 font-sans text-xs tabular-nums text-muted ${line}`;
          const body = (
            <>
              <span className="flex min-w-0 flex-1 items-center gap-2 font-sans text-base font-medium text-ink-soft">
                <ProjectIcon icon={x.href ? x.icon : LOCK} size={16} className="flex-none self-center" style={x.href ? { color: x.color } : undefined} />
                {/* 좁은 화면에서도 자르지 않고 두 줄로 — 말줄임하면 미공개 A와 C가 같은 이름으로 보였다 (12/28) */}
                <span className="min-w-0 leading-snug">{x.href ? x.name : glueTail(x.name)}{x.chip && <span className="ml-2 whitespace-nowrap">{x.chip}</span>}</span>
              </span>
              {x.kind && <span className="flex-none whitespace-nowrap">{x.kind}</span>}
              {/* 종류가 있으면 날짜 칸 폭을 정해 두어 종류가 줄마다 같은 자리에서 끝난다 */}
              <span className={`flex-none whitespace-nowrap text-right ${x.kind ? "min-w-[5.5em]" : ""}`}>{x.when}</span>
            </>
          );
          return x.href ? (
            <Link key={x.key} href={x.href} {...ev(...x.track)} className={`${row} transition-colors duration-150 hover:bg-panel2`}>
              {body}
            </Link>
          ) : (
            <div key={x.key} className={row}>
              {body}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** 접힌 목록(쉬는 프로젝트·채널·주제)의 익명 줄에 쓰는 자물쇠 (Tabler lock) */
export const LOCK = {
  name: "tabler:lock",
  paths: [{ d: "M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zm6 3a1 1 0 1 0 2 0a1 1 0 0 0-2 0m-3-5V7a4 4 0 1 1 8 0v4" }],
};

/**
 * 카드 맨 아래 줄의 "이름 · 마지막 날짜". 폭이 모자라면 앞말을 통째로 빼고 날짜는 자르지 않는다 —
 * 한 덩어리로 말줄임하던 때는 1280 홈의 반쪽 카드에서 날짜가 "to…"로 잘렸다 (12/24).
 * 날짜를 먼저 놓고 오른쪽부터 채워서, 안 들어가는 앞말이 다음 줄로 넘어가 한 줄 높이에 가려진다
 */
export function CardMeta({ lead, date }: { lead?: string; date?: string }) {
  if (!lead || !date) return <span className="min-w-0 flex-1 truncate">{lead || date}</span>;
  return (
    <span className="flex h-[1lh] min-w-0 flex-1 flex-row-reverse flex-wrap justify-end overflow-hidden">
      <span className="whitespace-nowrap">{date}</span>
      <span className="whitespace-pre">{`${lead} · `}</span>
    </span>
  );
}

export function AnonProjectCard({ project, panel, kind }: { project: Project; panel?: CardPanel; kind?: string }) {
  const { lang } = useLang();
  return (
    <AnonCard
      panel={panel}
      kind={kind}
      name={lang === "en" ? (project.nameEn ?? project.name) : project.name}
      meta={
        <>
          <StatusBadge status={project.status} />
          <CardMeta lead={project.stack.join(" · ").toLowerCase()} date={humanizeLastActive(project.lastActivity, lang)} />
        </>
      }
    />
  );
}

export function ProjectCard({
  project,
  panel,
  latest,
  kind,
}: {
  project: Project;
  /** 오른쪽 칸에 최근 글을 두는 폭. 없으면 두지 않는다 */
  panel?: CardPanel;
  latest?: ProjectLatest;
  /** 종류를 섞어 두는 홈에서만 적는다 */
  kind?: string;
}) {
  const { lang } = useLang();
  if (project.anon) return <AnonProjectCard project={project} panel={panel} kind={kind} />;
  return (
    <Card
      className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
        panel ? PANEL_GRID[panel] : ""
      }`}
    >
      <div className="flex h-full flex-col gap-2.5">
      {/* 카드 전체 = 상세 링크(스트레치). "열기 ↗"만 그 위로 떠서 실제 외부 링크.
          **z는 카드 안에서만 다투는 값이다 (z-[1])** — z-10으로 뒀더니 고정
          탭바(같은 z-10)와 같은 층에서 DOM 순서로 이겨, 카드가 탭바 위로
          올라와 "소개" 자리에 "열기 ↗"가 겹쳐 찍혔다. 층 순서는
          components/shell.tsx 위쪽 주석에 적어 뒀다 */}
      <Link
        href={project.href ?? `/projects/${project.slug}`}
        {...ev("project-card", project.slug)}
        aria-label={`${project.name} 상세 보기`}
        className="absolute inset-0 z-0 rounded-lg"
      />
      {/* 아이콘 + 서비스 이름 (docs/project-icon-places.html ①). 레포 이름은 홈에서 뺐다 —
          GitHub에서 찾아갈 이름은 프로젝트 페이지에 있다 (10/11). 상태는 맨 아래 줄 맨 앞으로 내렸다 —
          카드 위의 상태색 띠가 흔한 AI 디자인처럼 보여서 뺐고, 이름 줄은 이름만 둔다 (10/11, C안) */}
      <CardTitle
        icon={project.icon}
        color={project.color ?? projectColor(project.slug)}
        name={lang === "en" ? (project.nameEn ?? project.name) : project.name}
        chip={project.hidden && <HiddenChip by="project" />}
        kind={kind}
      />
      {projectBlurb(project) && (
        <p className="m-0 text-base leading-[1.55] text-muted">
          {firstSentence(projectBlurb(project, lang === "en"))}
        </p>
      )}
      <CardFoot>
        <StatusBadge status={project.status} />
        {/* 이번 주 커밋은 홈 통계 줄과 인접 중복이라 뺐다 — 상세의 사실 목록에 있다 */}
        <CardMeta lead={project.stack.join(" · ").toLowerCase()} date={humanizeLastActive(project.lastActivity, lang)} />
        {publicHomepage(project) && (
          <a
            href={publicHomepage(project)}
            target="_blank"
            rel="noopener noreferrer"
            className="hit relative z-[1] whitespace-nowrap text-accent transition-opacity duration-150 hover:opacity-85"
          >
            {lang === "ko" ? "열기" : "open"}<Arrow dir="out" />
          </a>
        )}
      </CardFoot>
      </div>
      {panel && <LatestPanel at={panel} latest={latest} />}
    </Card>
  );
}

/** "generate · vibelog/2026-09-10.md" — 여러 프로젝트가 섞이는 실행에서
 * 어느 프로젝트의 줄인지 한눈에 갈리게, "· 레포/" 의 레포 이름만 띄운다 */
function emphasizeRepo(text: string): ReactNode {
  const m = text.match(/^(.*· )?([A-Za-z0-9._-]+)(\/.*)$/);
  if (!m) return text;
  return (
    <>
      {m[1] ?? ""}
      <span className="font-medium text-ink">{m[2]}</span>
      {m[3]}
    </>
  );
}

/** 줄 끝 단어를 앞 단어와 붙인다 — 넘친 줄에 "B"·"배포"나 미공개 이름의 "A" 같은 짧은 조각만 혼자 떨어지지 않게 */
const glueTail = (t: string) => t.replace(/ (\S+)$/, "\u00a0$1");

/** 모바일 실행 기록 — 처음 보이는 줄 수와 "더 보기" 한 번에 더 펴는 줄 수 */
const RUN_FIRST = 6;
const RUN_STEP = 8;

/* 실행 기록의 단계 이름 색 — 에디터의 구문 색처럼 단계 종류만 구분한다 (12/11 B안).
   눈이 피곤하지 않게 사이트 상태색을 한 단계 눌러 쓴다. 없는 단계는 본문색 그대로 */
const STEP_COLOR: Record<string, string> = {
  generate: "text-accent/80",
  publish: "text-accent/80",
  safety: "text-accent/80",
  review: "text-rest/85",
  ground: "text-rest/85",
  listen: "text-rest/85",
  name: "text-rest/85",
  figures: "text-preview/85",
  shorts: "text-preview/85",
  channel: "text-accent/80",
  lab: "text-accent/80",
  warn: "text-warn/85",
  block: "text-danger/85",
};

/** "review   · vibelog/… · 토큰 in 3,393 · out 1,131" → 단계 이름 / 본문 / 토큰 수치.
 * 토큰 수치는 비용을 재는 자라 본문보다 한 발 물러나게 따로 뗀다 */
function splitRunLine(text: string) {
  const m = text.match(/^([a-z]+)\s*· (.*)$/);
  if (!m) return { step: null, body: text, cost: "" };
  const c = m[2].match(/^(.*?)( · (?:(?:대본|script) )?(?:토큰|tokens) .*| · Jev (?:토큰|tokens) .*)$/);
  return { step: m[1], body: c ? c[1] : m[2], cost: c ? c[2] : "" };
}

/** "오늘/어제/N일 전"을 방문 시점 기준으로 — 정적 빌드 값은 자정이 지나면
 * 어긋난다 ("오늘 커밋"과 같은 문제). 서버 렌더 값과 다를 수 있어 경고 억제. */
export function LastActive({ iso }: { iso: string }) {
  const { lang } = useLang();
  return <span suppressHydrationWarning>{humanizeLastActive(iso, lang)}</span>;
}

/** 실행 기록 판에 그리는 한 줄 — 기록 줄이거나 갈래 제목 줄("# 채널로그") */
type RunRow = { head: RunLogId; at?: string } | { line: RunLogLine };

/** 갈래(데브로그·채널로그·랩로그, lib/run-log.ts)마다 제목 줄을 앞에 둔다. 데브로그 줄뿐이면
 * 제목 없이 예전처럼 그린다. 갈래 시각이 판 시각과 다르면(밤 실행 밖에서 돈 갈래) 제목 줄에 적는다 */
function runRows(log: RunLogData, latest: string): RunRow[] {
  const groups = runLogGroups(log);
  if (groups.every((g) => g.id === "devlog")) return log.lines.map((line) => ({ line }));
  return groups.flatMap((g) => [
    { head: g.id, ...(fmtKstStamp(g.at) !== fmtKstStamp(latest) ? { at: g.at } : {}) },
    ...g.lines.map((line) => ({ line })),
  ]);
}

export function RunLog({
  log: publicLog,
  className = "",
}: {
  log: RunLogData;
  /** 바깥 판 크기 — 홈 데스크톱은 옆 프로젝트 열 높이에 맞춰 줄인다 (app/page.tsx) */
  className?: string;
}) {
  const { lang } = useLang();
  // 관리자에게는 미공개 프로젝트 이름을 가리지 않은 원래 줄 (components/private-data.tsx)
  const priv = usePrivate();
  const log = priv?.run ?? publicLog;
  const lines = log.lines;
  // 탭 줄의 시각은 가장 늦게 돈 갈래의 것 — 날짜·시각을 같은 KST 시계로 (UTC 날짜 + KST 시각이 섞여 하루 어긋나 보였다)
  const latest = [log.at, ...Object.values(log.sections ?? {})].reduce((m, t) => (t && t > m ? t : m), log.at);
  const stamp = fmtKstStamp(latest);
  const rows = runRows(log, latest);
  // 모바일은 처음 몇 줄만 보이고 "더 보기"로 조금씩 편다 — 다 펼치면 기록 판이 화면 몇 개
  // 길이가 되어 아래 최근 데브로그까지 한참 내려가야 했다 (12/11). 데스크톱은 판 안 스크롤이라 전부 그린다
  const [shown, setShown] = useState(RUN_FIRST);
  const rest = rows.length - shown;
  // 줄이 적은 밤에는 판을 내용 높이까지만 — 넉넉한 높이를 고정해 두면 3줄짜리 기록 밑이
  // 텅 비었다 (12/11). 내용 높이를 재서 판을 감싼 칸(app/page.tsx)의 최대 높이로 넘기고,
  // 그보다 줄이 많으면 지금처럼 프로젝트 열 끝까지 늘어나 안에서 스크롤한다
  const barRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    const body = bodyRef.current;
    const card = bar?.parentElement;
    const holder = card?.parentElement;
    const region = body?.parentElement;
    if (!bar || !body || !card || !holder || !region) return;
    const fit = () => {
      const cs = getComputedStyle(region);
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const border = card.offsetHeight - card.clientHeight;
      const h = Math.ceil(bar.offsetHeight + body.offsetHeight + pad + border);
      holder.style.setProperty("--run-fit", `${h}px`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(body);
    return () => ro.disconnect();
  }, []);
  return (
    // 판은 테두리만, 줄은 안쪽에서 스크롤한다 — 높이가 줄어도 테두리와 탭 줄은 제자리에 남는다.
    // 코드 에디터처럼 위에 파일 탭, 왼쪽에 줄 번호 (12/11, 시안 B안). 실행 시각은 제목 줄에
    // 이미 있어 탭 줄에는 줄 수만 둔다. 스크롤 영역은 키보드로도 내릴 수 있게 포커스를 받는다
    // overscroll-contain은 페이지 안의 칸에 쓰지 않는다 — 크롬 144부터 내용이 넘치지 않는 칸에도 걸려, 그 위에서는
    // 페이지가 스크롤되지 않았다 (12/22). 뒤 페이지를 멈춰야 하는 팝업에만 쓴다
    <Card
      inset
      className={`flex min-h-0 flex-col overflow-hidden ${className}`}
    >
      <div ref={barRef} className="flex h-8 flex-none items-stretch border-b border-line bg-bg-deep font-mono text-xs">
        <span className="-mb-px flex items-center gap-1.5 border-r border-line bg-bg px-3.5 text-ink-soft shadow-[inset_0_1px_0_var(--color-accent)]">
          <span aria-hidden className="text-accent/80">
            ›_
          </span>
          run.log
        </span>
        <span className="ml-auto flex items-center px-3.5 text-2xs tabular-nums text-muted">
          {stamp} ·{" "}
          {lang === "en" ? `${fmtNum(lines.length)} lines` : `${fmtNum(lines.length)}줄`}
        </span>
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label={lang === "en" ? "Last run log" : "지난 실행 기록"}
        className="flex min-h-0 flex-1 flex-col lg:overflow-y-auto py-2.5 font-mono text-xs leading-[1.9] text-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <div ref={bodyRef}>
        {rows.map((row, i) => {
          if ("head" in row) {
            const k = RUN_LOGS.find((x) => x.id === row.head)!;
            return (
              <div key={i} className={`flex ${i > 0 ? "mt-2" : ""} ${i >= shown ? "max-lg:hidden" : ""}`}>
                <span
                  aria-hidden
                  className="w-7 flex-none select-none pr-2 text-right tabular-nums text-muted/45 sm:w-10 sm:pr-3"
                >
                  {i + 1}
                </span>
                {/* 갈래 제목은 코드의 주석 줄처럼 — 한글이 들어가 한글 폰트로 (고정폭 폰트에 한글이 없다) */}
                <span className="min-w-0 pr-4 text-ink-soft">
                  <span aria-hidden className="font-mono text-muted/70"># </span>
                  <span className="font-sans font-medium">{lang === "en" ? k.en : k.ko}</span>
                  {row.at && <span className="font-mono text-muted/80"> · {fmtKstStamp(row.at)}</span>}
                </span>
              </div>
            );
          }
          const l = row.line;
          const text = lang === "en" ? (l.textEn ?? l.text) : l.text;
          const { step, body, cost } = splitRunLine(text);
          const mark =
            l.kind === "fail" ? (
              <span className="text-danger">✗</span>
            ) : l.kind === "cur" ? (
              <Arrow bare className="text-accent" />
            ) : (
              <span className="text-accent/80">✓</span>
            );
          return (
            <div key={i} className={`flex ${i >= shown ? "max-lg:hidden" : ""}`}>
              {/* 줄 번호는 꾸밈 — 화면 읽기 프로그램에는 읽히지 않는다 */}
              <span
                aria-hidden
                className="w-7 flex-none select-none pr-2 text-right tabular-nums text-muted/45 sm:w-10 sm:pr-3"
              >
                {i + 1}
              </span>
              {l.kind === "cmd" ? (
                <span className="min-w-0 break-words pl-[2ch] pr-4 -indent-[2ch] text-ink">$ {glueTail(text)}</span>
              ) : (
                // 넘친 줄은 단계 이름 다음 자리에 맞춰 들여 쓴다(내어쓰기). 좁은 화면은
                // 들여 쓸 폭이 아까워 표시 글자(✓) 다음 자리까지만 들인다
                <span className="min-w-0 whitespace-pre-wrap break-words pr-4 pl-[2ch] -indent-[2ch] sm:pl-[13ch] sm:-indent-[13ch]">
                  {mark}{" "}
                  {step ? (
                    <>
                      <span className={STEP_COLOR[step] ?? "text-ink-soft/90"}>{step}</span>
                      {/* 단계 이름 칸 맞춤은 넓은 화면에서만 — 좁은 화면은 그 빈칸만큼 글자 칸이 모자라
                          줄이 잘게 꺾였다 (12/11) */}
                      <span className="max-sm:hidden">{" ".repeat(Math.max(0, 8 - step.length))}</span>{" "}
                      <span className="text-line-strong">·</span>{" "}
                      {emphasizeRepo(cost ? body : glueTail(body))}
                      {cost && <span className="text-muted/80">{glueTail(cost)}</span>}
                    </>
                  ) : (
                    emphasizeRepo(body)
                  )}
                  {l.kind === "cur" && <span className="vl-blink">▍</span>}
                </span>
              )}
            </div>
          );
        })}
        </div>
      </div>
      {rows.length > RUN_FIRST && (
        <button
          type="button"
          onClick={() => setShown(rest > 0 ? Math.min(rows.length, shown + RUN_STEP) : RUN_FIRST)}
          aria-expanded={rest <= 0}
          className="flex min-h-[44px] flex-none cursor-pointer items-center justify-center gap-1.5 border-t border-line font-sans text-xs text-muted transition-colors duration-150 hover:text-ink-soft focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent lg:hidden"
        >
          {rest > 0
            ? lang === "en"
              ? `Show more · ${fmtNum(rest)} lines left`
              : `더 보기 · ${fmtNum(rest)}줄 남음`
            : lang === "en"
              ? "Collapse"
              : "접기"}
        </button>
      )}
    </Card>
  );
}

/** 타임라인 변형 — 점 + 세로선 */
export function DevlogTimelineEntry({
  href,
  date,
  repo,
  title,
  summary,
  meta,
  last,
  hollow,
  thumbs,
}: {
  href: string;
  date: ReactNode;
  repo?: string;
  title: ReactNode;
  summary?: ReactNode;
  meta: (string | { text: ReactNode; tone?: "warn" | "accent" | "soft" })[];
  last?: boolean;
  /** 글의 원료 그림 — 채널로그는 게시물 표지(3:4), 랩로그는 메모 캡처(16:10). 목록에서 "게시물 3개"만으로는
      무엇을 모아 쓴 글인지 보이지 않았다 (12/15). 꾸밈 그림이라 alt는 비우고 넷까지만 */
  thumbs?: { src: string; shape: "cover" | "wide" | "capture" }[];
  /** 빈 점 — 그날 한 일이 아닌 글(프로젝트 소개 글)을 하루 글과 구분한다 */
  hollow?: boolean;
}) {
  return (
    // 전체 피드(repo 있음)는 타임라인 점을 프로젝트 식별색으로 — 이름도 같은
    // 색이라 점만 봐도 구분된다.
    // 프로젝트 상세 타임라인(repo 없음)은 기존 민트 점.
    <Link href={href} {...ev("log-row", href)} className="group relative block pl-[22px]">
      {!last && (
        <div className="absolute bottom-[-28px] left-[3.5px] top-4 w-px bg-line" />
      )}
      <div
        className={`absolute left-0 top-1.5 h-2 w-2 rounded-full ${hollow ? "border-2 border-accent bg-bg" : "bg-accent"}`}
        style={
          repo
            ? hollow
              ? { borderColor: projectColor(repo) }
              : { background: projectColor(repo) }
            : undefined
        }
      />
      <div className="flex flex-col gap-1.5">
        {/* 프로젝트 이름은 색만 — 굵게까지 하면 제목과 힘을 다툰다. 한글이 들어 있어 한글 폰트로 */}
        <div className="flex gap-2.5 font-sans text-xs tabular-nums text-muted">
          {repo && <ProjectTag repo={repo} />}
          <span>{date}</span>
        </div>
        <h3 className="m-0 text-lg font-semibold leading-[1.35] text-ink transition-colors duration-150 group-hover:text-accent">
          {title}
        </h3>
        {/* 요약은 라이트(300) — 제목 600과 세 단계 차이로 한 발 물러난다 (10/11).
            색도 보조 글자색(muted)으로 — ink-soft는 제목과 붙어 너무 진했다 (12/11).
            요약은 문장째 오고, 두 줄을 넘칠 때만 말줄임이 붙는다 (12/13) */}
        {summary && (
          <p className="m-0 line-clamp-2 text-base font-light leading-relaxed text-muted">
            {summary}
          </p>
        )}
        <MonoMeta items={meta} />
        {thumbs && thumbs.length > 0 && (
          <div className="mt-1.5 flex gap-2" aria-hidden>
            {thumbs.slice(0, 4).map((t) => (
              <span
                key={t.src}
                className={`relative block min-w-0 shrink overflow-hidden rounded-sm border border-line bg-panel2 ${t.shape === "cover" ? "aspect-[3/4] w-14 md:w-16" : t.shape === "wide" ? "aspect-video h-[calc(3.5rem*4/3)] flex-none md:h-[calc(4rem*4/3)]" : "aspect-[16/10] w-24 md:w-28"}`}
              >
                <Image src={t.src} alt="" fill sizes={t.shape === "cover" ? "64px" : t.shape === "wide" ? "152px" : "112px"} className="object-cover" />
              </span>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}

/** compact 변형 — 카드 안 행 목록 (홈 최근 데브로그) */
export function DevlogCompactEntry({
  evAt = "log-row",
  href,
  date,
  repo,
  title,
  meta,
  last,
}: {
  href: string;
  date: ReactNode;
  repo?: string;
  title: ReactNode;
  meta: (string | { text: ReactNode; tone?: "warn" | "accent" | "soft"; className?: string })[];
  last?: boolean;
  /** 방문 행동 기록의 자리 이름 (lib/track.ts) — 홈 목록과 글 끝 목록을 구분한다 */
  evAt?: string;
}) {
  return (
    <Link
      href={href}
      {...ev(evAt, href)}
      className={`grid grid-cols-1 items-start gap-3.5 px-[18px] py-3.5 transition-colors duration-150 hover:bg-panel2 sm:grid-cols-[auto_minmax(0,1fr)] ${
        last ? "" : "border-b border-line"
      }`}
    >
      {/* 폰에서는 날짜 칸이 제목 폭을 먹어 제목이 세 줄로 꺾였다 — 날짜를 아래 정보 줄 맨 앞으로 내린다 (12/12) */}
      <div className="hidden pt-0.5 font-mono text-2xs leading-relaxed tabular-nums text-muted sm:block">
        {date}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="text-md font-medium leading-snug text-ink">{title}</div>
        {/* 프로젝트 이름은 전체 피드와 같은 식별색 — 여러 프로젝트가 섞인 목록에서 색만 봐도 구분된다 */}
        <MonoMeta
          items={[
            { text: date, className: "font-mono sm:hidden" },
            ...(repo
              ? [
                  {
                    text: <ProjectTag repo={repo} />,
                  },
                ]
              : []),
            ...meta,
          ]}
        />
      </div>
    </Link>
  );
}

/** 글 목록의 프로젝트 이름 — 앞에 작은 프로젝트 아이콘, 둘 다 프로젝트 색 (10/11, 시안 A안) */
function ProjectTag({ repo }: { repo: string }) {
  return (
    <span
      className="inline-flex items-center gap-1"
      style={{ color: projectColor(repo) }}
    >
      <ProjectIcon icon={projectIconOf(repo)} size={12} />
      <T ko={projectName(repo)} en={projectName(repo, true)} />
    </span>
  );
}
