/**
 * 채널 페이지 본문 (/channels/<slug>) — 프로젝트 페이지와 같은 틀: 왼쪽에 채널 카드(이름·설명·사실),
 * 오른쪽에 채널로그·게시물 탭(프로젝트 페이지의 데브로그·쇼츠 탭과 같은 짜임). 채널에는 커밋·상태·스택이 없어서 사실 목록은
 * 게시물 수와 날짜로 채운다. 성과 값이 쌓인 채널은 세 번째 탭 "성과"가 생긴다 (components/channel-insights.tsx). 게시물을 누르면 그 자리에서 릴스는 재생, 사진은 크게 보기 (components/channel-posts-grid.tsx).
 */
import { channelTabs, tabPaths } from "@/lib/view-tab-routes";
import { NameRow } from "@/components/name-row";
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card, EmptyState, CardFacts, LinkRows } from "@/components/ui";
import { ChannelPostsFact, EmptyUnlessHidden, HiddenAwareChannelGrid, HiddenAwareCount, HiddenAwareDate, HiddenAwareTabs } from "@/components/hidden-aware";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { isWidePost } from "@/lib/channel-post-kind";
import { fmtDate } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { PrivateRepoLogs } from "@/components/private-repo-logs";
import { ChannelInsights, InsightsAsOf } from "@/components/channel-insights";
import { LiveNow } from "@/components/channel-live-now";
import { buildInsightsView, insightsPending } from "@/lib/channel-insights";
import { readChannelInsights, readChannelPlan, readChannelSearch } from "@/lib/channel-insights-file";
import { CHANNEL_ICONS, PLATFORM_NAME, allChannels, channelOf, platformUrl, type ChannelInfo } from "@/lib/channels";
import { isHiddenChannel, isHiddenChannelPost, isHiddenDesign } from "@/lib/visibility";
import { isRemovedCode } from "@/lib/channel-removed";
import { WorklogList } from "@/components/worklog-list";
import { worklogSlug, type WorklogItem } from "@/lib/worklog";
import type { ChannelPostRef, DevlogEntry } from "@/lib/content";
import { DesignGuide } from "@/components/design-guide";
import { hasDesignDocs, type DesignDoc } from "@/lib/design-docs";


