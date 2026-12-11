/**
 * 채널 로그의 기록 한 건 — GitHub 없이 운영하는 채널(인스타그램, 나중에 유튜브)이 게시물을 올린 뒤
 * `/api/channel`로 보내는 것. 이 파일은 받은 값을 고르고 다듬기만 한다 (순수 함수, 저장·검사는 라우트).
 *
 * 보내는 쪽은 Zapier의 Webhooks 단계처럼 칸마다 글자를 채우는 도구가 많다. 그래서 이미지 목록은
 * 배열 대신 쉼표로 이은 글자도 받고, 숫자·불린이 아닌 값은 전부 글자로 받는다.
 */

export const CHANNEL_PLATFORMS = ["instagram", "youtube"] as const;
export type ChannelPlatform = (typeof CHANNEL_PLATFORMS)[number];

export interface ChannelRecord {
  channel: string;
  platform: ChannelPlatform;
  /** 화면에 쓸 채널 이름 — 없으면 slug */
  name?: string;
  /** 채널 주소 (https) */
  url?: string;
  /** ISO 시각 */
  postedAt: string;
  /** 게시물 주소 (https) */
  permalink?: string;
  /** 영상 제목 (유튜브) */
  title?: string;
  caption: string;
  /** 보낸 쪽이 준 이미지 주소 — 라우트가 Blob으로 복사한 뒤 그 주소로 바꾼다 */
  images: string[];
  /** 콘텐츠를 만들 때 AI에게 준 지시문 */
  prompt?: string;
  /** 이 게시물로 하려던 것 */
  intent?: string;
}

/** Blob에 저장된 기록 — 이미지는 사본 주소로 바뀌어 있다 */
export interface StoredChannelRecord extends ChannelRecord {
  key: string;
  receivedAt: string;
  /** 보낸 쪽 이미지 주소 중 복사하지 못한 개수 */
  imageFailures: number;
}

/** 칸마다 받는 최대 길이 — 넘치면 자른다 (거절하지 않는다: 캡션이 조금 길다고 기록을 잃지 않게) */
export const LIMITS = { name: 60, url: 300, title: 200, caption: 4000, prompt: 8000, intent: 1000, images: 10 } as const;

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

export class ChannelRecordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChannelRecordError";
  }
}

function text(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // 제어문자는 지운다 (줄바꿈·탭은 남긴다) — 피드 XML과 글 재료에 그대로 흘러가지 않게
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return t ? t.slice(0, max) : undefined;
}

/** https 주소만 받는다. 아니면 undefined */
export function httpsUrl(v: unknown): string | undefined {
  const t = text(v, LIMITS.url);
  if (!t) return undefined;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function images(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const r of raw) {
    const u = httpsUrl(typeof r === "string" ? r.trim() : r);
    if (u && !out.includes(u)) out.push(u);
    if (out.length >= LIMITS.images) break;
  }
  return out;
}

/** 받은 JSON을 기록으로 다듬는다. 꼭 있어야 할 칸이 없으면 ChannelRecordError */
export function parseChannelRecord(body: unknown, now = new Date()): ChannelRecord {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ChannelRecordError("JSON 객체가 아닙니다");
  const b = body as Record<string, unknown>;

  const channel = typeof b.channel === "string" ? b.channel.trim().toLowerCase() : "";
  if (!SLUG.test(channel)) throw new ChannelRecordError("channel은 영문 소문자·숫자·하이픈 40자 이하여야 합니다");

  const platform = typeof b.platform === "string" ? b.platform.trim().toLowerCase() : "";
  if (!(CHANNEL_PLATFORMS as readonly string[]).includes(platform)) {
    throw new ChannelRecordError(`platform은 ${CHANNEL_PLATFORMS.join(" 또는 ")}이어야 합니다`);
  }

  const postedRaw = typeof b.postedAt === "string" ? b.postedAt.trim() : "";
  const posted = postedRaw ? new Date(postedRaw) : now;
  if (Number.isNaN(posted.getTime())) throw new ChannelRecordError("postedAt을 시각으로 읽을 수 없습니다");
  // 하루 넘게 미래인 시각은 시간대를 잘못 넣은 것이다 — 그대로 두면 아직 안 온 밤의 글에 들어간다
  if (posted.getTime() > now.getTime() + 24 * 3600_000) throw new ChannelRecordError("postedAt이 미래입니다");

  const caption = text(b.caption, LIMITS.caption);
  const title = text(b.title, LIMITS.title);
  if (!caption && !title) throw new ChannelRecordError("caption이 비어 있습니다");

  return {
    channel,
    platform: platform as ChannelPlatform,
    name: text(b.name, LIMITS.name),
    url: httpsUrl(b.url),
    postedAt: posted.toISOString(),
    permalink: httpsUrl(b.permalink),
    title,
    caption: caption ?? "",
    images: images(b.images),
    prompt: text(b.prompt, LIMITS.prompt),
    intent: text(b.intent, LIMITS.intent),
  };
}

/**
 * 같은 게시물을 두 번 보내도 한 건으로 남게 하는 열쇠. 게시물 주소가 있으면 그것으로,
 * 없으면 올린 시각과 캡션으로 만든다. Zapier는 실패한 단계를 다시 돌리므로 같은 기록이 다시 온다.
 */
export function recordKey(r: Pick<ChannelRecord, "permalink" | "postedAt" | "caption" | "title">): string {
  const basis = r.permalink ?? `${r.postedAt}\n${r.title ?? ""}\n${r.caption}`;
  // FNV-1a 64비트 — 보안용이 아니라 같은 것을 같은 이름으로 부르기 위한 것
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(basis)) {
    h ^= BigInt(byte);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(36);
}
