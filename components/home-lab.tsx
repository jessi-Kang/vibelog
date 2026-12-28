"use client";
/**
 * 실험실 주제 목록 페이지(/lab). 카드(LabCardView), 관리자 카드 끼우기(useLabCards), 쉬는 줄(labRest)은
 * 홈(components/home-mixed.tsx)이 같이 쓴다. 카드 오른쪽에 최근 랩로그를 둔다.
 * 주제는 content/lab.json에 한 줄을 더하면 생기고, 아직 글이 없어도 보인다 — 메모가 모이는 중이다.
 * 위계·숨김 표시는 프로젝트·채널 목록과 같다 (12/12): 마지막 메모 순, 최근 7일 메모가 있으면 카드, 없으면
 * 쉬는 주제로 접는다. 숨긴 주제는 관리자에게만 숨김 표시와 함께 끼워 넣는다.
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
import { Card, EmptyState, SectionHeader, StatusBadge, recentAside } from "./ui";
import { firstSentence } from "@/lib/project-name";
import { AnonCard, CardFoot, CardMeta, CardTitle, LEAD_SPAN, LatestPanel, PANEL_GRID, RestList, cardPanel, type CardPanel, type RestItem } from "./vibelog";
import { HiddenChip, HiddenCount, usePrivate } from "./private-data";

type Topic = LabCard & { hiddenTopic?: boolean };

/** 채널과 같다: 관리자 칸이 같은 주제의 공개 칸을 대신하고, 익명 카드는 같은 별칭 글자의 원래 카드로 바꾼다 */
export function useLabCards(publicTopics: LabCard[]): Topic[] {
  const cards = usePrivate()?.lab ?? [];
  const aliases = new Set(cards.map((t) => t.alias).filter(Boolean));
  const base: Topic[] = publicTopics.filter((t) => !(t.anon && t.alias && aliases.has(t.alias)));
  const bySlug = new Map([...base, ...cards].map((t) => [t.slug, t] as const));
  return [...bySlug.values()].sort((a, b) => b.lastNote.localeCompare(a.lastNote));
}

const nameOf = (t: Topic, en: boolean) => (en ? (t.nameEn ?? t.name) : t.name);
const hrefOf = (t: Topic) => (t.hiddenTopic ? `/private/lab/${t.slug}` : `/lab/${t.slug}`);
const whenOf = (t: Topic, lang: "ko" | "en") => (t.lastNote ? humanizeLastActive(t.lastNote, lang) : lang === "en" ? "no notes yet" : "메모 없음");

/** 쉬는 주제 한 줄. 미공개 주제는 누를 수 없어 주소를 비운다 */
export function labRest(t: Topic, lang: "ko" | "en"): RestItem {
  return {
    key: `lab-${t.slug}`,
    icon: labIcon(t),
    color: projectColor(t.slug),
    name: nameOf(t, lang === "en"),
    chip: t.hiddenTopic && <HiddenChip by="lab" />,
    when: whenOf(t, lang),
    href: t.anon ? undefined : hrefOf(t),
    track: ["lab-row", t.slug],
  };
}

const LATEST = { ko: "최근 랩로그", en: "Latest lab log" };

export function LabCardView({ topic: t, panel, kind }: { topic: Topic; panel?: CardPanel; kind?: string }) {
  const { lang } = useLang();
  const en = lang === "en";
  const name = nameOf(t, en);
  const about = en ? (t.aboutEn ?? t.about) : t.about;
  const hiddenLogs = !t.hiddenTopic && t.visibleLogs != null ? t.logs - t.visibleLogs : 0;
  // 상태는 랩로그가 나온 공개 주제가 LIVE, 메모만 있거나 미공개면 BUILDING — 프로젝트 카드와 같은 배지를 같은 자리에 둔다 (12/28)
  const meta = (
    <>
      <StatusBadge status={t.logs > 0 && !t.anon && !t.hiddenTopic ? "live" : "building"} />
      <CardMeta
        lead={t.logs > 0 ? (en ? `${t.logs} lab log${t.logs === 1 ? "" : "s"}` : `랩로그 ${t.logs}편`) : en ? "Gathering notes" : "메모를 모으는 중"}
        date={whenOf(t, lang)}
      />
      {hiddenLogs > 0 && <HiddenCount n={hiddenLogs} />}
    </>
  );
  if (t.anon) return <AnonCard panel={panel} name={name} kind={kind} meta={meta} label={LATEST} />;
  return (
    <Card
      className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
        panel ? PANEL_GRID[panel] : ""
      }`}
    >
      <div className="flex h-full flex-col gap-2.5">
        <Link href={hrefOf(t)} {...ev("lab-card", t.slug)} aria-label={`${name} ${en ? "topic" : "주제 보기"}`} className="absolute inset-0 z-0 rounded-lg" />
        <CardTitle icon={labIcon(t)} color={projectColor(t.slug)} name={name} chip={t.hiddenTopic && <HiddenChip by="lab" />} kind={kind} />
        {about && <p className="m-0 text-base leading-[1.55] text-muted">{firstSentence(about)}</p>}
        <CardFoot>{meta}</CardFoot>
      </div>
      {panel && <LatestPanel at={panel} latest={t.latest} label={LATEST} />}
    </Card>
  );
}

export function HomeLab({
  topics: publicTopics,
  buildDate,
}: {
  topics: LabCard[];
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 (프로젝트·채널 목록과 같다) */
  buildDate: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const topics = useLabCards(publicTopics);
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);
  // 프로젝트·채널 목록과 같은 갈래: 최근 7일 메모가 있는 주제는 카드, 나머지는 접힌 목록 (lib/commit-hours.ts splitResting)
  const { shown, rest, collapse } = splitResting(topics, (t) => t.lastNote, today);
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader level={1} title={en ? "Lab" : "실험실"} aside={recentAside(topics.length, en)} />
      {topics.length === 0 && (
        <EmptyState
          title={en ? "No lab topics yet" : "아직 실험실 주제가 없습니다"}
          body={en ? "Records that are neither a project nor a channel gather here by topic." : "프로젝트도 채널도 아닌 기록이 주제별로 여기 모입니다."}
        />
      )}
      <div className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 lg:grid-cols-1 ${LEAD_SPAN.tablet}`}>
        {/* 홀수면 맨 앞(가장 최근) 카드가 두 열을 다 쓴다. 순서는 이미 최근 것부터다 */}
        {shown.map((t, i) => (
          <LabCardView key={t.slug} topic={t} panel={cardPanel({ lead: i === 0 && shown.length % 2 === 1, oneColumn: true })} />
        ))}
      </div>
      {collapse && (
        <RestList
          below={shown.length > 0}
          title={en ? "Resting · no notes in 7 days" : "쉬는 주제 · 최근 7일 메모 없음"}
          items={rest.map((t) => labRest(t, lang))}
        />
      )}
    </section>
  );
}
