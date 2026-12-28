"use client";
/**
 * 채널 목록 페이지 — GitHub 없이 운영하는 SNS 채널. 누르면 채널 페이지(/channels/<slug>)로 간다.
 * 카드(ChannelCardView), 관리자 카드 끼우기(useChannelCards), 쉬는 줄(channelRest)은 홈(components/home-mixed.tsx)이 같이 쓴다.
 * 위계는 프로젝트 목록과 같다 (12/12 A안): 마지막 게시물 순으로 두고, 최근 7일 안에 게시물이
 * 있는 채널은 카드, 나머지는 "쉬는 채널" 목록으로 접는다.
 * 공개 전 채널(lib/channels.ts PUBLIC_CHANNELS 밖)은 관리자에게만 숨김 표시와 함께 끼워 넣는다.
 */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import { useEffect, useState } from "react";
import { splitResting, todayKst } from "@/lib/commit-hours";
import { firstSentence } from "@/lib/project-name";
import { AnonCard, CardFoot, CardMeta, CardTitle, LEAD_SPAN, LatestPanel, PANEL_GRID, RestList, cardPanel, type CardPanel, type RestItem } from "./vibelog";
import type { ChannelCard } from "@/lib/content";
import { CHANNEL_ICONS, PLATFORM_NAME } from "@/lib/channels";
import { humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { Card, EmptyState, SectionHeader, recentAside } from "./ui";
import { HiddenChip, HiddenCount, usePrivate } from "./private-data";

type Channel = ChannelCard & { hiddenChannel?: boolean; visibleLogs?: number };

/**
 * 관리자 칸이 같은 채널의 공개 칸을 대신한다 — 숨긴 글까지 센 수라서. 채널째 숨겼으면 관리자 주소로,
 * 글만 숨긴 공개 채널은 공개 주소로 잇는다. 숨김 표시는 채널째 숨겼을 때만 — 글만 숨긴 채널에 달자
 * 채널 페이지의 공개 상태와 어긋나 보였다 (12/12). 숨긴 글 수는 맨 아래 줄에 따로 적는다.
 * 숨긴 채널은 방문자 칸에 "미공개 채널 A" 익명 카드로 들어 있다 — 관리자에게는 같은 별칭 글자의 원래 카드로 바꾼다
 */
export function useChannelCards(publicChannels: ChannelCard[]): Channel[] {
  const cards = usePrivate()?.channels ?? [];
  const aliases = new Set(cards.map((c) => c.alias).filter(Boolean));
  const base: Channel[] = publicChannels.filter((c) => !(c.anon && c.alias && aliases.has(c.alias)));
  const bySlug = new Map([...base, ...cards].map((c) => [c.slug, c] as const));
  return [...bySlug.values()].sort((a, b) => b.lastPost.localeCompare(a.lastPost));
}

const nameOf = (c: Channel, en: boolean) => (en ? (c.nameEn ?? c.name) : c.name);
const hrefOf = (c: Channel) => (c.hiddenChannel ? `/private/channels/${c.slug}` : `/channels/${c.slug}`);
// 게시물이 하나도 없는 채널은 날짜 대신 "게시물 없음" — 빈 날짜를 날짜 셈에 넣으면 "NaN주 전"이 나온다
const whenOf = (c: Channel, lang: "ko" | "en") => (c.lastPost ? humanizeLastActive(c.lastPost, lang) : lang === "en" ? "no posts yet" : "게시물 없음");

/** 쉬는 채널 한 줄. 미공개 채널은 방문자에게 열리는 채널 페이지가 없어 주소를 비운다 */
export function channelRest(c: Channel, lang: "ko" | "en"): RestItem {
  return {
    key: `channel-${c.slug}`,
    icon: CHANNEL_ICONS[c.platform],
    color: projectColor(c.slug),
    name: nameOf(c, lang === "en"),
    chip: c.hiddenChannel && <HiddenChip by="channel" />,
    when: whenOf(c, lang),
    href: c.anon ? undefined : hrefOf(c),
    track: ["channel-row", c.slug],
  };
}

const LATEST = { ko: "최근 채널로그", en: "Latest channel log" };

export function ChannelCardView({ channel: c, panel, kind }: { channel: Channel; panel?: CardPanel; kind?: string }) {
  const { lang } = useLang();
  const en = lang === "en";
  const name = nameOf(c, en);
  const about = en ? (c.aboutEn ?? c.about) : c.about;
  const hiddenLogs = !c.hiddenChannel && c.visibleLogs != null ? c.logs - c.visibleLogs : 0;
  const meta = (
    <>
      <span className="whitespace-nowrap">{PLATFORM_NAME[c.platform]?.[en ? "en" : "ko"] ?? c.platform}</span>
      <CardMeta
        lead={c.lastPost ? (en ? `${c.weekPosts} post${c.weekPosts === 1 ? "" : "s"} this week` : `이번 주 게시물 ${c.weekPosts}`) : undefined}
        date={whenOf(c, lang)}
      />
      {hiddenLogs > 0 && <HiddenCount n={hiddenLogs} />}
    </>
  );
  if (c.anon) return <AnonCard panel={panel} name={name} kind={kind} meta={meta} label={LATEST} />;
  return (
    <Card
      className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
        panel ? PANEL_GRID[panel] : ""
      }`}
    >
      <div className="flex h-full flex-col gap-2.5">
        <Link href={hrefOf(c)} {...ev("channel-card", c.slug)} aria-label={`${name} ${en ? "channel" : "채널 보기"}`} className="absolute inset-0 z-0 rounded-lg" />
        <CardTitle icon={CHANNEL_ICONS[c.platform]} color={projectColor(c.slug)} name={name} chip={c.hiddenChannel && <HiddenChip by="channel" />} kind={kind} />
        {about && <p className="m-0 text-base leading-[1.55] text-muted">{firstSentence(about)}</p>}
        <CardFoot>{meta}</CardFoot>
      </div>
      {panel && <LatestPanel at={panel} latest={c.latest} label={LATEST} />}
    </Card>
  );
}

export function HomeChannels({
  channels: publicChannels,
  buildDate,
}: {
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 (프로젝트 목록과 같다) */
  buildDate: string;
  channels: ChannelCard[];
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const channels = useChannelCards(publicChannels);
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);
  // 접는 기준은 프로젝트·실험실 목록과 같다 (lib/commit-hours.ts splitResting)
  const { shown, rest, collapse } = splitResting(channels, (c) => c.lastPost, today);
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader level={1} title={en ? "Channels" : "채널"} aside={recentAside(channels.length, en)} />
      {channels.length === 0 && (
        <EmptyState
          title={en ? "No public channel logs yet" : "공개한 채널로그가 아직 없습니다"}
          body={
            en
              ? "The first channel log comes once a few posts tell one story."
              : "게시물이 한 이야기로 묶이면 첫 채널로그가 나옵니다."
          }
        />
      )}
      <div className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 lg:grid-cols-1 ${LEAD_SPAN.tablet}`}>
        {/* 홀수면 맨 앞(가장 최근) 카드가 두 열을 다 쓴다. 순서는 이미 최근 것부터다 */}
        {shown.map((c, i) => (
          <ChannelCardView key={c.slug} channel={c} panel={cardPanel({ lead: i === 0 && shown.length % 2 === 1, oneColumn: true })} />
        ))}
      </div>
      {collapse && (
        <RestList
          below={shown.length > 0}
          title={en ? "Resting · no posts in 7 days" : "쉬는 채널 · 최근 7일 게시물 없음"}
          items={rest.map((c) => channelRest(c, lang))}
        />
      )}
    </section>
  );
}
