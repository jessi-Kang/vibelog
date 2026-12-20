/**
 * 프로젝트·채널·실험실 주제 페이지의 탭마다 따로 주소를 둔다 (12/15) — /projects/<slug>/shorts,
 * /channels/<slug>/posts·insights, /lab/<slug>/notes·research. 탭이 ?tab= 값뿐이던 때는 주소가 하나라
 * 검색엔진이 "그 프로젝트의 쇼츠"·"그 채널의 게시물"을 따로 찾아 보여 줄 수 없었다. 첫 탭(데브로그·채널로그·랩로그)은
 * 원래 주소 그대로다. 내용이 있는 탭만 만든다 — 빈 탭 주소를 만들면 빈 화면이 검색에 걸린다.
 * 페이지(app/…/[tab]/page.tsx)·사이트맵·llms.txt가 이 목록을 같이 쓴다. 숨긴 프로젝트·채널·주제는 부르는 쪽이 먼저 뺀다.
 */
import { getDevlogs, getProjectShorts } from "@/lib/content";
import { readChannelInsights } from "@/lib/channel-insights-file";
import { forcedPublicNotes, publicResearch } from "@/lib/lab-sources";
import { hasDesignDocs } from "@/lib/design-docs";
import { isHiddenDesign } from "@/lib/visibility";

export interface TabRoute {
  key: string;
  ko: string;
  en: string;
}

export const PROJECT_TAB: Record<string, TabRoute> = {
  shorts: { key: "shorts", ko: "쇼츠", en: "Shorts" },
};
export const CHANNEL_TAB: Record<string, TabRoute> = {
  worklog: { key: "worklog", ko: "작업 기록", en: "Work log" },
  posts: { key: "posts", ko: "게시물", en: "Posts" },
  insights: { key: "insights", ko: "성과", en: "Insights" },
  design: { key: "design", ko: "디자인 가이드", en: "Design guide" },
};
export const LAB_TAB: Record<string, TabRoute> = {
  notes: { key: "notes", ko: "메모", en: "Notes" },
  research: { key: "research", ko: "리서치", en: "Research" },
};

export function projectTabs(slug: string): TabRoute[] {
  return getProjectShorts(slug).length > 0 ? [PROJECT_TAB.shorts] : [];
}

export function channelTabs(slug: string): TabRoute[] {
  const logs = getDevlogs(slug).filter((d) => d.channel);
  const out: TabRoute[] = [];
  // 작업 기록 탭은 글에 들어간 기록이 있을 때만 주소를 둔다 — 아직 받기만 한 기록은 탭에서만 보인다 (빈 화면 주소를 검색에 걸지 않는다)
  if (logs.some((d) => (d.channel?.worklog ?? []).length > 0)) out.push(CHANNEL_TAB.worklog);
  if (logs.some((d) => (d.channel?.posts ?? []).length > 0)) out.push(CHANNEL_TAB.posts);
  if (readChannelInsights(slug)) out.push(CHANNEL_TAB.insights);
  // 디자인 가이드는 문서를 정해 둔 채널만 (lib/design-docs.ts)
  if (hasDesignDocs(slug) && !isHiddenDesign(slug)) out.push(CHANNEL_TAB.design);
  return out;
}

export function labTabs(slug: string): TabRoute[] {
  const out: TabRoute[] = [];
  const notes = getDevlogs(slug).some((d) => (d.lab?.notes ?? []).length > 0) || forcedPublicNotes(slug).length > 0;
  if (notes) out.push(LAB_TAB.notes);
  if (publicResearch(slug).length > 0) out.push(LAB_TAB.research);
  return out;
}

/** 탭 이름 → 주소 — 첫 탭은 원래 주소, 나머지는 페이지가 있는 탭만 */
export function tabPaths(base: string, first: string, tabs: TabRoute[]): Record<string, string> {
  return { [first]: base, ...Object.fromEntries(tabs.map((t) => [t.key, `${base}/${t.key}`])) };
}
