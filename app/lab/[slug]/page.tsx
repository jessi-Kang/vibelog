import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabView } from "@/components/lab-view";
import { getDevlogs } from "@/lib/content";
import { allLabTopics, labTopicOf } from "@/lib/lab";
import { publicResearch } from "@/lib/lab-sources";
import { isHiddenLabTopic } from "@/lib/visibility";

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return allLabTopics()
    .filter((t) => !isHiddenLabTopic(t.slug))
    .map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = labTopicOf(slug);
  if (!t || isHiddenLabTopic(slug)) return { title: slug };
  const description = t.about ?? `${t.name} 랩로그`;
  return {
    title: t.name,
    description,
    alternates: { canonical: `/lab/${slug}` },
    openGraph: { url: `/lab/${slug}`, title: t.name, description },
    twitter: { card: "summary_large_image", title: t.name, description },
  };
}

export default async function LabTopicPage({ params }: Props) {
  const { slug } = await params;
  const topic = labTopicOf(slug);
  if (!topic || isHiddenLabTopic(slug)) notFound();
  return <LabView topic={topic} logs={getDevlogs(slug).filter((d) => d.lab)} research={publicResearch(slug)} />;
}
