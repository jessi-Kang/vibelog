/**
 * 관리자의 숨긴 것 목록 (12/15) — 숨긴 글·프로젝트·채널·주제·쇼츠·게시물·메모와 공개 전 소스를 한곳에 모은다.
 * 전에는 무엇을 숨겼는지, 검수 중인 랩로그가 언제 공개되는지 보려면 페이지마다 들어가 눈 아이콘을 봐야 했다.
 * 볼 때마다 로그인을 확인하고, 관리자가 아니면 404. 목록은 다른 관리자 화면과 같은 /api/private에서 받는다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/page-container";
import { AdminHiddenList } from "@/components/admin-hidden-list";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "숨긴 것", robots: { index: false, follow: false } };

export default async function PrivateIndexPage() {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) notFound();
  return (
    <PageContainer>
      <AdminHiddenList />
    </PageContainer>
  );
}
