/**
 * 플랫폼에서 지운 채널 게시물 — content/channel-removed.json에 채널별 게시물 코드(인스타 주소의 /reel/<코드>/)를 적는다.
 * 받은 기록(Blob)은 그대로 남아도 게시물 탭·채널로그 재료·잔디·성과에서 빠진다.
 * 인스타에서 지운 릴스가 게시물 탭에 남아 있었다 (12/13).
 */
import removed from "../content/channel-removed.json";
import { shortcode } from "./channel-insights";

const BY_CHANNEL = new Map(Object.entries(removed as Record<string, string[]>).map(([slug, codes]) => [slug, new Set(codes)]));

/** 게시물 코드로 지운 게시물인가 */
export function isRemovedCode(slug: string, code: string | undefined): boolean {
  return Boolean(code && BY_CHANNEL.get(slug)?.has(code));
}

/** 게시물 주소로 지운 게시물인가 */
export function isRemovedPost(slug: string, permalink: unknown): boolean {
  return isRemovedCode(slug, shortcode(permalink));
}
