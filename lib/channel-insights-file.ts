/** 성과 값 파일 읽기 — 서버(빌드)에서만. 꼴과 화면 값 만들기는 lib/channel-insights.ts */
import fs from "node:fs";
import path from "node:path";
import type { ChannelSearch } from "./channel-search";
import { parsePlan, type ChannelInsights, type ChannelPlan } from "./channel-insights";

export function readChannelInsights(slug: string): ChannelInsights | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channel-insights", `${slug}.json`), "utf8")) as ChannelInsights;
  } catch {
    return undefined;
  }
}

/** 다음에 할 것 — 세션이 쓴 content/channel-plan/<채널>.json. 없거나 꼴이 틀리면 없음 */
export function readChannelPlan(slug: string): ChannelPlan | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  try {
    return parsePlan(JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channel-plan", `${slug}.json`), "utf8")));
  } catch {
    return undefined;
  }
}

/** 구글 검색 성과 — 밤 실행 scripts/channel-search.ts가 쓴 content/channel-search/<채널>.json. 노출이 한 번도 없으면 없음 */
export function readChannelSearch(slug: string): ChannelSearch | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  try {
    const d = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channel-search", `${slug}.json`), "utf8")) as ChannelSearch;
    return d.window?.impressions > 0 || d.days?.length ? d : undefined;
  } catch {
    return undefined;
  }
}
