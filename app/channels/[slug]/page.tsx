import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelView } from "@/components/channel-view";
import { channelSnapshot } from "@/lib/channel-snapshot";
import { getDevlogs } from "@/lib/content";
import { allChannels, channelOf } from "@/lib/channels";
import { isHiddenChannel } from "@/lib/visibility";

interface Props {
  params: Promise<{ slug: string }>;
}

/** 5분마다 새로 그려 새 게시물과 작업 기록 수를 처음부터 맞게 넣는다 (lib/channel-snapshot.ts, 12/31) */
export const revalidate = 300;

export function generateStaticParams() {
  return allChannels()
    .filter((c) => !isHiddenChannel(c.slug))
    .map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = channelOf(slug);
  if (!c || isHiddenChannel(slug)) return { title: slug };
  const description = c.about ?? `${c.name} 채널로그`;
  return {
    title: c.name,
    description,
    alternates: { canonical: `/channels/${slug}` },
    openGraph: { url: `/channels/${slug}`, title: c.name, description },
    twitter: { card: "summary_large_image", title: c.name, description },
  };
}

export default async function ChannelPage({ params }: Props) {
  const { slug } = await params;
  const channel = channelOf(slug);
  if (!channel || isHiddenChannel(slug)) notFound();
  return <ChannelView channel={channel} snapshot={await channelSnapshot(slug)} logs={getDevlogs(slug).filter((d) => d.channel)} />;
}
