"use client";
/**
 * 홈의 카드 칸 — 프로젝트·채널·실험실 주제를 한 칸에 최근 활동순으로 섞는다 (12/28 시안 A안).
 * 종류마다 칸을 따로 두던 때는 칸마다 쉬는 목록이 붙어 화면이 길었고, 어제 게시물을 올린 채널이 몇 달 쉰
 * 프로젝트 아래에 있었다. 종류는 카드 오른쪽 위와 쉬는 줄에 적고, 종류별 목록은 메뉴의 목록 페이지가 맡는다.
 * 카드·관리자 카드 끼우기·쉬는 줄은 그 목록 페이지들과 같은 것을 쓴다. 미공개 카드도 종류와 맨 아래 줄을 똑같이 적는다.
 */
import { useEffect, useState, type ReactNode } from "react";
import { leadFirst, splitResting, todayKst } from "@/lib/commit-hours";
import type { ChannelCard, LabCard, Project } from "@/lib/content";
import { ChannelCardView, channelRest, useChannelCards } from "./home-channels";
import { LabCardView, labRest, useLabCards } from "./home-lab";
import { projectRest, useProjectCards } from "./home-projects";
import { useLang } from "./lang";
import { SectionHeader, recentAside } from "./ui";
import { LEAD_SPAN, ProjectCard, RestList, cardPanel, type CardPanel, type ProjectLatest, type RestItem } from "./vibelog";

interface Item {
  /** 마지막 활동 날짜(KST) — 카드에 적히는 날짜라 순서도 이것이 먼저다 */
  date: string;
  /** 마지막 작업 시각 — 같은 날끼리의 순서. 봇 커밋만 있는 프로젝트는 비어 있어 그날의 맨 뒤로 간다 */
  at?: string;
  rest: RestItem;
  card: (panel?: CardPanel) => ReactNode;
}

export function HomeMixed({
  projects: publicProjects,
  channels: publicChannels,
  topics: publicTopics,
  latest,
  buildDate,
}: {
  projects: Project[];
  channels: ChannelCard[];
  topics: LabCard[];
  /** 프로젝트마다 최근 글 — 태블릿에서 한 줄을 다 쓰는 첫 카드의 오른쪽 칸 */
  latest: Record<string, ProjectLatest>;
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 */
  buildDate: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const projects = useProjectCards(publicProjects);
  const channels = useChannelCards(publicChannels);
  const topics = useLabCards(publicTopics);
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);

  const kind = en ? { project: "Project", channel: "Channel", lab: "Lab" } : { project: "프로젝트", channel: "채널", lab: "실험실" };
  const items: Item[] = [
    ...projects.map((p) => ({
      date: p.lastActivity,
      at: p.lastWorkAt,
      rest: { ...projectRest(p, lang), kind: kind.project },
      card: (panel?: CardPanel) => <ProjectCard project={p} panel={panel} latest={latest[p.slug]} kind={kind.project} />,
    })),
    ...channels.map((c) => ({
      date: c.lastPost,
      at: c.lastAt,
      rest: { ...channelRest(c, lang), kind: kind.channel },
      card: (panel?: CardPanel) => <ChannelCardView channel={c} panel={panel} kind={kind.channel} />,
    })),
    ...topics.map((t) => ({
      date: t.lastNote,
      at: t.lastAt,
      rest: { ...labRest(t, lang), kind: kind.lab },
      card: (panel?: CardPanel) => <LabCardView topic={t} panel={panel} kind={kind.lab} />,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? "").localeCompare(a.at ?? ""));

  const { shown: active, rest, collapse } = splitResting(items, (x) => x.date, today);
  const shown = leadFirst(active, (x) => x.at);
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader title={en ? "In the making" : "만들고 있는 것"} aside={recentAside(items.length, en)} />
      <div className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 ${LEAD_SPAN.always}`}>
        {shown.map((x, i) => (
          <div key={x.rest.key} className="min-w-0">
            {x.card(cardPanel({ lead: i === 0 && shown.length % 2 === 1, home: true }))}
          </div>
        ))}
      </div>
      {collapse && (
        <RestList
          below={shown.length > 0}
          title={en ? "Resting · no records in 7 days" : "쉬는 것 · 최근 7일 기록 없음"}
          items={rest.map((x) => x.rest)}
        />
      )}
    </section>
  );
}
