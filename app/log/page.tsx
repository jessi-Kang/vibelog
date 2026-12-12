import type { Metadata } from "next";
import { PageContainer } from "@/components/page-container";
import { FeedClient } from "@/components/feed-client";
import {
  fmtDate,
  getChannelCards,
  getDevlogs,
  getProjects,
  humanizeLastActive,
} from "@/lib/content";

export const metadata: Metadata = {
  title: "로그",
  description: "모든 프로젝트의 데브로그와 채널 로그 전체 피드 — 매일 밤 커밋과 게시물 기록에서 자동으로 만들어집니다.",
  alternates: { canonical: "/log" },
};

export default function LogPage() {
  const items = getDevlogs().map((d) => ({
    repo: d.repo,
    date: d.date,
    dateLabel: fmtDate(d.date),
    dateLabelEn: fmtDate(d.date, "en"),
    title: d.title,
    titleEn: d.titleEn,
    summary: d.summary,
    summaryEn: d.summaryEn,
    commits: d.commits,
    prs: d.prs,
    hasFail: d.hasFail,
    hasShort: Boolean(d.short),
    intro: Boolean(d.intro),
  }));
  const projects = getProjects().map((p) => ({
    slug: p.slug,
    name: p.name,
    ...(p.nameEn ? { nameEn: p.nameEn } : {}),
    status: p.status,
    lastActive: humanizeLastActive(p.lastActivity),
    lastActiveEn: humanizeLastActive(p.lastActivity, "en"),
  }));
  // 채널도 칩으로 고를 수 있게 — 홈 채널 칸과 글 머리의 채널 이름이 ?project=<채널>로 온다
  for (const c of getChannelCards()) {
    projects.push({
      slug: c.slug,
      name: c.name,
      ...(c.nameEn ? { nameEn: c.nameEn } : {}),
      status: "building",
      lastActive: humanizeLastActive(c.lastDate),
      lastActiveEn: humanizeLastActive(c.lastDate, "en"),
    });
  }

  return (
    <PageContainer>
      <FeedClient items={items} projects={projects} />
    </PageContainer>
  );
}
