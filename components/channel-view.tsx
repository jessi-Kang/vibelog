/**
 * 채널 페이지 본문 (/channels/<slug>) — 프로젝트 페이지와 같은 틀: 왼쪽에 채널 카드(이름·설명·사실),
 * 오른쪽에 채널로그·게시물 탭(프로젝트 페이지의 데브로그·쇼츠 탭과 같은 짜임). 채널에는 커밋·상태·스택이 없어서 사실 목록은
 * 게시물 수와 날짜로 채운다. 성과 값이 쌓인 채널은 세 번째 탭 "성과"가 생긴다 (components/channel-insights.tsx). 게시물을 누르면 그 자리에서 릴스는 재생, 사진은 크게 보기 (components/channel-posts-grid.tsx).
 */
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card, EmptyState, FactGroups, LinkRows } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { fmtDate } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { HiddenChip } from "@/components/private-data";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { PrivateRepoLogs } from "@/components/private-repo-logs";
import { ChannelPostsGrid } from "@/components/channel-posts-grid";
import { ChannelInsights } from "@/components/channel-insights";
import { buildInsightsView } from "@/lib/channel-insights";
import { readChannelInsights } from "@/lib/channel-insights-file";
import { CHANNEL_ICONS, PLATFORM_NAME, platformUrl, type ChannelInfo } from "@/lib/channels";
import type { ChannelPostRef, DevlogEntry } from "@/lib/content";

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export function ChannelView({ channel, logs, hidden = false }: { channel: ChannelInfo; logs: DevlogEntry[]; hidden?: boolean }) {
  // 숨긴 채널은 관리자 전용 주소(/private/channels/<slug>)에서 열리고, 글도 /private/p/…로 간다
  const href = (d: DevlogEntry) => (hidden ? `/private${postPath(d)}` : postPath(d));
  const color = projectColor(channel.slug);
  const posts: (ChannelPostRef & { log: DevlogEntry })[] = logs
    .flatMap((d) => (d.channel?.posts ?? []).map((p) => ({ ...p, log: d })))
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  const reels = posts.filter((p) => p.type === "reel").length;
  const photos = posts.filter((p) => p.type === "post").length;
  const first = posts.at(-1)?.postedAt;
  const last = posts[0]?.postedAt;
  const profile = platformUrl(channel.url);
  const handle = profile?.match(/instagram\.com\/([^/?#]+)/)?.[1];
  // 성과 값이 있는 채널만 "성과" 탭을 둔다 (밤 실행 scripts/channel-insights.ts가 쌓는다)
  const store = readChannelInsights(channel.slug);
  const insights = store ? buildInsightsView(store, posts) : undefined;
  const platform = PLATFORM_NAME[channel.platform] ?? { ko: channel.platform, en: channel.platform };

  // 뜻이 같은 것끼리 묶는다 — 어디서 하나 / 얼마나 쌓였나 / 언제
  const factGroups: [string, React.ReactNode, React.ReactNode][][] = [
    [["p", <T key="k1" ko="플랫폼" en="platform" />, <T key="v1" ko={platform.ko} en={platform.en} />]],
    [
      [
        "n",
        <T key="k2" ko="게시물" en="posts" />,
        <T
          key="v2"
          ko={`${posts.length}개${reels || photos ? ` (릴스 ${reels} · 사진 ${photos})` : ""}`}
          en={`${posts.length}${reels || photos ? ` (${reels} reel${reels === 1 ? "" : "s"} · ${photos} photo post${photos === 1 ? "" : "s"})` : ""}`}
        />,
      ],
      ["l", <T key="k3" ko="채널로그" en="channel logs" />, <T key="v3" ko={`${logs.length}편`} en={String(logs.length)} />],
    ],
    [
      ["f", <T key="k4" ko="첫 게시물" en="first post" />, first ? fmtDate(kstDay(first)) : "—"],
      ["e", <T key="k5" ko="마지막 게시물" en="latest post" />, last ? fmtDate(kstDay(last)) : "—"],
    ],
  ];


  const head = (
    <Card className="p-5 lg:p-6">
      <section className="flex flex-col items-start gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-x-10 md:gap-y-4 lg:flex lg:flex-col">
        <div className="flex flex-col gap-3 self-stretch">
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 text-xl font-bold tracking-[-.01em] lg:text-[26px]" style={{ color }}>
              <T ko={channel.name} en={channel.nameEn ?? channel.name} />
              {hidden && (
                <span className="ml-2 inline-block align-middle">
                  <HiddenChip />
                </span>
              )}
            </h1>
            <div className="flex flex-none items-center gap-3">
              <VisibilityToggle kind="channel" id={channel.slug} hidden={hidden} />
              <ProjectIcon icon={CHANNEL_ICONS[channel.platform]} style={{ color }} />
            </div>
          </div>
          {handle && <span className="-mt-2 font-mono text-xs text-muted">@{handle}</span>}
          <p className="m-0 text-md leading-[1.6] text-muted">
            {channel.about ? (
              <T ko={channel.about} en={channel.aboutEn ?? channel.about} />
            ) : (
              <T ko="설명이 아직 없습니다." en="No description yet." />
            )}
          </p>
          {profile && (
            <LinkRows links={[{ href: profile, label: <T ko={platform.ko} en={platform.en} />, external: true, color }]} />
          )}

        </div>
        <div className="w-full border-t border-line pt-4 md:border-t-0 md:pt-0 lg:border-t-0 lg:pt-1">
          <FactGroups groups={factGroups} />
        </div>
      </section>
    </Card>
  );

  const grid = (
    <section data-grid className="flex flex-col gap-3.5">
      {posts.length > 0 ? (
        <ChannelPostsGrid posts={posts.map(({ log, ...p }) => ({ ...p, logHref: href(log) }))} />
      ) : (
        // 비어 있는 탭에 아무것도 그리지 않던 때는 고장 난 화면처럼 보였다 (12/12)
        <EmptyState
          title={<T ko="아직 모은 게시물이 없습니다" en="No posts gathered yet" />}
          body={<T ko="채널로그가 쓴 게시물이 여기 모입니다." en="Posts used by channel logs gather here." />}
        />
      )}
    </section>
  );

  const timeline = (
    <section className="flex flex-col gap-7">
      {!hidden && <PrivateRepoLogs repo={channel.slug} />}
      {logs.length === 0 && (
        <EmptyState
          title={<T ko="아직 채널로그가 없습니다" en="No channel logs yet" />}
          body={
            <T
              ko="게시물이 3개 모인 밤에 첫 글이 나옵니다."
              en="The first log is written on the night three posts have piled up."
            />
          }
        />
      )}
      <div className="flex flex-col gap-7">
        {logs.map((d, i) => (
          <DevlogTimelineEntry
            key={d.date}
            href={href(d)}
            date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
            title={<T ko={d.title} en={d.titleEn ?? d.title} />}
            summary={d.summary ? <T ko={d.summary} en={d.summaryEn ?? d.summary} /> : undefined}
            last={i === logs.length - 1}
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
      <div className="contents lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="contents lg:sticky lg:top-[90px] lg:block">{head}</div>
        <ViewTabs
          label={`${channel.name} 보기`}
          tabs={[
            { key: "logs", ko: "채널로그", en: "Channel log", count: logs.length, body: timeline },
            { key: "posts", ko: "게시물", en: "Posts", count: posts.length, body: grid },
            ...(insights ? [{ key: "insights", ko: "성과", en: "Insights", body: <ChannelInsights data={insights} /> }] : []),
          ]}
        />
      </div>
    </PageContainer>
  );
}
