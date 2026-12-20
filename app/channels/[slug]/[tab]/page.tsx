/**
 * 채널 페이지의 탭 주소 (/channels/<slug>/posts·insights) — 같은 화면을 그 탭이 열린 채로 그린다 (lib/view-tab-routes.ts).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelView } from "@/components/channel-view";
import { getDevlogs } from "@/lib/content";
import { allChannels, channelOf } from "@/lib/channels";
import { isHiddenChannel } from "@/lib/visibility";
import { channelTabs } from "@/lib/view-tab-routes";
import { designCanonical, getDesignDocs } from "@/lib/design-docs";

interface Props {
  params: Promise<{ slug: string; tab: string }>;
}

export const dynamicParams = false;
// 디자인 가이드 탭은 다른 레포의 문서를 읽는다 — 10분마다 새로 그려 그 레포 커밋이 배포 없이 반영된다
export const revalidate = 600;

export function generateStaticParams() {
  return allChannels()
    .filter((c) => !isHiddenChannel(c.slug))
    .flatMap((c) => channelTabs(c.slug).map((t) => ({ slug: c.slug, tab: t.key })));
}

function find(slug: string, tab: string) {
  const c = channelOf(slug);
  if (!c || isHiddenChannel(slug)) return undefined;
  const t = channelTabs(slug).find((x) => x.key === tab);
  return t ? { c, t } : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) return { title: slug };
  const title = `${f.c.name} ${f.t.ko}`;
  const description = f.c.about ? `${f.c.name}의 ${f.t.ko} — ${f.c.about}` : `${f.c.name}의 ${f.t.ko}`;
  const url = `/channels/${slug}/${tab}`;
  return {
    title,
    description,
    // 같은 문서를 여러 채널이 보여 주면 검색에는 한 주소만 알린다
    alternates: { canonical: tab === "design" ? `/channels/${designCanonical(slug)}/design` : url },
    openGraph: { url, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ChannelTabPage({ params }: Props) {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) notFound();
  const designDocs = tab === "design" ? await getDesignDocs(slug) : undefined;
  return <ChannelView channel={f.c} logs={getDevlogs(slug).filter((d) => d.channel)} tab={tab} designDocs={designDocs} />;
}
