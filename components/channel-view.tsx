/**
 * 채널 페이지 본문 (/channels/<slug>) — 프로젝트 페이지와 같은 틀: 왼쪽에 채널 카드(이름·설명·사실),
 * 오른쪽에 채널로그·게시물 탭(프로젝트 페이지의 데브로그·쇼츠 탭과 같은 짜임). 채널에는 커밋·상태·스택이 없어서 사실 목록은
 * 게시물 수와 날짜로 채운다. 게시물을 누르면 그 게시물을 다룬 채널로그로 간다.
 */
import Image from "next/image";
import Link from "next/link";
import { projectColor } from "@/lib/project-color";
import { ProjectIcon } from "@/components/project-icon";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Card } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { DevlogTimelineEntry } from "@/components/vibelog";
import { fmtDate } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { HiddenChip } from "@/components/private-data";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { CHANNEL_ICONS, PLATFORM_NAME, platformUrl, type ChannelInfo } from "@/lib/channels";
import type { ChannelPostRef, DevlogEntry } from "@/lib/content";

function PlayMark() {
  return (
    <svg width={12} height={12} viewBox="0 0 24 24" aria-hidden="true" className="block">
      <path d="M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z" fill="currentColor" />
    </svg>
  );
}

/** 여러 장 표시 — Tabler stack (선) */
function StackMark() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" aria-hidden="true" className="block" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4l-8 4l8 4l8 -4l-8 -4" />
      <path d="M4 12l8 4l8 -4" />
      <path d="M4 16l8 4l8 -4" />
    </svg>
  );
}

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
  const platform = PLATFORM_NAME[channel.platform] ?? { ko: channel.platform, en: channel.platform };

  const facts: [string, React.ReactNode, React.ReactNode][] = [
    ["p", <T key="k1" ko="플랫폼" en="platform" />, <T key="v1" ko={platform.ko} en={platform.en} />],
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
    ["f", <T key="k4" ko="첫 게시물" en="first post" />, first ? kstDay(first) : "—"],
    ["e", <T key="k5" ko="마지막 게시물" en="latest post" />, last ? kstDay(last) : "—"],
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
            <ProjectIcon icon={CHANNEL_ICONS[channel.platform]} className="mt-0.5 lg:mt-1" style={{ color }} />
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
            <a
              href={profile}
              target="_blank"
              rel="noopener noreferrer"
              className="hit self-start font-mono text-sm transition-opacity duration-150 hover:opacity-85"
              style={{ color }}
            >
              <T ko={`${platform.ko} ↗`} en={`${platform.en} ↗`} />
            </a>
          )}
        </div>
        <dl className="m-0 grid w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 border-t border-line pt-4 font-mono text-xs md:border-t-0 md:pt-0 lg:border-t lg:pt-4">
          {facts.map(([key, k, v]) => (
            <div key={key} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="m-0 text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <VisibilityToggle kind="channel" id={channel.slug} hidden={hidden} className="mt-4" />
    </Card>
  );

  const grid = (
    <section data-grid className="flex flex-col gap-3.5">
      <ul className="m-0 grid list-none grid-cols-3 gap-1.5 p-0 sm:gap-2">
        {posts.map((p) => {
          const label = p.caption;
          return (
            <li key={`${p.postedAt}-${p.permalink ?? ""}`}>
              <Link
                href={href(p.log)}
                aria-label={label}
                className="group relative block aspect-[3/4] overflow-hidden rounded-sm bg-panel2"
              >
                {p.image && <Image src={p.image} alt="" fill sizes="(min-width: 1024px) 220px, 33vw" className="object-cover transition-opacity duration-150 group-hover:opacity-85" />}
                {(p.type === "reel" || (p.count ?? 0) > 1) && (
                  <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
                    {p.type === "reel" ? <PlayMark /> : <StackMark />}
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 font-mono text-2xs text-white">
                  {kstDay(p.postedAt).slice(5).replace("-", ".")}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const timeline = (
    <section className="flex flex-col gap-3.5">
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
          ]}
        />
      </div>
    </PageContainer>
  );
}
