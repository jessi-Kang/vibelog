/**
 * 채널 — GitHub 없이 운영하는 SNS 채널(인스타그램, 나중에 유튜브). 밤 실행이 받은 기록에서
 * content/channels.json을 쓰고(scripts/channel-log.ts), 화면은 여기서 이름·아이콘·주소를 읽는다.
 * 이 파일은 브라우저로 내려간다 — 채널 목록에는 공개 정보(이름·플랫폼·계정 주소)만 있다.
 */
import channels from "../content/channels.json";
import type { ProjectIcon } from "./project-icon";

export interface ChannelInfo {
  slug: string;
  platform: string;
  name: string;
  url?: string;
}

/** Tabler brand 아이콘 좌표 — 프로젝트 아이콘과 같은 세트, 같은 그리는 법 (components/project-icon.tsx) */
export const CHANNEL_ICONS: Record<string, ProjectIcon> = {
  instagram: {
    name: "tabler:brand-instagram",
    paths: [{ d: "M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" }, { d: "M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0" }, { d: "M16.5 7.5v.01" }],
  },
  youtube: {
    name: "tabler:brand-youtube",
    paths: [{ d: "M2 8a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" }, { d: "M10 9l5 3l-5 3z" }],
  },
};

export const PLATFORM_NAME: Record<string, { ko: string; en: string }> = {
  instagram: { ko: "인스타그램", en: "Instagram" },
  youtube: { ko: "유튜브", en: "YouTube" },
};

/**
 * 채널·게시물 링크로 내보낼 수 있는 주소 — 그 플랫폼 주소만. 기록은 키를 가진 자동화만 보내지만,
 * 키가 새면 남의 사이트 링크를 이 사이트에 걸 수 있게 된다 (lib/md-links.ts와 같은 이유)
 */
const ALLOWED_HOSTS = ["instagram.com", "www.instagram.com", "youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];
export function platformUrl(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ALLOWED_HOSTS.includes(u.hostname) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

const BY_SLUG = new Map((channels as ChannelInfo[]).map((c) => [c.slug, c]));

export function channelOf(slug: string): ChannelInfo | undefined {
  return BY_SLUG.get(slug);
}

export function allChannels(): ChannelInfo[] {
  return [...BY_SLUG.values()];
}
