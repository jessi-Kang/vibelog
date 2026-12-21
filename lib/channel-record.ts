/**
 * 채널로그의 기록 한 건 — GitHub 없이 운영하는 채널(인스타그램, 나중에 유튜브)이 게시물을 올린 뒤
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
  /** caption·intent의 영어판 — 작업 기록 채널은 보낸 쪽이 같이 보낸다(영어 화면이 그대로 쓰고 밤 실행이 번역하지 않는다) */
  captionEn?: string;
  intentEn?: string;
  /** 게시물 형식 — 릴스(세로 영상)인지 일반 게시물(사진·여러 장)인지. 글 페이지 오른쪽 칸이 이것으로 고른다 */
  mediaType?: ChannelMediaType;
  /** 릴스 영상 주소 — 라우트가 Blob으로 복사한 뒤 그 주소로 바꾼다 */
  video?: string;
  /**
   * images 가운데 https 주소가 아니어서 받지 않은 개수 — 사본을 뜨기 전에 버려져 imageFailures에 세지 않는다.
   * 작업 기록은 라우트가 이 값이 있으면 거절한다: 그림 없는 기록 25건을 볼 때 보낸 쪽이 안 붙인 것인지 여기서 버린 것인지 구분할 수 없었다 (12/20)
   */
  imagesRejected?: number;
  /** 작업 기록 종류 (lib/worklog.ts WORKLOG_TYPES) — 작업 기록 채널만 보낸다. 모르는 값은 그대로 두고 라우트가 거절한다 */
  type?: string;
  /**
   * 작업 기록에 그림이 없는 이유 (lib/worklog.ts WORKLOG_NO_IMAGE) — 작업 기록은 그림이 있거나 이 칸이 있어야 받는다(12/21).
   * 모르는 값은 그대로 두고 라우트가 거절한다
   */
  noImage?: string;
}

/**
 * 받기만 하고 제 이름으로 채널로그를 쓰지 않는 채널. `test-`는 시험 기록이다. `-worklog`는 게시물이 아니라 콘텐츠를 만들며 한 일을
 * 적은 작업 기록이라, 짝 채널(이름에서 `-worklog`를 뗀 것)의 작업 기록 탭에 모이고 그 채널의 채널로그가 재료로 쓴다 (lib/worklog.ts).
 * 처음엔 게시물처럼 3개마다 따로 글을 써서, 기록 4개로 게시물을 올렸다고 시작하는 글이 나갔다 (12/16)
 */
export function skipsChannelLog(slug: string): boolean {
  return slug.startsWith("test-") || slug.endsWith("-worklog");
}

export type ChannelMediaType = "reel" | "post";

/**
 * 보내는 쪽이 쓰는 형식 이름을 둘로 모은다. 인스타그램 API는 media_type(IMAGE·VIDEO·CAROUSEL_ALBUM)과
 * media_product_type(FEED·REELS)을 따로 주는데, Zapier에서 어느 칸을 골라 넣어도 같은 뜻이 되게 한다
 */
const MEDIA_TYPES: Record<string, ChannelMediaType> = {
  reel: "reel",
  reels: "reel",
  video: "reel",
  clips: "reel",
  post: "post",
  feed: "post",
  image: "post",
  photo: "post",
  carousel: "post",
  carousel_album: "post",
};

/** Blob에 저장된 기록 — 이미지는 사본 주소로 바뀌어 있다 */
export interface StoredChannelRecord extends ChannelRecord {
  key: string;
  receivedAt: string;
  /** 보낸 쪽 이미지 주소 중 복사하지 못한 개수 */
  imageFailures: number;
  /** 영상 주소를 받았는데 복사하지 못했나 */
  videoFailed?: boolean;
  /**
   * 작업 기록이 그림을 받은 주소의 해시(lib/channel-store.ts `sourceHash`) — 같은 기록을 그림과 함께 다시 보내면
   * 여기 없는 그림만 뒤에 더한다 (12/21). 주소 원문은 두지 않는다: 비공개 레포의 파일 경로가 들어 있다
   */
  imageSources?: string[];
}

/** 칸마다 받는 최대 길이 — 넘치면 자른다 (거절하지 않는다: 캡션이 조금 길다고 기록을 잃지 않게) */
/**
 * 칸마다 자르는 길이. 그림·영상 주소(mediaUrl)는 따로 길게 둔다 — 인스타그램 CDN 주소는 서명이 붙어
 * 600–1,600자인데 다른 주소와 같은 300자로 자르던 때는 서명이 잘려 사본이 전부 403으로 실패했다 (12/12)
 */
