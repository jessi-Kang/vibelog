"use client";
/**
 * 홈 프로젝트 섹션 — 최근 7일 안에 커밋이 있는 것만 카드, 나머지는 접힌 목록 (채널·실험실 칸과 같은 기준, lib/commit-hours.ts splitResting).
 *
 * 처음엔 상태값(building·live만 카드)으로 갈랐다. 그러자 preview(배포했고 정식 공개 전)가
 * 통째로 "쉬는 프로젝트"로 접혔다 — 오늘 커밋 49개인 lie-detective와 어제 커밋한 apart가
 * 접히고, 2주 넘게 커밋이 없는 building 셋이 펼쳐졌다 (10/10 지적). building은
 * "배포 주소 없고 30일 안에 푸시"라 쉬어도 한 달은 building이고, 배포한 프로젝트는
 * 아무리 쉬어도 paused가 되지 않는다. 그래서 접는 기준을 상태값에서 떼어 최근 활동으로
 * 본다. 7일은 홈 통계 줄의 "이번 주"와 같은 창(오늘 포함 7일, KST)이다.
 */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import { useEffect, useState } from "react";
import { leadFirst, splitResting, todayKst } from "@/lib/commit-hours";
import type { Project } from "@/lib/content";
import { humanizeLastActive } from "@/lib/format";
import { useLang } from "./lang";
import { Card, SectionHeader, EmptyState, recentAside } from "./ui";
import { LEAD_SPAN, LOCK, ProjectCard, cardPanel, type ProjectLatest } from "./vibelog";
import { ProjectIcon } from "./project-icon";
import { projectColor } from "@/lib/project-color";
import { HiddenChip, usePrivate } from "./private-data";


export function HomeProjects({
  projects,
  buildDate,
  latest,
  wide = false,
  level = 2,
}: {
  /** 목록 페이지(/projects 등)에서는 이 칸 제목이 페이지 제목(h1)이다 */
  level?: 1 | 2;
  projects: Project[];
  /** 프로젝트 목록 페이지 — 홈은 넓은 화면에서 반쪽 칸이다 */
  wide?: boolean;
  /** 한 줄을 다 쓰는 카드의 오른쪽 칸에 두는 최근 글 */
  latest?: Record<string, ProjectLatest>;
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 */
  buildDate: string;
}) {
  const { lang } = useLang();
  // 관리자면 익명 카드를 원래 카드로 바꾼다 — 별칭 글자로 짝을 찾는다 (components/private-data.tsx)
  const priv = usePrivate();
  if (priv) {
    const real = new Map(priv.projects.map((p) => [p.alias, p]));
    projects = projects.map((p) => (p.anon && p.alias && real.get(p.alias)) || p);
  }
  // 페이지는 빌드 때 만들어진다. 며칠 빌드가 없으면 그사이 7일을 넘긴 프로젝트가
  // 펼쳐진 채 남으므로, 화면이 뜬 뒤 방문자의 오늘로 다시 구분한다
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);
  const { shown: active, rest, collapse } = splitResting(projects, (p) => p.lastActivity, today);
  const shown = leadFirst(active, (p) => p.lastWorkAt);
  const oneColumn = projects.length <= 6;

  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader level={level}
        title={lang === "ko" ? "프로젝트" : "Projects"}
        aside={recentAside(projects.length, lang === "en")}
      />
      {projects.length === 0 ? (
        <EmptyState
          title={lang === "ko" ? "아직 등록된 프로젝트가 없습니다" : "No projects registered yet"}
          body={
            lang === "ko"
              ? "레포에 topic vibelog를 달면 1시간 안에 카드가 생깁니다."
              : "Add the vibelog topic to a repo and a card appears within an hour."
          }
        />
      ) : (
        // grid-cols-1을 기본에 박아 둔다 — 없으면 암묵적 열이 auto라 카드의
        // max-content(스택 줄 전체)만큼 넓어진다. truncate는 폭이 제한될 때만
        // 먹는다. 프로젝트 둘일 때는 스택 줄이 짧아 우연히 맞았고, Anchor의
        // 스택 여덟 개가 들어오자 320px 화면에서 카드가 616px로 벌어져 홈이
        // 가로로 300px 넘쳤다 (9/20 실측). minmax(0,1fr)이 폭을 화면에 묶는다.
        <div
          className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 ${
            oneColumn ? `lg:grid-cols-1 ${LEAD_SPAN.tablet}` : LEAD_SPAN.always
          }`}
        >
          {shown.map((p, i) => (
            <ProjectCard key={p.slug} project={p} panel={cardPanel({ lead: i === 0 && shown.length % 2 === 1, listPage: wide, oneColumn })} latest={latest?.[p.slug]} />
          ))}
        </div>
      )}
      {/* 쉬는 프로젝트 — 카드로 펼치기는 없앴다. 눌러 들어가면 다 보이니 목록은 이름과
          마지막 활동만 둔다. 상태 표시도 뺐다 — 한 줄에 셋이면 좁은 화면에서 이름이 밀렸다 (10/11) */}
      {collapse && (
        <Card className={shown.length > 0 ? "mt-1.5 p-0" : "p-0"}>
          <div className="border-b border-line px-[18px] py-2.5 font-sans text-xs text-muted">
            {lang === "ko" ? "쉬는 프로젝트 · 최근 7일 커밋 없음" : "Resting · no commits in 7 days"}
          </div>
          {rest.map((p, i) => {
            const row = `flex items-center gap-3 px-[18px] py-3 font-sans text-xs tabular-nums text-muted ${i < rest.length - 1 ? "border-b border-line" : ""}`;
            const body = (
              <>
                <span className="flex min-w-0 flex-1 items-center gap-2 font-sans text-base font-medium text-ink-soft">
                  {/* 아이콘이 없는 프로젝트는 기본 아이콘(코드 꺾쇠)을 그린다 — 빈자리로 두면 이름 시작이 어긋나 보였다 */}
                  <ProjectIcon icon={p.anon ? LOCK : p.icon} size={16} className="self-center" style={{ color: p.anon ? undefined : (p.color ?? projectColor(p.slug)) }} />
                  <span className="truncate">{lang === "en" ? (p.nameEn ?? p.name) : p.name}</span>
                  {p.hidden && <HiddenChip by="project" />}
                </span>
                <span className="flex-none text-right">
                  {humanizeLastActive(p.lastActivity, lang)}
                </span>
              </>
            );
            // 미공개 프로젝트는 누를 수 없다 — 상세 페이지가 없다
            return p.anon ? (
              <div key={p.slug} className={row}>
                {body}
              </div>
            ) : (
              <Link key={p.slug} href={p.href ?? `/projects/${p.slug}`} {...ev("project-row", p.slug)} className={`${row} transition-colors duration-150 hover:bg-panel2`}>
                {body}
              </Link>
            );
          })}
        </Card>
      )}
    </section>
  );
}
