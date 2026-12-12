"use client";
/**
 * 홈 "채널" 칸 — GitHub 없이 운영하는 SNS 채널의 채널로그 (시안 B안: 프로젝트 아래 따로 둔 칸).
 * 프로젝트 카드와 섞지 않는 것은 채널에는 커밋·잔디·상태가 없어서다. 누르면 채널 페이지(/channels/<slug>)로 간다.
 * 공개 전 채널(lib/channels.ts PUBLIC_CHANNELS 밖)은 관리자에게만 "숨김" 칩과 함께 끼워 넣는다.
 */
import Link from "next/link";
import type { ChannelCard } from "@/lib/content";
import { CHANNEL_ICONS, PLATFORM_NAME } from "@/lib/channels";
import { humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { Card, EmptyState, SectionHeader } from "./ui";
import { ProjectIcon } from "./project-icon";
import { HiddenChip, usePrivate } from "./private-data";

export function HomeChannels({
  channels: publicChannels,
  emptyState = false,
}: {
  channels: ChannelCard[];
  /** 채널 목록 페이지에서는 비어도 칸을 그린다 — 홈은 칸째 뺀다. 목록 페이지가 머리글·푸터만 남은 빈 화면으로 나갔다 (12/12) */
  emptyState?: boolean;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  // 관리자 칸이 같은 채널의 공개 칸을 대신한다 — 숨긴 글까지 센 수라서. 채널째 숨겼으면 관리자 주소로,
  // 글만 숨긴 공개 채널은 공개 주소로 잇는다. "숨김" 칩은 채널째 숨겼을 때만 — 글만 숨긴 채널에 칩을 달자
  // 채널 페이지의 공개 상태와 어긋나 보였다 (12/12). 숨긴 글 수는 채널로그 수 옆에 따로 적는다
  const privCards = priv?.channels ?? [];
  const bySlug = new Map([...publicChannels, ...privCards].map((c) => [c.slug, c] as const));
  const hiddenChannel = new Set(privCards.filter((c) => c.hiddenChannel).map((c) => c.slug));
  const hiddenLogs = new Map(
    privCards.filter((c) => !c.hiddenChannel && c.visibleLogs != null && c.logs > c.visibleLogs).map((c) => [c.slug, c.logs - (c.visibleLogs ?? 0)] as const),
  );
  const channels = [...bySlug.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  if (channels.length === 0) {
    if (!emptyState) return null;
    return (
      <section className="flex flex-col gap-3.5">
        <SectionHeader title={en ? "Channels" : "채널"} />
        <EmptyState
          title={en ? "No public channel logs yet" : "공개한 채널로그가 아직 없습니다"}
          body={
            en
              ? "Records from channels run without GitHub, like Instagram, gather here. A channel log is written on the night three posts have piled up."
              : "인스타그램처럼 GitHub 없이 운영하는 채널의 기록이 여기 쌓입니다. 게시물이 3개 모인 밤에 채널로그가 나옵니다."
          }
        />
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader title={en ? "Channels" : "채널"} />
      <Card className="p-0">
        {channels.map((c, i) => (
          <Link
            key={c.slug}
            href={hiddenChannel.has(c.slug) ? `/private/channels/${c.slug}` : `/channels/${c.slug}`}
            className={`flex items-center gap-3 px-[18px] py-3 transition-colors duration-150 hover:bg-panel2 ${
              i < channels.length - 1 ? "border-b border-line" : ""
            }`}
          >
            <ProjectIcon
              icon={CHANNEL_ICONS[c.platform]}
              size={18}
              className="flex-none self-center"
              style={{ color: projectColor(c.slug) }}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-sans text-base font-medium text-ink">{en ? (c.nameEn ?? c.name) : c.name}</span>
                {hiddenChannel.has(c.slug) && <HiddenChip by="channel" />}
              </span>
              <span className="font-sans text-xs tabular-nums text-muted">
                {PLATFORM_NAME[c.platform]?.[en ? "en" : "ko"] ?? c.platform}
                {en
                  ? ` · ${c.posts} posts · ${c.logs} channel log${c.logs === 1 ? "" : "s"}`
                  : ` · 게시물 ${c.posts} · 채널로그 ${c.logs}편`}
                {hiddenLogs.has(c.slug) && (en ? ` (${hiddenLogs.get(c.slug)} hidden)` : ` (숨긴 글 ${hiddenLogs.get(c.slug)})`)}
              </span>
            </span>
            <span className="flex-none font-sans text-xs tabular-nums text-muted">
              {humanizeLastActive(c.lastDate, lang)}
            </span>
          </Link>
        ))}
      </Card>
    </section>
  );
}