export const LIMITS = { name: 60, url: 300, mediaUrl: 4000, title: 200, caption: 4000, prompt: 20000, intent: 1000, images: 10 } as const;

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
export function httpsUrl(v: unknown, max: number = LIMITS.url): string | undefined {
  const raw = typeof v === "string" ? v.trim() : "";
  // 잘린 주소는 다른 주소다 — 서명이 깨진다. 자르지 않고 버린다
  if (raw.length > max) return undefined;
  const t = text(v, max);
  if (!t) return undefined;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function mediaType(v: unknown): ChannelMediaType | undefined {
  if (typeof v !== "string") return undefined;
  return MEDIA_TYPES[v.trim().toLowerCase().replace(/[\s-]+/g, "_")];
}

function images(v: unknown): { list: string[]; rejected: number } {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [];
  const list: string[] = [];
  let rejected = 0;
  for (const r of raw) {
    if (typeof r === "string" && !r.trim()) continue;
    const u = httpsUrl(typeof r === "string" ? r.trim() : r, LIMITS.mediaUrl);
    if (!u) rejected++;
    else if (!list.includes(u)) list.push(u);
    if (list.length >= LIMITS.images) break;
  }
  return { list, rejected };
}

/**
 * 이미 받은 작업 기록에 그림만 더하는 요청 — `{channel, key, images}` (12/21). 문장을 다시 보내지 않고 기록 열쇠로
 * 가리킨다. 열쇠는 보낼 때 응답의 key이고, 보낸 쪽 기록(trials.md 태그)에 남아 있다. 이 꼴이 아니면 undefined
 */
export function parseImageAppend(body: unknown): { channel: string; key: string; images: string[]; rejected: number } | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
  const b = body as Record<string, unknown>;
  if (typeof b.key !== "string" || typeof b.channel !== "string" || b.caption !== undefined || b.postedAt !== undefined) return undefined;
  const channel = b.channel.trim();
  const key = b.key.trim();
  if (!SLUG.test(channel)) throw new ChannelRecordError("channel은 영문 소문자, 숫자, 하이픈 40자 이하여야 합니다");
  if (!/^[a-z0-9]{1,16}$/.test(key)) throw new ChannelRecordError("key는 보낼 때 받은 기록 열쇠(영문 소문자·숫자)여야 합니다");
  const { list, rejected } = images(b.images);
  return { channel, key, images: list, rejected };
}

/** 받은 JSON을 기록으로 다듬는다. 꼭 있어야 할 칸이 없으면 ChannelRecordError */
export function parseChannelRecord(body: unknown, now = new Date()): ChannelRecord {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ChannelRecordError("JSON 객체가 아닙니다");
  const b = body as Record<string, unknown>;

  const channel = typeof b.channel === "string" ? b.channel.trim().toLowerCase() : "";
  if (!SLUG.test(channel)) throw new ChannelRecordError("channel은 영문 소문자, 숫자, 하이픈 40자 이하여야 합니다");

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

  const video = httpsUrl(b.video, LIMITS.mediaUrl);
  // 릴스의 표지 그림(인스타 thumbnail_url)은 이미지 목록 맨 앞에 둔다 — 화면이 첫 그림을 표지로 쓴다
  const thumbnail = httpsUrl(b.thumbnail, LIMITS.mediaUrl);
  const { list: imgs, rejected: imagesRejected } = images(b.images);
  if (thumbnail && !imgs.includes(thumbnail)) imgs.unshift(thumbnail);
  if (imgs.length > LIMITS.images) imgs.length = LIMITS.images;

  return {
    channel,
    platform: platform as ChannelPlatform,
    name: text(b.name, LIMITS.name),
    url: httpsUrl(b.url),
    postedAt: posted.toISOString(),
    permalink: httpsUrl(b.permalink),
    title,
    caption: caption ?? "",
    images: imgs,
    prompt: text(b.prompt, LIMITS.prompt),
    intent: text(b.intent, LIMITS.intent),
    ...(text(b.captionEn, LIMITS.caption) ? { captionEn: text(b.captionEn, LIMITS.caption) } : {}),
    ...(text(b.intentEn, LIMITS.intent) ? { intentEn: text(b.intentEn, LIMITS.intent) } : {}),
    // 형식을 안 보냈어도 영상 주소가 있으면 릴스다
    mediaType: mediaType(b.mediaType) ?? (video ? "reel" : undefined),
    ...(video ? { video } : {}),
    ...(imagesRejected ? { imagesRejected } : {}),
    ...(typeof b.type === "string" && b.type.trim() ? { type: b.type.trim().toLowerCase().slice(0, 20) } : {}),
    ...(typeof b.noImage === "string" && b.noImage.trim() ? { noImage: b.noImage.trim().toLowerCase().slice(0, 20) } : {}),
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
