/**
 * 숨긴 채널의 페이지 — 로그인한 관리자에게만 열린다 (lib/visibility.ts의 isHiddenChannel).
 * 볼 때마다 로그인을 확인하므로 미리 만들어 두지 않는다. 관리자가 아니거나 공개된 채널이면 404.
 * 여기서 "공개하기"를 누를 수 있다 (components/visibility-toggle.tsx).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelView } from "@/components/channel-view";
import { channelSnapshot } from "@/lib/channel-snapshot";
import { getDevlogs } from "@/lib/content";
import { channelOf } from "@/lib/channels";
import { hasDb } from "@/lib/db";
import { isHiddenChannel } from "@/lib/visibility";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "숨긴 채널", robots: { index: false, follow: false } };

export default async function PrivateChannelPage({ params }: { params: Promise<{ slug: string }> }) {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) notFound();
  const { slug } = await params;
  const channel = channelOf(slug);
  if (!channel || !isHiddenChannel(slug)) notFound();
  return <ChannelView channel={channel} snapshot={await channelSnapshot(slug)} logs={getDevlogs(slug, { all: true }).filter((d) => d.channel)} hidden />;
}
