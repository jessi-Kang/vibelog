import type { Metadata } from "next";
import { PageContainer } from "@/components/page-container";
import { HomeProjects } from "@/components/home-projects";
import { fmtDate, getDevlogs, getProjectCards } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import type { ProjectLatest } from "@/components/vibelog";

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
  // 프로젝트마다 가장 최근 글 하나 (소개 글은 그날 한 일이 아니라 뺀다). 목록은 최신순이라 처음 만난 것이 최근이다
  const latest: Record<string, ProjectLatest> = {};
  for (const d of getDevlogs()) {
    if (d.intro || d.channel || latest[d.repo]) continue;
    latest[d.repo] = { href: postPath(d), date: fmtDate(d.date), dateEn: fmtDate(d.date, "en"), title: d.title, titleEn: d.titleEn };
  }
  return (
    <PageContainer>
      <HomeProjects level={1} projects={getProjectCards()} buildDate={todayKST()} latest={latest} />
    </PageContainer>
  );
}
