import type { Metadata } from "next";
import { LatestPosts } from "@/components/latest-posts";
import { PageContainer } from "@/components/page-container";
import { HomeLab } from "@/components/home-lab";
import { getLabList } from "@/lib/content";
import { latestPosts } from "@/lib/latest-posts";

export const metadata: Metadata = {
  title: "실험실",
  description: "프로젝트도 채널도 아닌 기록을 주제별로 모으는 곳 — 메모가 모이면 랩로그가 만들어집니다.",
  alternates: { canonical: "/lab" },
};

/** 메뉴 "실험실" — 주제 목록. 누르면 주제 페이지(랩로그·메모 탭)로 간다 */
/** 빌드한 날(KST) — 쉬는 주제 접기의 첫 그림 기준. 홈·채널 목록과 같다 */
function todayKST(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export default function LabPage() {
  const items = getLabList();
  return (
    <PageContainer>
      <HomeLab topics={items} buildDate={todayKST()} />
      <LatestPosts group="lab" items={latestPosts("lab")} slugs={items.map((x) => x.slug)} />
    </PageContainer>
  );
}
