/** 채널 작업 기록으로 읽는 레포 목록 (content/channel-repos.json) — scripts/channel-commits.ts 설명. 수집(collect.ts)이 이 레포를 프로젝트에서 뺀다 */
import fs from "node:fs";

export const CHANNEL_REPOS_FILE = "content/channel-repos.json";

export interface ChannelRepo {
  /** 레포 이름 (주인은 이 사이트 주인) */
  repo: string;
  /** 경로 규칙에 들지 않는 파일의 채널 */
  channel: string;
  /** 앞머리가 같은 파일은 그 채널 — 위에서부터 먼저 맞는 것 */
  paths?: { prefix: string; channel: string }[];
  /** 받지 않는 커밋 (전체 해시) */
  skip?: string[];
}

export function channelRepos(): ChannelRepo[] {
  try {
    return JSON.parse(fs.readFileSync(CHANNEL_REPOS_FILE, "utf8")) as ChannelRepo[];
  } catch {
    return [];
  }
}

