/**
 * 프로젝트 페이지 본문 — 공개 주소(/projects/<slug>)와 관리자 전용 주소(/private/projects/<slug>)가
 * 같이 쓴다. 숨긴 프로젝트(hidden)는 글 주소가 /private/p/…이고 이름 옆에 "숨김" 칩이 붙는다.
 */
import { projectTabs, tabPaths } from "@/lib/view-tab-routes";
import { NameRow } from "@/components/name-row";
import Link from "@/components/intent-link";
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card, EmptyState, CardFacts, LinkRows, ShortMark, FailMark, StatusBadge } from "@/components/ui";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { LiveLastActive, LiveRepoStat } from "@/components/live-stats";
import { fmtDate, humanizeLastActive } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { publicHomepage } from "@/lib/public-homepage";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { PrivateRepoLogs } from "@/components/private-repo-logs";
import type { DevlogEntry, Project, ShortsMeta } from "@/lib/content";
import { EmptyUnlessHidden, HiddenAwareCount, HiddenAwareDate, HiddenAwareShortsGrid, HiddenAwareTabs } from "@/components/hidden-aware";

export function ProjectView({
  project,
  logs,
  shorts = [],
  hidden = false,
  tab,
}: {
  project: Project;
  logs: DevlogEntry[];
  /** 이 프로젝트의 쇼츠 — 쇼츠 탭 (글 제목을 붙여서 넘긴다) */
  shorts?: ShortsMeta[];
  hidden?: boolean;
  /** 처음 열 탭 — 탭 페이지(/projects/<slug>/shorts)가 넘긴다 */
  tab?: string;
}) {
  const postHref = (d: DevlogEntry) => (hidden ? `/private${postPath(d)}` : postPath(d));
  // 소개 글은 그날 한 일이 아니라 숫자에 넣지 않는다 — 나중에 넣은 소개 글은 날짜도 첫 글 하루 전으로 지어 붙인 것이다
  const dayLogs = logs.filter((d) => !d.intro);
  const intro = logs.find((d) => d.intro);
  const homepage = publicHomepage(project);
  const lastActive = humanizeLastActive(project.lastActivity);
  const lastActiveEn = humanizeLastActive(project.lastActivity, "en");

  // 뜻이 같은 것끼리 묶는다 — 무엇인가 / 얼마나 움직이나 / 얼마나 쌓였나
  const factGroups: [string, React.ReactNode, React.ReactNode][][] = [
    [
      ["s", <T key="k1" ko="상태" en="status" />, <StatusBadge key="s" status={project.status} />],
      ["t", <T key="k2" ko="스택" en="stack" />, project.stack.join(" · ").toLowerCase() || "—"],
    ],
    [
      ["w", <T key="k3" ko="이번 주 커밋" en="this week" />, <LiveRepoStat key="v3" slug={project.slug} kind="week" fallback={project.weekCommits ?? 0} />],
      ["c", <T key="k7" ko="누적 커밋" en="all commits" />, <LiveRepoStat key="v7" slug={project.slug} kind="total" fallback={project.totalCommits} />],
      ["l", <T key="k4" ko="마지막 활동" en="last active" />, <LiveLastActive key="v4" slug={project.slug} iso={project.lastActivity} />],
    ],
    [
      ["d", <T key="k5" ko="데브로그" en="devlogs" />, <HiddenAwareCount key="v5" repo={project.slug} on={!hidden} base={dayLogs.length} add="dayLogs" unit="posts" />],
      ["b", <T key="k6" ko="시작일" en="started" />, <HiddenAwareDate key="v6" repo={project.slug} on={!hidden} dates={dayLogs.map((d) => d.date)} source="dayLogs" pick="first" />],
    ],
  ];


  const head = (
    // 프로젝트 정보 블록은 카드로 — 아래 데브로그 타임라인과 딱 구분되게
    <Card className="p-5 lg:p-6">
      <section className="flex flex-col items-start gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-x-10 md:gap-y-4 lg:flex lg:flex-col">
      {/* 칸 폭을 다 쓴다 — 바깥이 items-start라, 설명이 짧으면 이 칸이 글자만큼 좁아져 아이콘이 오른쪽 끝에 못 갔다 */}
      <div className="flex flex-col gap-3 self-stretch">
        {/* 아이콘은 오른쪽 위, 이름 첫 줄과 높이를 맞춘다 (시안 docs/project-icons.html B안) */}
        <NameRow className="relative flex flex-wrap items-start justify-between gap-x-3 gap-y-2 pr-[35px]">
          <h1 className="relative -top-0.5 max-[359px]:-top-px m-0 min-w-0 flex-[1_1_auto] text-xl font-bold tracking-[-.01em] [overflow-wrap:anywhere]" style={{ color: project.color ?? projectColor(project.slug) }}>
            <T ko={project.name} en={project.nameEn ?? project.name} />
          </h1>
          <div data-name-buttons className="ml-auto flex h-[1lh] flex-none items-center gap-0.5 hit-pair text-xl group-data-[wrapped]:translate-x-[35px]">
            {!hidden && <ShareButton path={`/projects/${project.slug}`} />}
            <VisibilityToggle kind="project" id={project.slug} hidden={hidden} name={{ ko: project.name, en: project.nameEn }} />
          </div>
          <span className="pointer-events-none absolute right-0 top-0 flex h-[1lh] items-center text-xl">
            <ProjectIcon
              icon={project.icon}
              style={{ color: project.color ?? projectColor(project.slug) }}
            />
          </span>
        </NameRow>
        {project.name !== project.slug && (
          <span className="-mt-2 font-mono text-xs text-muted">{project.slug}</span>
        )}
        {/* 소개 글이 코드를 읽고 쓴 설명이 있으면 그것을, 없으면 레포 설명 한 줄 (docs/project-page-intro.html A안) */}
        <p className="m-0 text-md leading-[1.6] text-muted">
          {project.about ? (
            <T ko={project.about} en={project.aboutEn ?? project.about} />
          ) : project.description ? (
            <T
              ko={project.description}
              en={project.descriptionEn ?? project.description}
            />
          ) : (
            <T ko="설명이 아직 없습니다." en="No description yet." />
          )}
        </p>
        <LinkRows
          links={[
            ...(intro ? [{ href: postHref(intro), label: <T ko="소개 글 읽기" en="Read the intro" />, color: project.color ?? projectColor(project.slug) }] : []),
            ...(homepage ? [{ href: homepage, label: homepage.replace(/^https?:\/\//, "").replace(/\/$/, ""), external: true, color: project.color ?? projectColor(project.slug) }] : []),
            // 비공개 레포는 방문자에게 404라 걸지 않는다 — 관리자 화면(hidden)에는 둔다
            ...(project.private === false || hidden ? [{ href: project.repoUrl, label: "GitHub", external: true, tone: "muted" as const }] : []),
          ]}
        />
      </div>
      <CardFacts groups={factGroups} summary={["!s", "d", "l"]} />
      {project.stack.length === 0 && project.status === "idea" && (
        <EmptyState
          compact
          title={<T ko="아직 레포 정보가 비어 있습니다" en="Repo info is still empty" />}
          body={<T ko="description · homepage · language를 채우면 다음 실행에 카드가 채워집니다." en="Fill in description · homepage · language and the card fills in on the next run." />}
        />
      )}
      </section>
    </Card>
  );

  const timeline = (
    <section className="flex flex-col gap-3.5 flex-1">
      {!hidden && <PrivateRepoLogs repo={project.slug} />}
      {logs.length === 0 ? (
        <EmptyUnlessHidden repo={project.slug} on={!hidden} add="logs">
        <EmptyState
          fill
          title={
            project.status === "resting" ? (
              <T
                ko={`${lastActive}부터 조용해서 글이 없습니다`}
                en={`Quiet since ${lastActiveEn} — no posts`}
              />
            ) : (
              <T ko="아직 이 프로젝트의 글이 없습니다" en="No posts for this project yet" />
            )
          }
          // 첫 글은 소개 글이다 (scripts/intro.ts) — "커밋이 생기면 첫 글"이던 안내는 그 전의 규칙이었다
          body={
            <T
              ko="레포에 기획서나 코드가 올라온 다음 새벽 4시에 소개 글이 올라옵니다."
              en="The intro post goes up at 4am after a plan or code lands in the repo."
            />
          }
        />
        </EmptyUnlessHidden>
      ) : (
        <div className="flex flex-col gap-7">
          {logs.map((d, i) => (
            <DevlogTimelineEntry
              key={d.date}
              href={postHref(d)}
              date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
              title={<T ko={d.title} en={d.titleEn ?? d.title} />}
              summary={
                d.summary ? (
                  <T ko={d.summary} en={d.summaryEn ?? d.summary} />
                ) : undefined
              }
              last={i === logs.length - 1}
              hollow={d.intro}
              meta={[
                ...(d.intro ? [{ text: <T ko="프로젝트 소개" en="project intro" />, tone: "soft" as const }] : []),
                ...(d.commits
                  ? [
                      {
                        text: (
                          <T
                            ko={`커밋 ${d.commits}`}
                            en={`${d.commits} commit${d.commits === 1 ? "" : "s"}`}
                          />
                        ),
                      },
                    ]
                  : []),
                ...(d.short
                  ? [{ text: <T ko={<ShortMark label="쇼츠 있음" inRow />} en={<ShortMark label="has short" inRow />} /> }]
                  : []),
                ...(d.hasFail
                  ? [{ text: <T ko={<FailMark label="삽질" inRow />} en={<FailMark label="rabbit hole" inRow />} /> }]
                  : []),
              ]}
            />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <PageContainer>
      <div className="contents lg:grid lg:flex-1 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="contents lg:sticky lg:top-[90px] lg:block">{head}</div>
        {/* 데브로그·쇼츠 탭 — 채널 페이지(채널로그·게시물)와 같은 짜임 (components/view-tabs.tsx) */}
        <HiddenAwareTabs
          repo={project.slug}
          on={!hidden}
          label={`${project.name} 보기`}
          initial={tab}
          paths={hidden ? undefined : tabPaths(`/projects/${project.slug}`, "devlog", projectTabs(project.slug))}
          tabs={[
            { key: "devlog", ko: "데브로그", en: "Devlog", count: dayLogs.length, add: "dayLogs", body: timeline },
            {
              key: "shorts",
              ko: "쇼츠",
              en: "Shorts",
              count: shorts.length,
              add: "shorts",
              optional: true,
              source: shorts.length > 0,
              body: (
                <HiddenAwareShortsGrid
                  repo={project.slug}
                  on={!hidden}
                  shorts={shorts}
                  empty={
                  <EmptyState
                    fill
                    title={<T ko="아직 이 프로젝트의 쇼츠가 없습니다" en="No shorts for this project yet" />}
                    body={
                      <T
                        ko="쇼츠는 화면에서 달라진 것이 있는 날에만 만듭니다."
                        en="A short is made only on days when something visible changed."
                      />
                    }
                  />
                  }
                />
              ),
            },
          ]}
        />
      </div>
    </PageContainer>
  );
}
