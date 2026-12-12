import type { MetadataRoute } from "next";
import { getChannelCards, getDevlogs, getProjects } from "@/lib/content";
import { SITE_URL } from "@/lib/site";
import { postPath } from "@/lib/post-id";

// 글 발행 시각 근사 — 밤 실행이 23:00 KST(14:00 UTC)에 커밋한다
const publishedAt = (date: string) => new Date(`${date}T14:00:00Z`);

export default function sitemap(): MetadataRoute.Sitemap {
  const devlogs = getDevlogs();
  const latest = devlogs[0] ? publishedAt(devlogs[0].date) : new Date();

  return [
    { url: SITE_URL, lastModified: latest, priority: 1 },
    { url: `${SITE_URL}/log`, lastModified: latest, priority: 0.8 },
    { url: `${SITE_URL}/shorts`, lastModified: latest, priority: 0.6 },
    { url: `${SITE_URL}/projects`, lastModified: latest, priority: 0.8 },
    { url: `${SITE_URL}/channels`, lastModified: latest, priority: 0.6 },
    { url: `${SITE_URL}/about`, priority: 0.4 },
    { url: `${SITE_URL}/about/rules`, priority: 0.3 },
    ...getProjects().map((p) => ({
      url: `${SITE_URL}/projects/${p.slug}`,
      lastModified: new Date(p.lastActivity),
      priority: 0.8,
    })),
    // 공개한 채널만 — getChannelCards가 PUBLIC_CHANNELS 밖을 뺀다
    ...getChannelCards().map((c) => ({
      url: `${SITE_URL}/channels/${c.slug}`,
      ...(c.lastDate ? { lastModified: publishedAt(c.lastDate) } : {}),
      priority: 0.7,
    })),
    ...devlogs.map((d) => ({
      url: `${SITE_URL}${postPath(d)}`,
      lastModified: publishedAt(d.date),
      priority: 0.7,
    })),
  ];
}
