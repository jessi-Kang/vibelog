"use client";
/**
 * 실험실 주제 목록 — 홈 "실험실" 칸과 메뉴 "실험실"(/lab)이 같이 쓴다. 채널 칸과 같은 카드 짜임이다 (12/13 —
 * 한 줄 목록이던 때는 프로젝트·채널 카드와 모양이 달랐다). 목록 페이지(wide)는 카드 오른쪽에 최근 랩로그를 둔다.
 * 주제는 content/lab.json에 한 줄을 더하면 생기고, 아직 글이 없어도 보인다 — 메모가 모이는 중이다.
 * 위계·숨김 표시는 프로젝트·채널 칸과 같다 (12/12): 마지막 메모 순, 최근 7일 메모가 있으면 카드, 없으면
 * 쉬는 주제를 접는다. 숨긴 주제는 관리자에게만 "숨긴 주제" 칩과 함께 끼워 넣는다.
 */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import { useEffect, useState } from "react";
import { splitResting, todayKst } from "@/lib/commit-hours";
import type { LabCard } from "@/lib/content";
import { labIcon } from "@/lib/lab";
import { humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { Card, EmptyState, SectionHeader, recentAside } from "./ui";
import { ProjectIcon } from "./project-icon";
import { firstSentence } from "@/lib/project-name";
import { AnonCard, CardMeta, LEAD_SPAN, LatestPanel, LOCK, PANEL_GRID, cardPanel } from "./vibelog";
import { HiddenChip, HiddenCount, usePrivate } from "./private-data";

export function HomeLab({
  topics: publicTopics,
  emptyState = false,
  wide = false,
  buildDate,
  level = 2,
}: {
  /** 목록 페이지(/projects 등)에서는 이 칸 제목이 페이지 제목(h1)이다 */
  level?: 1 | 2;
  topics: LabCard[];
  emptyState?: boolean;
  wide?: boolean;
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 (프로젝트·채널 칸과 같다) */
  buildDate: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  // 채널 칸과 같다: 관리자 칸이 같은 주제의 공개 칸을 대신하고, 주제째 숨겼으면 "숨긴 주제" 칩과 관리자 주소,
  // 글만 숨긴 주제는 랩로그 수 옆에 숨긴 글 수를 적는다
  const priv = usePrivate();
  // 숨긴 주제는 방문자 칸에 "미공개 주제 A" 익명 카드로 들어 있다 — 관리자에게는 같은 별칭 글자의 원래 카드로 바꾼다
  const privCards = priv?.lab ?? [];
  const privAliases = new Set(privCards.map((t) => t.alias).filter(Boolean));
  const base = publicTopics.filter((t) => !(t.anon && t.alias && privAliases.has(t.alias)));
  const bySlug = new Map([...base, ...privCards].map((t) => [t.slug, t] as const));
  const hiddenTopic = new Set(privCards.filter((t) => t.hiddenTopic).map((t) => t.slug));
  const hiddenLogs = new Map(
    privCards.filter((t) => !t.hiddenTopic && t.visibleLogs != null && t.logs > t.visibleLogs).map((t) => [t.slug, t.logs - (t.visibleLogs ?? 0)] as const),
  );
  const topics = [...bySlug.values()].sort((a, b) => b.lastNote.localeCompare(a.lastNote));
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);
  if (topics.length === 0) {
    if (!emptyState) return null;
    return (
      <section className="flex flex-col gap-3.5">
        <SectionHeader level={level} title={en ? "Lab" : "실험실"} />
        <EmptyState
          title={en ? "No lab topics yet" : "아직 실험실 주제가 없습니다"}
          body={en ? "Records that are neither a project nor a channel gather here by topic." : "프로젝트도 채널도 아닌 기록이 주제별로 여기 모입니다."}
        />
      </section>
    );
  }
  const name = (t: LabCard) => (en ? (t.nameEn ?? t.name) : t.name);
  const href = (t: LabCard) => (hiddenTopic.has(t.slug) ? `/private/lab/${t.slug}` : `/lab/${t.slug}`);
  const icon = (t: LabCard, size: number) => (
    <ProjectIcon icon={labIcon(t)} size={size} className="flex-none self-center" style={{ color: projectColor(t.slug) }} />
  );
  const hiddenNote = (t: LabCard) => <HiddenCount n={hiddenLogs.get(t.slug) ?? 0} />;
  // 프로젝트·채널 칸과 같은 갈래: 최근 7일 메모가 있는 주제는 카드, 나머지는 접힌 목록 (lib/commit-hours.ts splitResting)
  const { shown, rest, collapse } = splitResting(topics, (t) => t.lastNote, today);
  // 홀수면 맨 앞(가장 최근) 카드가 두 열을 다 쓴다 — 프로젝트 칸과 같다. 순서는 이미 최근 것부터다
  const panelOf = (i: number) => cardPanel({ lead: i === 0 && shown.length % 2 === 1, listPage: wide, oneColumn: true });
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader level={level} title={en ? "Lab" : "실험실"} aside={recentAside(topics.length, en)} />
      <div className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 lg:grid-cols-1 ${LEAD_SPAN.tablet}`}>
        {shown.map((t, i) => { const panel = panelOf(i); return t.anon ? (
          <AnonCard
            key={t.slug}
            panel={panel}
            name={name(t)}
            meta={
              <CardMeta
                lead={en ? `${t.weekNotes} note${t.weekNotes === 1 ? "" : "s"} this week` : `이번 주 메모 ${t.weekNotes}`}
                date={t.lastNote ? humanizeLastActive(t.lastNote, lang) : undefined}
              />
            }
          />
        ) : (
          <Card
            key={t.slug}
            className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
              panel ? PANEL_GRID[panel] : ""
            }`}
          >
            <div className="flex h-full flex-col gap-2.5">
              <Link href={href(t)} {...ev("lab-card", t.slug)} aria-label={`${name(t)} ${en ? "topic" : "주제 보기"}`} className="absolute inset-0 z-0 rounded-lg" />
              <h3 className="m-0 flex min-w-0 items-start gap-2 text-lg font-semibold text-ink">
                <span className="mt-1 flex-none">{icon(t, 20)}</span>
                <span className="min-w-0 py-0.5 leading-6">{name(t)}</span>
                {hiddenTopic.has(t.slug) && <HiddenChip by="lab" />}
              </h3>
              {(en ? (t.aboutEn ?? t.about) : t.about) && (
                <p className="m-0 text-base leading-[1.55] text-muted">{firstSentence(en ? (t.aboutEn ?? t.about) : t.about)}</p>
              )}
              <div className="mt-auto flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-0.5 font-sans text-xs tabular-nums text-muted">
                <span className="whitespace-nowrap">
                  {t.logs > 0
                    ? en
                      ? `${t.logs} lab log${t.logs === 1 ? "" : "s"}`
                      : `랩로그 ${t.logs}편`
                    : en
                      ? "Gathering notes"
                      : "메모를 모으는 중"}
                  {hiddenNote(t)}
                </span>
                <span className="whitespace-nowrap">
                  {en ? `${t.weekNotes} note${t.weekNotes === 1 ? "" : "s"} this week` : `이번 주 메모 ${t.weekNotes}`}
                  {t.lastNote ? ` · ${humanizeLastActive(t.lastNote, lang)}` : ""}
                </span>
              </div>
            </div>
            {panel && <LatestPanel at={panel} latest={t.latest} label={{ ko: "최근 랩로그", en: "Latest lab log" }} />}
          </Card>
        ); })}
      </div>
      {collapse && (
        <Card className={shown.length > 0 ? "mt-1.5 p-0" : "p-0"}>
          <div className="border-b border-line px-[18px] py-2.5 font-sans text-xs text-muted">
            {en ? "Resting · no notes in 7 days" : "쉬는 주제 · 최근 7일 메모 없음"}
          </div>
          {rest.map((t, i) => {
            const row = `flex items-center gap-3 px-[18px] py-3 font-sans text-xs tabular-nums text-muted ${i < rest.length - 1 ? "border-b border-line" : ""}`;
            const body = (
              <>
                <span className="flex min-w-0 flex-1 items-center gap-2 font-sans text-base font-medium text-ink-soft">
                  {t.anon ? <ProjectIcon icon={LOCK} size={16} className="flex-none self-center" /> : icon(t, 16)}
                  <span className="truncate">{name(t)}</span>
                  {hiddenTopic.has(t.slug) && <HiddenChip by="lab" />}
                </span>
                <span className="flex-none text-right">{t.lastNote ? humanizeLastActive(t.lastNote, lang) : ""}</span>
              </>
            );
            return t.anon ? (
              <div key={t.slug} className={row}>
                {body}
              </div>
            ) : (
              <Link key={t.slug} href={href(t)} {...ev("lab-row", t.slug)} className={`${row} transition-colors duration-150 hover:bg-panel2`}>
                {body}
              </Link>
            );
          })}
        </Card>
      )}
    </section>
  );
}
