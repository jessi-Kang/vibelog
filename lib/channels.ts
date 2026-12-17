/**
 * 채널 — GitHub 없이 운영하는 SNS 채널(인스타그램, 나중에 유튜브). 밤 실행이 받은 기록에서
 * content/channels.json을 쓰고(scripts/channel-log.ts), 화면은 여기서 이름·아이콘·주소를 읽는다.
 * 이 파일은 브라우저로 내려간다 — 채널 목록에는 공개 정보(이름·플랫폼·계정 주소)만 있다.
 */
import { isWorklogChannel } from "./worklog";
import channels from "../content/channels.json";
import type { ProjectIcon } from "./project-icon";

export interface ChannelInfo {
  slug: string;
  platform: string;
  name: string;
  /** 영어 화면의 채널 이름 — 밤 실행이 처음 한 번 번역해 적는다 (scripts/channel-log.ts) */
  nameEn?: string;
  /** true면 밤 실행이 받은 기록의 이름으로 바꾸지 않는다 — 플랫폼마다 둔 같은 채널을 한 이름으로 부를 때 */
  nameManual?: boolean;
  url?: string;
  /** 채널 페이지의 설명 한두 문장 */
  about?: string;
  aboutEn?: string;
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

/**
 * 방문자에게 보이는 채널 — 여기 적은 채널만 공개다. 비어 있으면 채널로그 글·홈 "채널" 칸·피드 칩·
 * 사이트맵·RSS·지난 실행 줄에서 채널이 전부 빠지고, 관리자로 로그인했을 때만 "숨김" 칩과 함께 보인다
 * (app/api/private, components/private-data.tsx — 미공개 프로젝트와 같은 길).
 * 첫 채널로그 시험 글을 보고 확인한 뒤 스터디노트를 공개했다 (12/12). 새 채널을 공개하려면 채널 id를 더한다.
 * 새 채널은 여기 넣기 전까지 숨김으로 시작한다. 밤 실행은 숨김과 상관없이 글을 쓴다.
 * 이 목록은 기본값이다 — 관리자가 채널 페이지에서 숨김·공개를 바꾸면 그 값이 앞선다
 * (lib/visibility.ts의 isHiddenChannel, 12/12)
 */
export const PUBLIC_CHANNELS: ReadonlySet<string> = new Set<string>(["jessi-studynote"]);

const BY_SLUG = new Map((channels as ChannelInfo[]).map((c) => [c.slug, c]));

export function channelOf(slug: string): ChannelInfo | undefined {
  return BY_SLUG.get(slug);
}

/** 채널 목록 — 작업 기록 채널(`-worklog`)은 뺀다. 그 기록은 짝 채널 페이지의 작업 기록 탭에 모인다 (lib/worklog.ts) */
export function allChannels(): ChannelInfo[] {
  return [...BY_SLUG.values()].filter((c) => !isWorklogChannel(c.slug));
}
