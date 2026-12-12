import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelView } from "@/components/channel-view";
import { getDevlogs } from "@/lib/content";
import { allChannels, channelOf } from "@/lib/channels";
import { isHiddenChannel } from "@/lib/visibility";

interface Props {
  params: Promise<{ slug: string }>;
}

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
  return <ChannelView channel={channel} logs={getDevlogs(slug).filter((d) => d.channel)} />;
}
