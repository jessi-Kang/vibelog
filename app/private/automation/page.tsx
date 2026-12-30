/**
 * 자동화 (12/30) — 글·쇼츠·채널로그·랩로그·성과가 어느 단계까지 갔는지 관리자만 흐름도로 본다.
 * 볼 때마다 로그인을 확인하고, 관리자가 아니면 404. 값은 /api/private/automation에서 받는다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Automation } from "@/components/automation";
import { PageContainer } from "@/components/page-container";
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "자동화", robots: { index: false, follow: false } };

export default async function PrivateAutomationPage() {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) notFound();
  return (
    <PageContainer>
      <Automation />
    </PageContainer>
  );
}
