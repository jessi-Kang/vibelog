/**
 * 실험실 주제 페이지 (/lab/<slug>) — 프로젝트·채널 페이지와 같은 틀: 왼쪽에 주제 카드(이름·설명·사실),
 * 오른쪽에 랩로그·메모 탭. 메모 탭은 글이 읽은 메모를 최근 것부터 모은다 (components/lab-notes-grid.tsx).
 */
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card, EmptyState, FactGroups } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { fmtDate } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { LabNotesGrid } from "@/components/lab-notes-grid";
import { labIcon, type LabTopic } from "@/lib/lab";
import type { DevlogEntry, LabNoteRef } from "@/lib/content";

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export function LabView({ topic, logs, hidden = false }: { topic: LabTopic; logs: DevlogEntry[]; hidden?: boolean }) {
  const color = projectColor(topic.slug);
  const notes: (LabNoteRef & { logHref: string })[] = logs
    .flatMap((d) => (d.lab?.notes ?? []).map((n) => ({ ...n, logHref: hidden ? `/private${postPath(d)}` : postPath(d) })))
    .sort((a, b) => b.at.localeCompare(a.at));
  const tools = [...new Set(notes.map((n) => n.tool).filter((t): t is string => Boolean(t)))];
  const first = notes.at(-1)?.at;
  const last = notes[0]?.at;

  const factGroups: [string, React.ReactNode, React.ReactNode][][] = [
    [
      ["n", <T key="k1" ko="메모" en="notes" />, <T key="v1" ko={`${notes.length}개`} en={String(notes.length)} />],
      ["l", <T key="k2" ko="랩로그" en="lab logs" />, <T key="v2" ko={`${logs.length}편`} en={String(logs.length)} />],
    ],
    ...(tools.length ? [[["t", <T key="k3" ko="다룬 도구" en="tools" />, tools.join(" · ")] as [string, React.ReactNode, React.ReactNode]]] : []),
    [
      ["f", <T key="k4" ko="첫 메모" en="first note" />, first ? fmtDate(kstDay(first)) : "—"],
      ["e", <T key="k5" ko="마지막 메모" en="latest note" />, last ? fmtDate(kstDay(last)) : "—"],
    ],
  ];

  const head = (
    <Card className="p-5 lg:p-6">
      <section className="flex flex-col items-start gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-x-10 md:gap-y-4 lg:flex lg:flex-col">
        <div className="flex flex-col gap-3 self-stretch">
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 text-xl font-bold tracking-[-.01em] lg:text-[26px]" style={{ color }}>
              <T ko={topic.name} en={topic.nameEn ?? topic.name} />
            </h1>
            <div className="flex flex-none items-center gap-3">
              <VisibilityToggle kind="lab" id={topic.slug} hidden={hidden} />
              <ProjectIcon icon={labIcon(topic)} style={{ color }} />
            </div>
          </div>
          <span className="-mt-2 font-sans text-xs text-muted">
            <T ko="실험실 주제" en="Lab topic" />
          </span>
          <p className="m-0 text-md leading-[1.6] text-muted">
            {topic.about ? <T ko={topic.about} en={topic.aboutEn ?? topic.about} /> : <T ko="설명이 아직 없습니다." en="No description yet." />}
          </p>
        </div>
        <div className="w-full border-t border-line pt-4 md:border-t-0 md:pt-0 lg:border-t-0 lg:pt-1">
          <FactGroups groups={factGroups} />
        </div>
      </section>
    </Card>
  );

  const timeline = (
    <section className="flex flex-col gap-7 flex-1">
      {logs.length === 0 && (
        <EmptyState
          fill
          title={<T ko="아직 랩로그가 없습니다" en="No lab logs yet" />}
          body={<T ko="메모가 3개 모인 밤에 첫 글이 나옵니다." en="The first log is written on the night three notes have piled up." />}
        />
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
            meta={[{ text: <T ko={`메모 ${d.lab?.notes.length ?? 0}개`} en={`${d.lab?.notes.length ?? 0} notes`} /> }]}
          />
        ))}
      </div>
    </section>
  );

  const grid =
    notes.length > 0 ? (
      <LabNotesGrid topic={topic.slug} notes={notes} />
    ) : (
      <EmptyState
        fill
        title={<T ko="아직 모은 메모가 없습니다" en="No notes gathered yet" />}
        body={<T ko="랩로그에 들어간 메모가 여기 모입니다." en="Notes that went into lab logs gather here." />}
      />
    );

  return (
    <PageContainer>
      <div className="contents lg:grid lg:flex-1 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="contents lg:sticky lg:top-[90px] lg:block">{head}</div>
        <ViewTabs
          label={`${topic.name} 보기`}
          tabs={[
            { key: "logs", ko: "랩로그", en: "Lab log", count: logs.length, body: timeline },
            { key: "notes", ko: "메모", en: "Notes", count: notes.length, body: grid, source: notes.length > 0 },
          ]}
        />
      </div>
    </PageContainer>
  );
}
