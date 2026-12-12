import type { Metadata } from "next";
import { PageContainer } from "@/components/page-container";
import { HomeChannels } from "@/components/home-channels";
import { getChannelCards } from "@/lib/content";

export const metadata: Metadata = {
  title: "채널",
  description: "GitHub 없이 운영하는 SNS 채널 목록 — 채널마다 게시물 기록에서 채널로그가 만들어집니다.",
  alternates: { canonical: "/channels" },
};

/** 메뉴 "채널" — 홈의 채널 칸과 같은 목록. 누르면 채널 페이지(채널로그·게시물 탭)로 간다 */
export default function ChannelsPage() {
  return (
    <PageContainer>
      <HomeChannels channels={getChannelCards()} emptyState />
    </PageContainer>
  );
}
