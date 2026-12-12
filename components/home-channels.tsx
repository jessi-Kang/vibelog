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
import { Card, SectionHeader } from "./ui";
import { ProjectIcon } from "./project-icon";
import { HiddenChip, usePrivate } from "./private-data";

export function HomeChannels({ channels: publicChannels }: { channels: ChannelCard[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  const hidden = new Set((priv?.channels ?? []).map((c) => c.slug));
  const channels = [...publicChannels, ...(priv?.channels ?? [])].sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  if (channels.length === 0) return null;
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader title={en ? "Channels" : "채널"} />
      <Card className="p-0">
        {channels.map((c, i) => (
          <Link
            key={c.slug}
            href={hidden.has(c.slug) ? `/private/channels/${c.slug}` : `/channels/${c.slug}`}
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
                {hidden.has(c.slug) && <HiddenChip />}
              </span>
              <span className="font-sans text-xs tabular-nums text-muted">
                {PLATFORM_NAME[c.platform]?.[en ? "en" : "ko"] ?? c.platform}
                {en
                  ? ` · ${c.posts} posts · ${c.logs} channel log${c.logs === 1 ? "" : "s"}`
                  : ` · 게시물 ${c.posts} · 채널로그 ${c.logs}편`}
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
