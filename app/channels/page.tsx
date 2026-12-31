import type { Metadata } from "next";
import { LatestPosts } from "@/components/latest-posts";
import { PageContainer } from "@/components/page-container";
import { HomeChannels } from "@/components/home-channels";
import { getChannelList } from "@/lib/content";
import { latestPosts } from "@/lib/latest-posts";

export const metadata: Metadata = {
  title: "채널",
  description: "GitHub 없이 운영하는 SNS 채널 목록 — 채널마다 게시물 기록에서 채널로그가 만들어집니다.",
  alternates: { canonical: "/channels" },
};

/** 빌드한 날(KST) — 쉬는 채널 접기의 첫 그림 기준. 홈과 같다 */
function todayKST(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 메뉴 "채널" — 홈의 채널 칸과 같은 목록. 누르면 채널 페이지(채널로그·게시물 탭)로 간다 */
export default function ChannelsPage() {
  const items = getChannelList();
  return (
    <PageContainer>
      <HomeChannels channels={items} buildDate={todayKST()} />
      <LatestPosts group="channel" items={latestPosts("channel")} slugs={items.map((x) => x.slug)} />
    </PageContainer>
  );
}
