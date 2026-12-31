import type { Metadata } from "next";
import { LatestPosts } from "@/components/latest-posts";
import { PageContainer } from "@/components/page-container";
import { HomeProjects } from "@/components/home-projects";
import { getLatestLogs, getProjectCards } from "@/lib/content";
import { latestPosts } from "@/lib/latest-posts";

export const metadata: Metadata = {
  title: "프로젝트",
  description: "바이브 코딩으로 만들고 있는 프로젝트 목록 — 커밋이 모인 날의 다음 새벽에 프로젝트마다 데브로그가, 화면이 바뀐 날에는 쇼츠도 만들어집니다.",
  alternates: { canonical: "/projects" },
};

/** 빌드한 날(KST) — 카드 접기(최근 7일 커밋)의 첫 그림 기준. 홈과 같다 */
function todayKST(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 메뉴 "프로젝트" — 홈의 프로젝트 칸과 같은 카드 목록. 카드를 누르면 프로젝트 페이지(데브로그·쇼츠 탭)로 간다 */
export default function ProjectsPage() {
  const items = getProjectCards();
  return (
    <PageContainer>
      <HomeProjects projects={items} buildDate={todayKST()} latest={getLatestLogs()} />
      <LatestPosts group="project" items={latestPosts("project")} slugs={items.map((x) => x.slug)} />
    </PageContainer>
  );
}