export function ChannelView({
  channel,
  logs,
  hidden = false,
  tab,
  designDocs,
}: {
  channel: ChannelInfo;
  logs: DevlogEntry[];
  hidden?: boolean;
  tab?: string;
  /** 디자인 가이드 탭 주소에서만 서버가 미리 읽어 넣는다 — 다른 탭에서는 탭을 열 때 받는다 */
  designDocs?: DesignDoc[];
}) {
  // 숨긴 채널은 관리자 전용 주소(/private/channels/<slug>)에서 열리고, 글도 /private/p/…로 간다
  const href = (d: DevlogEntry) => (hidden ? `/private${postPath(d)}` : postPath(d));
  const color = projectColor(channel.slug);
  const posts: (ChannelPostRef & { log: DevlogEntry })[] = logs
    .flatMap((d) => (d.channel?.posts ?? []).map((p) => ({ ...p, log: d })))
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  // 작업 기록 — 이 채널의 콘텐츠를 만들며 한 일. 작업 기록 채널(<slug>-worklog)로 기록을 받은 채널만 탭을 둔다 (lib/worklog.ts)
  const hasWorklog = Boolean(channelOf(worklogSlug(channel.slug)));
  const worklog: WorklogItem[] = logs
    .flatMap((d) => (d.channel?.worklog ?? []).map((w) => ({ ...w, logDate: d.date })))
    .sort((a, b) => b.at.localeCompare(a.at));
  const profile = platformUrl(channel.url);
  const handle = profile?.match(/instagram\.com\/([^/?#]+)/)?.[1] ?? profile?.match(/youtube\.com\/@([^/?#]+)/)?.[1];
  // 같은 이름으로 운영하는 다른 플랫폼의 채널 — 인스타와 유튜브를 따로 두고 소개 카드에서 서로 잇는다.
  // 채널마다 짝을 적어 두지 않고 이름이 같은지로 찾는다. 숨긴 채널은 잇지 않는다
  const siblings = allChannels().filter((c) => c.slug !== channel.slug && c.name === channel.name && !c.slug.startsWith("test-") && !isHiddenChannel(c.slug));
  // 성과 값이 있는 채널만 "성과" 탭을 둔다 (밤 실행 scripts/channel-insights.ts가 쌓는다)
  const store = readChannelInsights(channel.slug);
  const known = posts.map((p) => ({ postedAt: p.postedAt, ...(p.permalink ? { permalink: p.permalink } : {}), ...(p.n ? { n: p.n } : {}) }));
  const view = store ? buildInsightsView(store, posts, (code) => isHiddenChannelPost(channel.slug, code) || isRemovedCode(channel.slug, code)) : undefined;
  const plan = readChannelPlan(channel.slug);
  const search = readChannelSearch(channel.slug);
  const insights = view && (plan || search) ? { ...view, ...(plan ? { plan } : {}), ...(search ? { search } : {}) } : view;
  const platform = PLATFORM_NAME[channel.platform] ?? { ko: channel.platform, en: channel.platform };

  // 뜻이 같은 것끼리 묶는다 — 어디서 하나 / 얼마나 쌓였나 / 언제
  const firstPostAt = posts.map((p) => p.postedAt).sort()[0];
  const factGroups: [string, React.ReactNode, React.ReactNode][][] = [
    [["p", <T key="k1" ko="플랫폼" en="platform" />, <T key="v1" ko={platform.ko} en={platform.en} />]],
    [
      [
        "n",
        <T key="k2" ko="게시물" en="posts" />,
        <ChannelPostsFact key="v2" repo={channel.slug} on={!hidden} posts={posts.map((p) => ({ type: p.type, permalink: p.permalink }))} />,
      ],
      ["l", <T key="k3" ko="채널로그" en="channel logs" />, <HiddenAwareCount key="v3" repo={channel.slug} on={!hidden} base={logs.length} add="logs" unit="posts" />],
    ],
    [
      ["f", <T key="k4" ko="첫 게시물" en="first post" />, <HiddenAwareDate key="v4" repo={channel.slug} on={!hidden} dates={posts.map((p) => p.postedAt)} source="channelPosts" pick="first" />],
      ["e", <T key="k5" ko="마지막 게시물" en="latest post" />, <HiddenAwareDate key="v5" repo={channel.slug} on={!hidden} dates={posts.map((p) => p.postedAt)} source="channelPosts" pick="last" />],
    ],
  ];


  const head = (
    <Card className="p-5 lg:p-6">
      <section className="flex flex-col items-start gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-x-10 md:gap-y-4 lg:flex lg:flex-col">
        <div className="flex flex-col gap-3 self-stretch">
          <NameRow className="relative flex flex-wrap items-start justify-between gap-x-3 gap-y-2 pr-[35px]">
            <h1 className="relative -top-0.5 max-[359px]:-top-px m-0 min-w-0 flex-[1_1_auto] text-xl font-bold tracking-[-.01em] [overflow-wrap:anywhere] lg:-top-px lg:text-[26px]" style={{ color }}>
              <T ko={channel.name} en={channel.nameEn ?? channel.name} />
            </h1>
            <div data-name-buttons className="ml-auto flex h-[1lh] flex-none items-center gap-0.5 hit-pair text-xl group-data-[wrapped]:translate-x-[35px] lg:text-[26px]">
              {!hidden && <ShareButton path={`/channels/${channel.slug}`} />}
              <VisibilityToggle kind="channel" id={channel.slug} hidden={hidden} name={{ ko: channel.name, en: channel.nameEn }} />
            </div>
            <span className="pointer-events-none absolute right-0 top-0 flex h-[1lh] items-center text-xl lg:text-[26px]">
              <ProjectIcon icon={CHANNEL_ICONS[channel.platform]} style={{ color }} />
            </span>
          </NameRow>
          {handle && <span className="-mt-2 font-mono text-xs text-muted">@{handle}</span>}
          <p className="m-0 text-md leading-[1.6] text-muted">
            {channel.about ? (
              <T ko={channel.about} en={channel.aboutEn ?? channel.about} />
            ) : (
              <T ko="설명이 아직 없습니다." en="No description yet." />
            )}
          </p>
          {(profile || siblings.length > 0) && (
            <LinkRows
              links={[
                ...(profile ? [{ href: profile, label: <T ko={platform.ko} en={platform.en} />, external: true, color }] : []),
                ...siblings.map((c) => {
                  const p = PLATFORM_NAME[c.platform] ?? { ko: c.platform, en: c.platform };
                  return { href: `/channels/${c.slug}`, label: <T ko={`${p.ko} 채널로그`} en={`${p.en} channel log`} />, color };
                }),
              ]}
            />
          )}

        </div>
        <CardFacts groups={factGroups} summary={["l", "e"]} />
      </section>
    </Card>
  );

  const grid = (
    <section data-grid className="flex flex-col gap-3.5 flex-1">
      <HiddenAwareChannelGrid
        repo={channel.slug}
        on={!hidden}
        posts={posts.map(({ log, ...p }) => ({ ...p, logHref: href(log) }))}
        empty={
          // 비어 있는 탭에 아무것도 그리지 않던 때는 고장 난 화면처럼 보였다 (12/12)
          <EmptyState
            fill
            title={<T ko="아직 올린 게시물이 없습니다" en="No posts yet" />}
          />
        }
      />
    </section>
  );

  const timeline = (
    <section className="flex flex-col gap-7 flex-1">
      {!hidden && <PrivateRepoLogs repo={channel.slug} />}
      {logs.length === 0 && (
        <EmptyUnlessHidden repo={channel.slug} on={!hidden} add="logs">
          <EmptyState
            fill
            title={<T ko="아직 채널로그가 없습니다" en="No channel logs yet" />}
            body={
              <T
                ko="게시물이 한 이야기로 묶이면 첫 글이 나옵니다."
                en="The first log comes once a few posts tell one story."
              />
            }
          />
        </EmptyUnlessHidden>
      )}
      <div className="flex flex-col gap-7 empty:hidden">
        {logs.map((d, i) => (
          <DevlogTimelineEntry
            key={d.date}
            href={href(d)}
            date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
            title={<T ko={d.title} en={d.titleEn ?? d.title} />}
            summary={d.summary ? <T ko={d.summary} en={d.summaryEn ?? d.summary} /> : undefined}
            last={i === logs.length - 1}
            thumbs={(d.channel?.posts ?? [])
              .filter((p) => p.image)
              .sort((a, b) => a.postedAt.localeCompare(b.postedAt))
              .map((p) => ({ src: p.image!, shape: isWidePost(p) ? ("wide" as const) : ("cover" as const) }))}
            meta={[
              {
                text: (
                  <T
                    ko={`게시물 ${d.channel?.posts.length ?? 0}개`}
                    en={`${d.channel?.posts.length ?? 0} posts`}
                  />
                ),
              },
            ]}
          />
        ))}
      </div>
    </section>
  );

  return (
    <PageContainer>
      <div className="contents lg:grid lg:flex-1 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="contents lg:sticky lg:top-[90px] lg:flex lg:flex-col lg:gap-4">
          {head}
          {/* 성과 탭이 넓은 화면에서 #번호별 게시물 목록을 여기에 띄운다 (components/channel-insights.tsx `PostKey`) */}
          <div id="channel-aside" className="hidden lg:block" />
        </div>
        <HiddenAwareTabs
          repo={channel.slug}
          on={!hidden}
          label={`${channel.name} 보기`}
          live
          initial={tab}
          paths={hidden ? undefined : tabPaths(`/channels/${channel.slug}`, "logs", channelTabs(channel.slug))}
          tabs={[
            { key: "logs", ko: "채널로그", en: "Channel log", count: logs.length, add: "logs", body: timeline },
            ...(hasWorklog
              ? [{ key: "worklog", ko: "작업 기록", en: "Work log", count: worklog.length, add: "worklog" as const, source: true, body: <WorklogList slug={channel.slug} items={worklog} privateView={hidden} /> }]
              : []),
            { key: "posts", ko: "게시물", en: "Posts", count: posts.length, add: "channelPosts", body: grid, source: true },
            ...(insights
              ? [
                  insightsPending(insights, firstPostAt) && !insights.search
                    ? // 집계된 값이 없을 때 0 칸과 눈금만 있는 그래프를 그리면 성과가 0인 채널처럼 보였다 (12/17)
                      {
                        key: "insights",
                        ko: "성과",
                        en: "Insights",
                        // 유튜브는 굳은 값이 없어도 지금 조회·좋아요·댓글이 있으면 그것을 그린다 (components/channel-live-now.tsx)
                        body:
                          insights.platform === "youtube" ? (
                            <LiveNow channel={channel.slug} known={known} fallback={<EmptyState fill title={<T ko="집계 중" en="Counting" />} />} />
                          ) : (
                            <EmptyState fill title={<T ko="집계 중" en="Counting" />} />
                          ),
                      }
                    : { key: "insights", ko: "성과", en: "Insights", body: <ChannelInsights channel={channel.slug} data={insights} known={known} />, aside: <InsightsAsOf updatedAt={insights.updatedAt} platform={insights.platform} /> },
                ]
              : []),
            ...(hasDesignDocs(channel.slug) && !hidden
              ? [
                  {
                    key: "design",
                    ko: "디자인 가이드",
                    en: "Design guide",
                    adminOnly: isHiddenDesign(channel.slug),
                    body: (
                      <DesignGuide
                        channel={channel.slug}
                        initial={designDocs}
                        actions={
                          <span className="-mr-[7px] flex items-center gap-0.5 hit-pair">
                            {!isHiddenDesign(channel.slug) && <ShareButton path={`/channels/${channel.slug}/design`} />}
                            <VisibilityToggle kind="design" id={channel.slug} hidden={isHiddenDesign(channel.slug)} name={{ ko: "디자인 가이드", en: "Design guide" }} />
                          </span>
                        }
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </div>
    </PageContainer>
  );
}
