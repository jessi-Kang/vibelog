import type { Metadata } from "next";
import { PageContainer } from "@/components/page-container";
import { HomeLab } from "@/components/home-lab";
import { getLabCards } from "@/lib/content";

export const metadata: Metadata = {
  title: "실험실",
  description: "프로젝트도 채널도 아닌 기록을 주제별로 모으는 곳 — 메모가 모이면 랩로그가 만들어집니다.",
  alternates: { canonical: "/lab" },
};

/** 메뉴 "실험실" — 주제 목록. 누르면 주제 페이지(랩로그·메모 탭)로 간다 */
export default function LabPage() {
  return (
    <PageContainer>
      <HomeLab topics={getLabCards()} emptyState about />
    </PageContainer>
  );
}
