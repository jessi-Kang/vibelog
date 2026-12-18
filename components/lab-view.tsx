/**
 * 실험실 주제 페이지 (/lab/<slug>) — 프로젝트·채널 페이지와 같은 틀: 왼쪽에 주제 카드(이름·설명·사실),
 * 오른쪽에 랩로그·메모·리서치 탭. 메모·리서치 탭은 글이 읽은 소스를 한 줄씩 접어 최근 것부터 모은다
 * (components/lab-sources-list.tsx). 관리자에게는 검수 중인 글과 아직 공개되지 않은 소스도 숨김 칩과 함께 섞는다 (12/13).
 */
import { labTabs, tabPaths } from "@/lib/view-tab-routes";
import { NameRow } from "@/components/name-row";
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card, EmptyState, CardFacts } from "@/components/ui";
import { PrivateRepoLogs } from "@/components/private-repo-logs";
import { EmptyUnlessHidden, HiddenAwareTabs } from "@/components/hidden-aware";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { fmtDate } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { LabNotesList, LabResearchList } from "@/components/lab-sources-list";
import { labIcon, type LabTopic } from "@/lib/lab";
import type { DevlogEntry, LabNoteRef } from "@/lib/content";
import { forcedPublicNotes, labNotesFile, type LabResearchCard } from "@/lib/lab-sources";

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export function LabView({ topic, logs, research, hidden = false, tab }: { topic: LabTopic; logs: DevlogEntry[]; research: LabResearchCard[]; hidden?: boolean; tab?: string }) {
  const color = projectColor(topic.slug);
  // 글 frontmatter의 메모에는 그림 크기·가리킬 자리가 없다 — 메모 파일에서 같은 id의 값을 붙여 상세 보기가 원래 비율과 테두리로 그린다
  const file = new Map(labNotesFile(topic.slug).map((n) => [n.id, n]));
  const fromLogs: (LabNoteRef & { logHref?: string })[] = logs.flatMap((d) =>
    (d.lab?.notes ?? []).map((n) => {
      const f = n.id ? file.get(n.id) : undefined;
      const extra = f && f.image === n.image ? { width: f.width, height: f.height, marks: f.marks } : {};
      return { ...n, ...extra, logHref: hidden ? `/private${postPath(d)}` : postPath(d) };
    }),
  );
  // 글이 되기 전에 관리자가 "공개"를 누른 메모 — 글 링크 없이 (12/15)
  const notes = [...fromLogs, ...forcedPublicNotes(topic.slug).filter((n) => !fromLogs.some((x) => x.id === n.id))]
    .sort((a, b) => b.at.localeCompare(a.at));
  const tools = [...new Set(notes.map((n) => n.tool).filter((t): t is string => Boolean(t)))];
  const times = [...notes.map((n) => n.at), ...research.map((r) => r.at)].sort();
  const first = times[0];
  const last = times.at(-1);

  const factGroups: [string, React.ReactNode, React.ReactNode][][] = [
    [
      ["n", <T key="k1" ko="메모" en="notes" />, <T key="v1" ko={`${notes.length}개`} en={String(notes.length)} />],
      ...(research.length
        ? [["r", <T key="k1r" ko="리서치" en="research" />, <T key="v1r" ko={`${research.length}편`} en={String(research.length)} />] as [string, React.ReactNode, React.ReactNode]]
        : []),
      ["l", <T key="k2" ko="랩로그" en="lab logs" />, <T key="v2" ko={`${logs.length}편`} en={String(logs.length)} />],
    ],
    ...(tools.length ? [[["t", <T key="k3" ko="다룬 도구" en="tools" />, tools.join(" · ")] as [string, React.ReactNode, React.ReactNode]]] : []),
    [
      ["f", <T key="k4" ko="첫 소스" en="first source" />, first ? fmtDate(kstDay(first)) : "—"],
      ["e", <T key="k5" ko="마지막 소스" en="latest source" />, last ? fmtDate(kstDay(last)) : "—"],
    ],
  ];

  const head = (
    <Card className="p-5 lg:p-6">
      <section className="flex flex-col items-start gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-x-10 md:gap-y-4 lg:flex lg:flex-col">
        <div className="flex flex-col gap-3 self-stretch">
          <NameRow className="relative flex flex-wrap items-start justify-between gap-x-3 gap-y-2 pr-[35px]">
            <h1 className="relative -top-0.5 max-[359px]:-top-px m-0 min-w-0 flex-[1_1_auto] text-xl font-bold tracking-[-.01em] [overflow-wrap:anywhere] lg:-top-px lg:text-[26px]" style={{ color }}>
              <T ko={topic.name} en={topic.nameEn ?? topic.name} />
            </h1>
            <div data-name-buttons className="ml-auto flex h-[1lh] flex-none items-center gap-0.5 hit-pair text-xl group-data-[wrapped]:translate-x-[35px] lg:text-[26px]">
              {!hidden && <ShareButton path={`/lab/${topic.slug}`} />}
              <VisibilityToggle kind="lab" id={topic.slug} hidden={hidden} name={{ ko: topic.name, en: topic.nameEn }} />
            </div>
            <span className="pointer-events-none absolute right-0 top-0 flex h-[1lh] items-center text-xl lg:text-[26px]">
              <ProjectIcon icon={labIcon(topic)} style={{ color }} />
            </span>
          </NameRow>
          <span className="-mt-2 font-sans text-xs text-muted">
            <T ko="실험실 주제" en="Lab topic" />
          </span>
          <p className="m-0 text-md leading-[1.6] text-muted">
            {topic.about ? <T ko={topic.about} en={topic.aboutEn ?? topic.about} /> : <T ko="설명이 아직 없습니다." en="No description yet." />}
          </p>
        </div>
        <CardFacts groups={factGroups} summary={["n", "l", "e"]} />
      </section>
    </Card>
  );

  const timeline = (
    <section className="flex flex-col gap-7 flex-1">
      {!hidden && <PrivateRepoLogs repo={topic.slug} />}
      {logs.length === 0 && (
        <EmptyUnlessHidden repo={topic.slug} on={!hidden} add="logs">
          <EmptyState
            fill
            title={<T ko="아직 랩로그가 없습니다" en="No lab logs yet" />}
            body={<T ko="메모가 3개 모이면 첫 글이 나옵니다." en="The first log is written as soon as three notes have piled up." />}
          />
        </EmptyUnlessHidden>
      )}
      <div className="flex flex-col gap-7 empty:hidden">
        {logs.map((d, i) => (
          <DevlogTimelineEntry
            key={d.date}
            href={hidden ? `/private${postPath(d)}` : postPath(d)}
            date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
            title={<T ko={d.title} en={d.titleEn ?? d.title} />}
            summary={d.summary ? <T ko={d.summary} en={d.summaryEn ?? d.summary} /> : undefined}
            last={i === logs.length - 1}
            thumbs={[...new Set((d.lab?.notes ?? []).map((n) => n.image).filter((x): x is string => Boolean(x)))].map((src) => ({ src, shape: "capture" as const }))}
            meta={[{ text: <SourceCount notes={d.lab?.notes.length ?? 0} research={d.lab?.research?.length ?? 0} /> }]}
          />
        ))}
      </div>
    </section>
  );

  const notesTab = (
    <>
      <LabNotesList topic={topic.slug} notes={notes} />
      {notes.length === 0 && (
        <EmptyUnlessHidden repo={topic.slug} on={!hidden} add="labNotes">
          <EmptyState fill title={<T ko="아직 모은 메모가 없습니다" en="No notes yet" />} body={<T ko="랩로그에 들어간 메모가 여기 모입니다." en="Notes that went into lab logs gather here." />} />
        </EmptyUnlessHidden>
      )}
    </>
  );
  const researchTab = (
    <>
      <LabResearchList topic={topic.slug} research={research} />
      {research.length === 0 && (
        <EmptyUnlessHidden repo={topic.slug} on={!hidden} add="labResearch">
          <EmptyState fill title={<T ko="아직 리서치가 없습니다" en="No research yet" />} body={<T ko="랩로그에 들어간 리서치가 여기 모입니다." en="Research that went into lab logs gathers here." />} />
        </EmptyUnlessHidden>
      )}
    </>
  );

  return (
    <PageContainer>
      <div className="contents lg:grid lg:flex-1 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="contents lg:sticky lg:top-[90px] lg:block">{head}</div>
        <HiddenAwareTabs
          repo={topic.slug}
          on={!hidden}
          label={`${topic.name} 보기`}
          initial={tab}
          paths={hidden ? undefined : tabPaths(`/lab/${topic.slug}`, "logs", labTabs(topic.slug))}
          tabs={[
            { key: "logs", ko: "랩로그", en: "Lab log", count: logs.length, body: timeline, add: "logs" },
            // 메모와 리서치는 탭을 나눈다 — 한 목록에 섞으니 짧은 메모 사이에 긴 리서치가 묻혔다 (12/13)
            { key: "notes", ko: "메모", en: "Notes", count: notes.length, body: notesTab, source: true, add: "labNotes" },
            { key: "research", ko: "리서치", en: "Research", count: research.length, body: researchTab, source: true, add: "labResearch", optional: true },
          ]}
        />
      </div>
    </PageContainer>
  );
}

/** 랩로그가 쓴 소스 수 — 리서치가 없으면 메모만 */
function SourceCount({ notes, research }: { notes: number; research: number }) {
  return research ? <T ko={`메모 ${notes}개 · 리서치 ${research}편`} en={`${notes} notes · ${research} research`} /> : <T ko={`메모 ${notes}개`} en={`${notes} notes`} />;
}
