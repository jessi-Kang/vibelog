/** 목록 페이지 아래 최근 글의 재료 (components/latest-posts.tsx) — 공개 글만 담는다 */
import { isWidePost } from "./channel-post-kind";
import { getDevlogs } from "./content";
import { postPath } from "./post-id";
import { sourceCount } from "./source-count";
import type { LatestPost } from "@/components/latest-posts";

export function latestPosts(group: "project" | "channel" | "lab", max = 6): LatestPost[] {
  return getDevlogs()
    .filter((d) => (d.channel ? "channel" : d.lab ? "lab" : "project") === group)
    .slice(0, max)
    .map((d) => ({
      href: postPath(d),
      repo: d.repo,
      date: d.date,
      title: d.title,
      ...(d.titleEn ? { titleEn: d.titleEn } : {}),
      summary: d.summary,
      ...(d.summaryEn ? { summaryEn: d.summaryEn } : {}),
      ...(d.commits ? { commits: d.commits } : {}),
      sources: sourceCount(d),
      ...(d.intro ? { intro: true } : {}),
      ...(d.short ? { short: true } : {}),
      ...(d.hasFail ? { hasFail: true } : {}),
      thumbs: d.channel
        ? d.channel.posts
            .filter((p) => p.image)
            .sort((a, b) => a.postedAt.localeCompare(b.postedAt))
            .slice(0, 4)
            .map((p) => ({ src: p.image!, shape: isWidePost(p) ? ("wide" as const) : ("cover" as const) }))
        : [...new Set((d.lab?.notes ?? []).map((n) => n.image).filter((x): x is string => Boolean(x)))].slice(0, 4).map((src) => ({ src, shape: "capture" as const })),
    }));
}
