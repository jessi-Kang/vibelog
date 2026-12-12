import { PageContainer } from "@/components/page-container";
import { HomeStats } from "@/components/home-stats";
import { HomeProjects } from "@/components/home-projects";
import { HomeChannels } from "@/components/home-channels";
import { HomeRecent } from "@/components/home-recent";
import { T } from "@/components/lang";
import { EmptyState, SectionHeader } from "@/components/ui";
import { RunLog } from "@/components/vibelog";
import {
  fmtShort,
  getCommitHours,
  getChannelCards,
  getDevlogs,
  getAllProjects,
  getProjectCards,
  getRunLog,
} from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { projectColor } from "@/lib/project-color";
import { projectName } from "@/lib/project-name";

const RECENT_MAX = 5;

/** 빌드 시점의 오늘(KST) — 잔디의 첫 렌더 기준. 마운트 뒤엔 방문자 시계로 */
function todayKST(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** ISO 시각 → "09.10 02:21" (KST) */
function fmtKstStamp(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export default function Home() {
  // 숨긴 프로젝트는 이름 없는 "미공개 프로젝트 A" 카드로 섞여 나온다 — 무언가 만들고 있다는 건 보이게
  const projects = getProjectCards();
  const devlogs = getDevlogs();
  const run = getRunLog();
  const commitHours = getCommitHours();
  // 채널 게시물 — 잔디에 채널 색 점으로 (공개한 채널만, getDevlogs가 숨긴 채널을 뺀다)
  const channelPosts = devlogs
    .filter((d) => d.channel)
    .flatMap((d) => (d.channel?.posts ?? []).map((p) => ({ at: p.postedAt, color: projectColor(d.repo), name: projectName(d.repo) })));

  // 오늘·이번 주 커밋은 방문자 브라우저가 GitHub API로 실시간으로 센다
  // (HomeStats) — 낮 커밋도 바로 오른다. 실패 시 저장값 폴백.
  // 숨긴 프로젝트의 커밋도 센다 — 잔디·커밋 수는 이름이 나오지 않는다 (lib/hidden-projects.ts)
  // 레포 주소는 넘기지 않는다 — 페이지 데이터에 실려 숨긴 프로젝트 이름이 드러난다
  const factSources = getAllProjects().map((p) => ({
    countsDate: p.countsDate,
    todayCommits: p.todayCommits,
    weekCommits: p.weekCommits,
  }));

  // 데스크톱에서는 오른쪽 열(지난 실행 + 최근 데브로그)의 끝을 왼쪽 프로젝트 열의
  // 끝에 맞춘다. 실행 줄이 많은 밤에 오른쪽만 몇 배로 길어져 화면이 깨져 보였다.
  // 지난 실행 판은 높이 0에서 시작해 남는 높이를 채우고(flex-1), 넘치는 줄은 판 안에서
  // 스크롤한다. 프로젝트 열이 접히고 펼쳐져도 같은 그리드 줄이라 따라 바뀐다.
  // 프로젝트 열이 아주 짧을 때만 판이 최소 높이를 지키고 오른쪽이 조금 길어진다
  const runSection = (
    <section className="flex flex-col gap-3.5 lg:max-h-[var(--run-fit,none)] lg:grow">
      {/* 기록이 있으면 제목 줄을 두지 않는다 — 판 위 탭 줄이 이름(run.log)과 실행 시각을 함께 보여 준다
          (12/11). 제목은 화면 읽기 프로그램을 위해서만 남긴다 */}
      {run ? (
        <h2 className="sr-only">
          <T ko="지난 실행" en="Last run" />
        </h2>
      ) : (
        <SectionHeader title={<T ko="지난 실행" en="Last run" />} />
      )}
      {run ? (
        <RunLog
          lines={run.lines}
          // 날짜·시각을 같은 KST 시계로 — UTC 날짜 + KST 시각이 섞여 하루 어긋나 보였다
          stamp={fmtKstStamp(run.at)}
          className="lg:min-h-[min(11rem,var(--run-fit,11rem))] lg:grow lg:basis-0"
        />
      ) : devlogs.length > 0 ? (
        // 글은 있는데 실행 로그가 없는 과도기 — "기록 없음"이라고 하면 자기모순이 된다
        <EmptyState
          compact
          title={
            <T
              ko="실행 기록은 다음 자동 실행부터 남습니다"
              en="Run logs start with the next automatic run"
            />
          }
          body={
            <T
              ko={`지금 있는 글 ${devlogs.length}편은 파이프라인을 만드는 동안 발행됐습니다. 매일 23:00 KST 실행부터 여기에 기록이 쌓입니다.`}
              en={`The ${devlogs.length} posts here were published while the pipeline was being built. Records accumulate from the nightly 23:00 KST run.`}
            />
          }
        />
      ) : (
        <EmptyState
          compact
          title={<T ko="아직 실행 기록이 없습니다" en="No run records yet" />}
          body={
            <T
              ko="매일 23:00 KST에 자동으로 돌고, 지금 바로 돌릴 수도 있습니다."
              en="Runs automatically at 23:00 KST daily — or trigger one right now."
            />
          }
          hint="gh workflow run devlog.yml"
        />
      )}
    </section>
  );

  const recentSection = (
    <section className="flex flex-col gap-3.5">
      <SectionHeader
        title={<T ko="최근 로그" en="Recent logs" />}
        aside={devlogs.length ? <T ko="전체 →" en="all →" /> : undefined}
        href="/log"
      />
      {devlogs.length === 0 ? (
        <EmptyState
          compact
          title={<T ko="아직 글이 없습니다" en="No posts yet" />}
          body={
            <T
              ko="topic이 달린 레포에 코드가 올라오면 그날 밤 그 프로젝트를 소개하는 첫 글이 올라옵니다. 그다음부터는 본문을 쓴 커밋이 5개 모인 밤마다 글이 올라옵니다."
              en="Once code lands in a repo with the topic, a post introducing that project goes up that night. After that, posts go up on nights that gather 5 commits with a written body."
            />
          }
        />
      ) : (
        <HomeRecent
          max={RECENT_MAX}
          items={devlogs.slice(0, RECENT_MAX).map((d) => ({
            href: postPath(d),
            repo: d.repo,
            date: d.date,
            dateShort: fmtShort(d.date),
            title: d.title,
            ...(d.titleEn ? { titleEn: d.titleEn } : {}),
            ...(d.commits ? { commits: d.commits } : {}),
            ...(d.prs ? { prs: d.prs } : {}),
            ...(d.intro ? { intro: true } : {}),
            ...(d.hasFail ? { hasFail: true } : {}),
          }))}
        />
      )}
    </section>
  );

  return (
    <PageContainer>
      {/* 마스트헤드 */}
      {/* 통계 줄은 전 구간 동일 — 제목 아래 왼쪽 정렬 + 위 구분선 */}
      <section className="grid items-end gap-4 border-b border-dashed border-line pb-6 pt-1 md:gap-5 md:pt-3 lg:pt-5">
        <div className="flex flex-col gap-2 md:gap-3">
          <h1 className="m-0 text-[24px] font-semibold leading-[1.25] tracking-[-.015em] md:text-[28px] lg:text-[34px]">
            <T
              ko={
                <>
                  만들고 있는 것들의 <span className="text-accent">기록</span>
                </>
              }
              en={
                <>
                  {/* 좁은 화면에서 접힐 때 낱말 하나만 다음 줄에 남지 않게 끝 두 낱말을 붙인다 */}
                  A <span className="text-accent">record</span> of things
                  being{"\u00a0"}built
                </>
              }
            />
          </h1>
          <p className="m-0 text-md leading-relaxed text-muted md:whitespace-nowrap md:text-[16px]">
            <T
              ko="바이브 코딩으로 만드는 서비스들의 제작기. 데브로그는 매일 밤 커밋에서 자동으로 만들어집니다."
              en="Build logs of vibe-coded services. Devlogs are generated automatically from commits, every night."
            />
          </p>
        </div>
        {/* 통계 줄 + 잔디는 한 덩어리다 — 둘 다 "커밋이 몇 번"을 말한다.
            좁은 화면에서는 위아래로, md부터는 나란히 둔다. 잔디를 혼자
            아래에 두면 넓은 화면에서 오른쪽이 통째로 비어 화면이 깨져
            보였다 */}
        <HomeStats
          sources={factSources}
          activity={projects.map((p) => p.lastActivity)}
          hours={commitHours}
          buildDate={todayKST()}
          posts={channelPosts}
        />
      </section>

      {/* 모바일 세로 스택 → 태블릿(실행|데브로그 2열) → 데스크톱(프로젝트 ｜ 우측 스택) */}
      {/* 마스트헤드와 본문 사이 점선은 마스트헤드 섹션의 아래 테두리다
          (C안). 아래쪽 div에 border-t로 달면 그 위 간격을
          컨테이너 gap(40px)이 정하므로, 선↔내용 거리가 위(24) / 아래(40)로
          갈려 블록이 위로 치우쳐 보였다. 선을 섹션에 두면
          양쪽 거리를 여기서 같게 줄 수 있다 */}
      <div className="flex flex-col gap-10 lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-10">
        {/* 채널 칸은 프로젝트 바로 아래 — 같은 왼쪽 열 (시안 B안) */}
        <div className="flex flex-col gap-10">
          <HomeProjects projects={projects} buildDate={todayKST()} />
          <HomeChannels channels={getChannelCards()} />
        </div>
        {/* md:items-start는 md 2열 그리드용 — lg 세로 flex에서는 stretch로 되돌려야 카드 폭이 열에 맞는다 */}
        <div className="flex flex-col gap-10 md:grid md:grid-cols-2 md:items-start md:gap-6 lg:flex lg:flex-col lg:items-stretch lg:gap-12">
          {runSection}
          {recentSection}
        </div>
      </div>
    </PageContainer>
  );
}
