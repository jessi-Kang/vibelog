/** 리서치 페이지 — 공개된 랩로그가 쓴 리서치만 미리 만든다. 아직 글이 안 된 리서치는 관리자 주소로만 열린다 (/private/lab/…/r/…) */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabResearchView } from "@/components/lab-research-view";
import { getDevlogs } from "@/lib/content";
import { allLabTopics, labTopicOf } from "@/lib/lab";
import { loadResearch } from "@/lib/lab-research";
import { isPublicResearch } from "@/lib/lab-sources";
import { postPath } from "@/lib/post-id";
import { isHiddenLabTopic } from "@/lib/visibility";
import { ldJson } from "@/lib/ld-json";
import { breadcrumb, PERSON, PERSON_ID, WEBSITE, WEBSITE_ID } from "@/lib/structured-data";
import { SITE_NAME, SITE_URL } from "@/lib/site";

interface Props {
  params: Promise<{ slug: string; id: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return allLabTopics()
    .filter((t) => !isHiddenLabTopic(t.slug))
    .flatMap((t) =>
      loadResearch(t.slug)
        .filter((r) => isPublicResearch(t.slug, r.id))
        .map((r) => ({ slug: t.slug, id: r.id })),
    );
}

function find(slug: string, id: string) {
  const topic = labTopicOf(slug);
  if (!topic || isHiddenLabTopic(slug) || !isPublicResearch(slug, id)) return null;
  const r = loadResearch(slug).find((x) => x.id === id);
  return r ? { topic, r } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const hit = find(slug, id);
  if (!hit) return { title: "리서치" };
  const url = `/lab/${slug}/r/${id}`;
  return {
    title: hit.r.title,
    description: hit.r.summary,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title: hit.r.title,
      description: hit.r.summary,
    },
    twitter: {
      card: "summary_large_image",
      title: hit.r.title,
      description: hit.r.summary,
    },
  };
}

export default async function LabResearchPage({ params }: Props) {
  const { slug, id } = await params;
  const hit = find(slug, id);
  if (!hit) notFound();
  const log = getDevlogs(slug).find((d) => d.lab?.research?.some((x) => x.id === id));
  const url = `${SITE_URL}/lab/${slug}/r/${id}`;
  const topicUrl = `${SITE_URL}/lab/${slug}`;
  return (
    <>
      <script
        type="application/ld+json"
        // 검색엔진·AI 답변 엔진용 리서치 정보 — 출처 링크를 citation으로 (lib/structured-data.ts)
        dangerouslySetInnerHTML={{
          __html: ldJson({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Article",
                "@id": `${url}#article`,
                url,
                mainEntityOfPage: url,
                headline: hit.r.title,
                ...(hit.r.titleEn ? { alternativeHeadline: hit.r.titleEn } : {}),
                description: hit.r.summary,
                datePublished: hit.r.at,
                inLanguage: "ko",
                about: {
                  "@type": "Thing",
                  name: hit.topic.name,
                  url: topicUrl,
                },
                citation: hit.r.sources.map((s) => ({
                  "@type": "CreativeWork",
                  name: s.name,
                  url: s.url,
                })),
                author: { "@id": PERSON_ID },
                publisher: { "@id": PERSON_ID },
                isPartOf: { "@id": WEBSITE_ID },
              },
              breadcrumb([
                { name: SITE_NAME, url: SITE_URL },
                { name: hit.topic.name, url: topicUrl },
                { name: hit.r.title, url },
              ]),
              WEBSITE,
              PERSON,
            ],
          }),
        }}
      />
      <LabResearchView
        topic={hit.topic}
        r={hit.r}
        topicHref={`/lab/${slug}`}
        {...(log
          ? {
              log: {
                href: postPath(log),
                title: log.title,
                ...(log.titleEn ? { titleEn: log.titleEn } : {}),
              },
            }
          : {})}
      />
    </>
  );
}
