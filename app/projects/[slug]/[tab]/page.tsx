/**
 * 프로젝트 페이지의 탭 주소 (/projects/<slug>/shorts) — 같은 화면을 그 탭이 열린 채로 그린다.
 * 탭마다 제목·설명·대표 주소를 따로 두어 검색엔진이 탭 하나를 따로 보여 줄 수 있게 한다 (lib/view-tab-routes.ts).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectView } from "@/components/project-view";
import { getDevlogs, getProject, getProjectShorts, getProjects } from "@/lib/content";
import { projectBlurb } from "@/lib/project-name";
import { projectTabs } from "@/lib/view-tab-routes";

interface Props {
  params: Promise<{ slug: string; tab: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return getProjects().flatMap((p) => projectTabs(p.slug).map((t) => ({ slug: p.slug, tab: t.key })));
}

function find(slug: string, tab: string) {
  const p = getProject(slug);
  const t = p && projectTabs(slug).find((x) => x.key === tab);
  return p && t ? { p, t } : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) return { title: slug };
  const title = `${f.p.name} ${f.t.ko}`;
  const description = `${f.p.name}의 ${f.t.ko} 모음 — ${projectBlurb(f.p)}`;
  const url = `/projects/${slug}/${tab}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { url, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ProjectTabPage({ params }: Props) {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) notFound();
  return <ProjectView project={f.p} logs={getDevlogs(slug)} shorts={getProjectShorts(slug)} tab={tab} />;
}
