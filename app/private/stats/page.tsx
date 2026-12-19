/**
 * 방문 기록 (12/19) — 관리자만 보는 방문 행동 통계. 그래프 위주로 두고 칸마다 원데이터 표를 펼쳐 본다(시안 2).
 * 볼 때마다 로그인을 확인하고, 관리자가 아니면 404. 집계는 /api/private/stats에서 받는다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/page-container";
import { AdminStats } from "@/components/admin-stats";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "방문 기록", robots: { index: false, follow: false } };

export default async function PrivateStatsPage() {
  const v = await viewer();
  if (!v?.isAdmin) notFound();
  return (
    <PageContainer>
      <AdminStats />
    </PageContainer>
  );
}
