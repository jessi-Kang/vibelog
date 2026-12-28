"use client";
/**
 * 홈 "채널" 칸과 채널 목록 페이지 — GitHub 없이 운영하는 SNS 채널 (시안 B안: 프로젝트 아래 따로 둔 칸).
 * 프로젝트 카드와 섞지 않는 것은 채널에는 커밋·잔디·상태가 없어서다. 누르면 채널 페이지(/channels/<slug>)로 간다.
 * 위계는 프로젝트 칸과 같다 (12/12 A안): 마지막 게시물 순으로 세우고, 최근 7일 안에 게시물이
 * 있는 채널은 카드, 나머지는 "쉬는 채널" 목록으로 접는다. 채널 하나뿐일 때
 * 채널로그 수만 적힌 목록 한 줄로 두던 것을, 채널이 늘어도 활발한 채널이 먼저 보이게 미리 바꿨다.
 * 공개 전 채널(lib/channels.ts PUBLIC_CHANNELS 밖)은 관리자에게만 "숨김" 칩과 함께 끼워 넣는다.
 */
import { ev } from "@/lib/track";
import Link from "@/components/intent-link";
import { useEffect, useState } from "react";
import { splitResting, todayKst } from "@/lib/commit-hours";
import { firstSentence } from "@/lib/project-name";
import { AnonCard, CardMeta, LEAD_SPAN, LatestPanel, LOCK, PANEL_GRID, cardPanel } from "./vibelog";
import type { ChannelCard } from "@/lib/content";
import { CHANNEL_ICONS, PLATFORM_NAME } from "@/lib/channels";
import { humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { Card, EmptyState, SectionHeader, recentAside } from "./ui";
import { ProjectIcon } from "./project-icon";
import { HiddenChip, HiddenCount, usePrivate } from "./private-data";

export function HomeChannels({
  channels: publicChannels,
  emptyState = false,
  buildDate,
  wide = false,
  level = 2,
}: {
  /** 목록 페이지(/projects 등)에서는 이 칸 제목이 페이지 제목(h1)이다 */
  level?: 1 | 2;
  /** 빌드한 날(KST) — 첫 화면은 이 날짜로 갈라 서버·브라우저가 같게 그린다 (프로젝트 칸과 같다) */
  buildDate: string;
  /** 채널 목록 페이지 — 카드가 한 줄을 다 쓰므로 오른쪽 칸에 최근 채널로그를 둔다 */
  wide?: boolean;
  channels: ChannelCard[];
  /** 채널 목록 페이지에서는 비어도 칸을 그린다 — 홈은 칸째 뺀다. 목록 페이지가 헤더·푸터만 남은 빈 화면으로 나갔다 (12/12) */
  emptyState?: boolean;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  // 관리자 칸이 같은 채널의 공개 칸을 대신한다 — 숨긴 글까지 센 수라서. 채널째 숨겼으면 관리자 주소로,
  // 글만 숨긴 공개 채널은 공개 주소로 잇는다. "숨김" 칩은 채널째 숨겼을 때만 — 글만 숨긴 채널에 칩을 달자
  // 채널 페이지의 공개 상태와 어긋나 보였다 (12/12). 숨긴 글 수는 채널로그 수 옆에 따로 적는다
  // 숨긴 채널은 방문자 칸에 "미공개 채널 A" 익명 카드로 들어 있다 — 관리자에게는 같은 별칭 글자의 원래 카드로 바꾼다
  // (프로젝트 칸과 같다, 12/12)
  const privCards = priv?.channels ?? [];
  const privAliases = new Set(privCards.map((c) => c.alias).filter(Boolean));
  const base = publicChannels.filter((c) => !(c.anon && c.alias && privAliases.has(c.alias)));
  const bySlug = new Map([...base, ...privCards].map((c) => [c.slug, c] as const));
  const hiddenChannel = new Set(privCards.filter((c) => c.hiddenChannel).map((c) => c.slug));
  const hiddenLogs = new Map(
    privCards.filter((c) => !c.hiddenChannel && c.visibleLogs != null && c.logs > c.visibleLogs).map((c) => [c.slug, c.logs - (c.visibleLogs ?? 0)] as const),
  );
  const channels = [...bySlug.values()].sort((a, b) => b.lastPost.localeCompare(a.lastPost));
  const [today, setToday] = useState(buildDate);
  useEffect(() => setToday(todayKst()), []);
  const header = (
    <SectionHeader level={level}
      title={en ? "Channels" : "채널"}
      aside={recentAside(channels.length, en)}
    />
  );
  if (channels.length === 0) {
    if (!emptyState) return null;
    return (
      <section className="flex flex-col gap-3.5">
        <SectionHeader level={level} title={en ? "Channels" : "채널"} />
        <EmptyState
          title={en ? "No public channel logs yet" : "공개한 채널로그가 아직 없습니다"}
          body={
            en
              ? "The first channel log comes once a few posts tell one story."
              : "게시물이 한 이야기로 묶이면 첫 채널로그가 나옵니다."
          }
        />
      </section>
    );
  }
  const href = (c: ChannelCard) => (hiddenChannel.has(c.slug) ? `/private/channels/${c.slug}` : `/channels/${c.slug}`);
  const name = (c: ChannelCard) => (en ? (c.nameEn ?? c.name) : c.name);
  const platform = (c: ChannelCard) => PLATFORM_NAME[c.platform]?.[en ? "en" : "ko"] ?? c.platform;
  const icon = (c: ChannelCard, size: number) => (
    <ProjectIcon icon={CHANNEL_ICONS[c.platform]} size={size} className="flex-none self-center" style={{ color: projectColor(c.slug) }} />
  );
  const hiddenNote = (c: ChannelCard) => <HiddenCount n={hiddenLogs.get(c.slug) ?? 0} />;
  // 게시물이 하나도 없는 채널은 날짜 대신 "게시물 없음" — 빈 날짜를 날짜 셈에 넣으면 "NaN주 전"이 나온다
  const lastActive = (c: ChannelCard) => (c.lastPost ? humanizeLastActive(c.lastPost, lang) : en ? "no posts yet" : "게시물 없음");
  const weekLine = (c: ChannelCard) =>
    en ? `${c.weekPosts} post${c.weekPosts === 1 ? "" : "s"} this week` : `이번 주 게시물 ${c.weekPosts}`;

  // 프로젝트 칸과 같은 갈래(12/12 A안): 최근 7일 게시물이 있는 채널은 카드, 나머지는 접힌 목록.
  // 접는 기준은 프로젝트·실험실 칸과 같다 (lib/commit-hours.ts splitResting)
  const { shown, rest, collapse } = splitResting(channels, (c) => c.lastPost, today);
  // 홀수면 맨 앞(가장 최근) 카드가 두 열을 다 쓴다 — 프로젝트 칸과 같다. 순서는 이미 최근 것부터다
  const panelOf = (i: number) => cardPanel({ lead: i === 0 && shown.length % 2 === 1, listPage: wide, oneColumn: true });
  return (
    <section className="flex flex-col gap-3.5">
      {header}
      <div className={`grid grid-cols-1 gap-[18px] empty:hidden md:grid-cols-2 lg:grid-cols-1 ${LEAD_SPAN.tablet}`}>
        {shown.map((c, i) => { const panel = panelOf(i); return c.anon ? (
          <AnonCard
            key={c.slug}
            panel={panel}
            name={name(c)}
            meta={<><span className="whitespace-nowrap">{platform(c)}</span><CardMeta lead={c.lastPost ? weekLine(c) : undefined} date={lastActive(c)} /></>}
          />
        ) : (
          <Card
            key={c.slug}
            className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
              panel ? PANEL_GRID[panel] : ""
            }`}
          >
            <div className="flex h-full flex-col gap-2.5">
              <Link href={href(c)} {...ev("channel-card", c.slug)} aria-label={`${name(c)} ${en ? "channel" : "채널 보기"}`} className="absolute inset-0 z-0 rounded-lg" />
              <h3 className="m-0 flex min-w-0 items-start gap-2 text-lg font-semibold text-ink">
                <span className="mt-1 flex-none">{icon(c, 20)}</span>
                <span className="min-w-0 py-0.5 leading-6">{name(c)}</span>
                {hiddenChannel.has(c.slug) && <HiddenChip by="channel" />}
              </h3>
              {(en ? (c.aboutEn ?? c.about) : c.about) && (
                <p className="m-0 text-base leading-[1.55] text-muted">{firstSentence(en ? (c.aboutEn ?? c.about) : c.about)}</p>
              )}
              <div className="mt-auto flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-0.5 font-sans text-xs tabular-nums text-muted">
                <span className="whitespace-nowrap">{platform(c)}</span>
                <span className="whitespace-nowrap">
                  {c.lastPost ? `${weekLine(c)} · ${lastActive(c)}` : lastActive(c)}
                  {hiddenNote(c)}
                </span>
              </div>
            </div>
            {panel && <LatestPanel at={panel} latest={c.latest} label={{ ko: "최근 채널로그", en: "Latest channel log" }} />}
          </Card>
        ); })}
      </div>
      {collapse && (
        <Card className={shown.length > 0 ? "mt-1.5 p-0" : "p-0"}>
          <div className="border-b border-line px-[18px] py-2.5 font-sans text-xs text-muted">
            {en ? "Resting · no posts in 7 days" : "쉬는 채널 · 최근 7일 게시물 없음"}
          </div>
          {rest.map((c, i) => {
            const row = `flex items-center gap-3 px-[18px] py-3 font-sans text-xs tabular-nums text-muted ${i < rest.length - 1 ? "border-b border-line" : ""}`;
            const body = (
              <>
                <span className="flex min-w-0 flex-1 items-center gap-2 font-sans text-base font-medium text-ink-soft">
                  {c.anon ? <ProjectIcon icon={LOCK} size={16} className="flex-none self-center" /> : icon(c, 16)}
                  <span className="truncate">{name(c)}</span>
                  {hiddenChannel.has(c.slug) && <HiddenChip by="channel" />}
                </span>
                <span className="flex-none text-right">{lastActive(c)}</span>
              </>
            );
            // 미공개 채널은 누를 수 없다 — 방문자에게 열리는 채널 페이지가 없다
            return c.anon ? (
              <div key={c.slug} className={row}>
                {body}
              </div>
            ) : (
              <Link key={c.slug} href={href(c)} {...ev("channel-row", c.slug)} className={`${row} transition-colors duration-150 hover:bg-panel2`}>
                {body}
              </Link>
            );
          })}
        </Card>
      )}
    </section>
  );
}
