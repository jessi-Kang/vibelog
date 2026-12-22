import type { Metadata } from "next";
import { PageContainer } from "@/components/page-container";
import { FeedClient } from "@/components/feed-client";
import { sourceCount } from "@/lib/source-count";
import {
  fmtDate,
  getChannelCards,
  getLabCards,
  getDevlogs,
  getProjects,
  humanizeLastActive,
} from "@/lib/content";

export const metadata: Metadata = {
  title: "로그",
  description: "모든 프로젝트와 채널, 실험실의 로그 전체 피드 — 커밋과 게시물, 메모 기록에서 자동으로 만들어집니다.",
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
    sources: sourceCount(d),
    hasFail: d.hasFail,
    hasShort: Boolean(d.short),
    intro: Boolean(d.intro),
  }));
  const projects = getProjects().map((p) => ({
    slug: p.slug,
    name: p.name,
    ...(p.nameEn ? { nameEn: p.nameEn } : {}),
    group: "project" as "project" | "channel" | "lab",
    status: p.status,
    lastActive: humanizeLastActive(p.lastActivity),
    lastActiveEn: humanizeLastActive(p.lastActivity, "en"),
  }));
  // 채널도 칩으로 고를 수 있게 — 홈 채널 칸과 글 머리의 채널 이름이 ?project=<채널>로 온다
  for (const c of getChannelCards()) {
    if (c.logs === 0) continue;
    projects.push({
      slug: c.slug,
      name: c.name,
      ...(c.nameEn ? { nameEn: c.nameEn } : {}),
      group: "channel",
      status: "building",
      lastActive: humanizeLastActive(c.lastDate),
      lastActiveEn: humanizeLastActive(c.lastDate, "en"),
    });
  }

  // 실험실 주제도 — 랩로그가 목록에 섞여 나온다. 글이 없는 주제는 고를 것이 없어 뺀다
  for (const t of getLabCards()) {
    if (t.logs === 0) continue;
    projects.push({
      slug: t.slug,
      name: t.name,
      ...(t.nameEn ? { nameEn: t.nameEn } : {}),
      group: "lab",
      status: "building",
      lastActive: humanizeLastActive(t.lastDate),
      lastActiveEn: humanizeLastActive(t.lastDate, "en"),
    });
  }

  return (
    <PageContainer>
      <FeedClient items={items} projects={projects} />
    </PageContainer>
  );
}
