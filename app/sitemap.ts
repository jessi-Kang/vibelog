import type { MetadataRoute } from "next";
import { getChannelCards, getDevlogs, getLabCards, getProjects } from "@/lib/content";
import { allLabTopics } from "@/lib/lab";
import { loadResearch } from "@/lib/lab-research";
import { isPublicResearch } from "@/lib/lab-sources";
import { SITE_URL } from "@/lib/site";
import { postPath } from "@/lib/post-id";
import { publishedTime } from "@/lib/structured-data";
import { isHiddenLabTopic } from "@/lib/visibility";
import { channelTabs, labTabs, projectTabs } from "@/lib/view-tab-routes";

// 날짜만 있는 값(채널·실험실 마지막 글)은 새벽 4시 KST 실행 근사
const atDate = (date: string) => new Date(`${date}T19:00:00Z`);

// 방문자에게 보이는 것만 싣는다 — getProjects·getDevlogs·getChannelCards·getLabCards가 숨긴 것을 뺀다.
// 익명 카드를 섞는 *List 함수는 쓰지 않는다 (private- 주소가 들어간다)
export default function sitemap(): MetadataRoute.Sitemap {
  const devlogs = getDevlogs();
  const latest = devlogs[0] ? new Date(publishedTime(devlogs[0])) : new Date();
  const research = allLabTopics()
    .filter((t) => !isHiddenLabTopic(t.slug))
    .flatMap((t) =>
      loadResearch(t.slug)
        .filter((r) => isPublicResearch(t.slug, r.id))
        .map((r) => ({ topic: t.slug, r })),
    );

  return [
    { url: SITE_URL, lastModified: latest, priority: 1 },
    { url: `${SITE_URL}/log`, lastModified: latest, priority: 0.8 },
    { url: `${SITE_URL}/shorts`, lastModified: latest, priority: 0.6 },
    { url: `${SITE_URL}/projects`, lastModified: latest, priority: 0.8 },
    { url: `${SITE_URL}/channels`, lastModified: latest, priority: 0.6 },
    { url: `${SITE_URL}/lab`, lastModified: latest, priority: 0.6 },
    { url: `${SITE_URL}/about`, priority: 0.4 },
    { url: `${SITE_URL}/about/rules`, priority: 0.3 },
    { url: `${SITE_URL}/about/privacy`, priority: 0.2 },
    // 탭 주소(쇼츠·게시물·성과·메모·리서치)는 내용이 있는 탭만 — lib/view-tab-routes.ts
    ...getProjects().flatMap((p) =>
      ["", ...projectTabs(p.slug).map((t) => `/${t.key}`)].map((tab) => ({
        url: `${SITE_URL}/projects/${p.slug}${tab}`,
        lastModified: new Date(p.lastActivity),
        priority: tab ? 0.6 : 0.8,
      })),
    ),
    ...getChannelCards().flatMap((c) =>
      ["", ...channelTabs(c.slug).map((t) => `/${t.key}`)].map((tab) => ({
        url: `${SITE_URL}/channels/${c.slug}${tab}`,
        ...(c.lastDate ? { lastModified: atDate(c.lastDate) } : {}),
        priority: tab ? 0.5 : 0.7,
      })),
    ),
    ...getLabCards().flatMap((t) =>
      ["", ...labTabs(t.slug).map((x) => `/${x.key}`)].map((tab) => ({
        url: `${SITE_URL}/lab/${t.slug}${tab}`,
        ...(t.lastDate ? { lastModified: atDate(t.lastDate) } : {}),
        priority: tab ? 0.5 : 0.7,
      })),
    ),
    ...devlogs.map((d) => ({
      url: `${SITE_URL}${postPath(d)}`,
      lastModified: new Date(publishedTime(d)),
      priority: 0.7,
    })),
    ...research.map(({ topic, r }) => ({
      url: `${SITE_URL}/lab/${topic}/r/${r.id}`,
      lastModified: new Date(r.at),
      priority: 0.6,
    })),
  ];
}
