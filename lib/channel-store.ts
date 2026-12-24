/**
 * 채널로그 기록을 Vercel Blob에 둔다 — 서버에서만 쓴다.
 *
 * DB(Neon)가 아니라 Blob인 이유: 기록을 읽어 글을 쓰는 밤 실행은 GitHub Actions에서 도는데, Actions에는
 * 쇼츠 캐시 때문에 Blob 키가 이미 있고 DB 주소는 없다. Blob을 쓰면 비밀값을 하나 더 넣지 않아도 된다.
 *
 * 경로
 * - `channels/<slug>/posts/<열쇠>-<무작위>.json` — 기록 한 건. 무작위 꼬리는 Blob이 붙인다: 이 저장소는
 *   공개 읽기라, 주소를 짐작할 수 없어야 아직 글이 되지 않은 프롬프트 원문이 밖에서 열리지 않는다.
 * - `channels/<slug>/media/<열쇠>-<n>.<확장자>` — 게시물 이미지 사본(릴스는 `<열쇠>-video.mp4`도). 인스타 이미지 주소는 시간이 지나면
 *   만료되므로 받을 때 복사한다. 이미 공개된 게시물의 그림이라 꼬리를 붙이지 않는다.
 */
import { createHash } from "node:crypto";
import { del, list, put } from "@vercel/blob";
import { LIMITS, recordKey, type ChannelRecord, type StoredChannelRecord } from "./channel-record";
import { cropVertical } from "./channel-youtube";
import { fetchRepoMedia, repoMedia } from "./repo-media";
import { isWorklogChannel } from "./worklog";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** 릴스 한 편 — 인스타 릴스는 90초까지라 1080p로도 대개 50MB 안쪽이다 */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
};

/**
 * Blob에 쓸 수 있나. Vercel 함수에는 BLOB_READ_WRITE_TOKEN이 없다 — 저장소를 연결하면 이제
 * 토큰 대신 BLOB_STORE_ID만 넣고, @vercel/blob이 요청마다 오는 OIDC 토큰으로 인증한다.
 * Actions(밤 실행)는 지금처럼 토큰을 쓴다
 */
export function hasBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.BLOB_STORE_ID && process.env.VERCEL));
}

/**
 * 이 서버가 내부망 주소를 대신 열어 주지 않게 한다. 보내는 쪽은 키를 가진 자동화뿐이지만, 키를 다른 사람이 알게 되면
 * 이 라우트가 내부 주소를 두드리는 데 쓰일 수 있다. 이름으로 막을 수 있는 것만 막는다.
 */
export function publicHost(url: string): boolean {
  const h = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  if (h.includes(":")) return false; // IP v6 글자 주소는 받지 않는다 — 인스타·유튜브 그림 주소는 이름으로 온다
  return true;
}

/**
 * 보낸 쪽 주소의 파일을 Blob에 복사한다 — 허용한 형식·크기만. 실패하면 null (기록은 그대로 남긴다).
 * 실패 이유는 주소 없이 호스트와 단계만 로그에 남긴다 — 이유 없이 null만 돌려주던 때는 첫 채널로그의
 * 그림 8개·영상 3개가 모두 실패했는데 왜인지 알 수 없었다 (12/12). 서명이 든 주소는 적지 않는다
 */
/** 사본 받기가 403·404·5xx면 이만큼 기다렸다 한 번 더 */
const RETRY_MS = 8_000;

export async function copyMedia(src: string, path: string, types: Record<string, string>, maxBytes: number, timeoutMs: number, crop?: (buf: Buffer) => Promise<Buffer>): Promise<string | null> {
  const host = (() => {
    try {
      return new URL(src).hostname;
    } catch {
      return "?";
    }
  })();
  const fail = (why: string): null => {
    console.warn(`[channel-store] 사본 실패 ${host} — ${why}`);
    return null;
  };
  if (!publicHost(src)) return fail("내부 주소");
  let res: Response;
  // 작업 기록 캡처를 템플릿 레포에 커밋해 그 주소로 보낸 것 — 토큰으로 읽는다 (lib/repo-media.ts)
  const fromRepo = repoMedia(src);
  try {
    if (fromRepo) {
      res = await fetchRepoMedia(fromRepo, timeoutMs);
      // 커밋을 푸시한 직후라 브랜치가 아직 안 보일 수 있다 — 잠깐 뒤 한 번 더
      if (res.status === 404 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, RETRY_MS));
        res = await fetchRepoMedia(fromRepo, timeoutMs);
      }
    } else res = await fetch(src, { redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    // 올린 직후 인스타 CDN이 403을 돌려준 적이 있어 (12/13 릴스 표지·영상 둘 다) 잠깐 뒤 한 번 더 묻는다.
    // 그래도 못 받으면 매시간 도는 channel-media-repair.ts가 인스타 API의 새 주소로 다시 뜬다
    if (!fromRepo && (res.status === 403 || res.status === 404 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, RETRY_MS));
      res = await fetch(src, { redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    }
  } catch (err) {
    return fail(`받기 ${(err as Error).name}: ${(err as Error).message.slice(0, 120)}`);
  }
  if (!res.ok || !res.body) return fail(`받기 ${res.status}`);
  if (!publicHost(res.url || src)) return fail("내부 주소로 넘어감");
  let type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  let ext = types[type];
  if (!ext) return fail(`형식 ${type || "-"}`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return fail(`크기 ${declared}`);
  let buf: Buffer;
  try {
    buf = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    return fail(`읽기 ${(err as Error).name}: ${(err as Error).message.slice(0, 120)}`);
  }
  if (buf.length > maxBytes) return fail(`크기 ${buf.length}`);
  const cropped = crop ? await crop(buf) : buf;
  if (cropped !== buf) {
    // 자른 그림은 언제나 JPEG다
    buf = cropped;
    type = "image/jpeg";
    ext = "jpg";
  }
  try {
    const blob = await put(`${path}.${ext}`, buf, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: type,
    });
    return blob.url;
  } catch (err) {
    return fail(`저장 ${(err as Error).name}: ${(err as Error).message.slice(0, 160)}`);
  }
}

/** 기록의 그림·영상 사본을 뜬다 — 받을 때 한 번, 그리고 사본이 실패한 기록을 다시 뜰 때 (channel-import.ts) */
export async function copyRecordMedia(r: ChannelRecord, key: string): Promise<{ images: string[]; video: string | null }> {
  // 유튜브 쇼츠 표지는 받을 때부터 세로로 자른다 — 매시간 도는 보수 단계만 자르던 때는 그 사이 올라온
  // 쇼츠가 최대 한 시간 동안 양옆의 채움 그림까지 보였다 (12/24)
  // 작업 기록의 캡처는 표지가 아니라서 자르지 않는다
  const crop = !isWorklogChannel(r.channel) && r.platform === "youtube" && r.mediaType === "reel" ? cropVertical : undefined;
  const [copied, video] = await Promise.all([
    Promise.all(r.images.map((src, i) => copyMedia(src, `channels/${r.channel}/media/${key}-${i + 1}`, IMAGE_TYPES, MAX_IMAGE_BYTES, 15_000, crop))),
    r.video ? copyMedia(r.video, `channels/${r.channel}/media/${key}-video`, VIDEO_TYPES, MAX_VIDEO_BYTES, 60_000) : Promise.resolve(null),
  ]);
  return { images: copied.filter((u): u is string => Boolean(u)), video };
}

/** 그림 주소의 짧은 해시 — 다시 보낸 그림이 이미 붙은 것인지 구분한다 (`imageSources`) */
export function sourceHash(src: string): string {
  return createHash("sha256").update(src).digest("hex").slice(0, 16);
}

/** 같은 게시물이 이미 저장돼 있나 — Zapier가 실패한 단계를 다시 돌리면 같은 기록이 다시 온다 */
async function storedBlob(channel: string, key: string): Promise<{ url: string } | undefined> {
  const { blobs } = await list({ prefix: `channels/${channel}/posts/${key}-`, limit: 1 });
  return blobs[0];
}

/** 이 기록이 이미 저장돼 있나 — 작업 기록에 그림만 더하러 다시 보낸 것인지 받는 라우트가 먼저 구분한다 */
export async function isStoredRecord(r: ChannelRecord): Promise<boolean> {
  return Boolean(await storedBlob(r.channel, recordKey(r)));
}

type StoreResult = {
  key: string;
  duplicate: boolean;
  images: number;
  imageFailures: number;
  video?: boolean;
  record?: StoredChannelRecord;
  incomplete?: boolean;
  /** 이미 있던 기록에 더한 그림 수 (appendImages) */
  imagesAdded?: number;
};

/**
 * 이미 저장된 작업 기록에 다시 보낸 그림을 더한다 (12/21). 문장이 같아 열쇠가 같으면 같은 기록이므로 새 기록을
 * 만들지 않고, 그 기록에 없는 그림만 뒤에 붙인다. 하나라도 못 뜨면 아무것도 더하지 않는다(allImages와 같다).
 * 기록은 새 파일로 쓰고 옛 파일을 지운다 — 같은 주소에 덮어쓰면 CDN에 옛 기록이 남는다(channel-media-repair.ts와 같다).
 * 글이 된 기록의 글 파일은 scripts/worklog-images.ts가 매시간 따라 고친다
 */
async function appendRecordImages(r: Pick<ChannelRecord, "images">, key: string, blobUrl: string): Promise<StoreResult> {
  const old = (await fetch(blobUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000) })
    .then((res) => (res.ok ? res.json() : undefined))
    .catch(() => undefined)) as StoredChannelRecord | undefined;
  if (!old?.key) return { key, duplicate: true, images: 0, imageFailures: 0, imagesAdded: 0 };
  const have = old.images ?? [];
  const seen = new Set(old.imageSources ?? []);
  const fresh = [...new Set(r.images)].filter((src) => !seen.has(sourceHash(src))).slice(0, Math.max(0, LIMITS.images - have.length));
  if (!fresh.length) return { key, duplicate: true, images: have.length, imageFailures: 0, imagesAdded: 0 };
  const copied = await Promise.all(
    fresh.map((src, i) => copyMedia(src, `channels/${old.channel}/media/${key}-${have.length + i + 1}`, IMAGE_TYPES, MAX_IMAGE_BYTES, 15_000)),
  );
  const ok = copied.filter((u): u is string => Boolean(u));
  if (ok.length < fresh.length) return { key, duplicate: true, images: ok.length, imageFailures: fresh.length - ok.length, incomplete: true, imagesAdded: 0 };
  const next: StoredChannelRecord = { ...old, images: [...have, ...ok], imageSources: [...seen, ...fresh.map(sourceHash)] };
  delete next.noImage;
  await put(`channels/${old.channel}/posts/${key}.json`, JSON.stringify(next, null, 2), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json",
  });
  await del(blobUrl).catch(() => undefined);
  return { key, duplicate: true, images: next.images.length, imageFailures: 0, imagesAdded: ok.length, record: next };
}

/** 열쇠로 가리킨 작업 기록에 그림을 더한다 — `{channel, key, images}` 요청 (lib/channel-record.ts parseImageAppend). 기록이 없으면 undefined */
export async function appendImagesByKey(channel: string, key: string, images: string[]): Promise<StoreResult | undefined> {
  const existing = await storedBlob(channel, key);
  return existing ? appendRecordImages({ images }, key, existing.url) : undefined;
}

/**
 * allImages: 그림 사본을 하나라도 못 뜨면 기록을 저장하지 않고 `incomplete`로 돌려준다 — 작업 기록(12/21).
 * 저장해 버리면 같은 문장으로 다시 보내도 같은 기록으로 보고 새 그림을 버려서, 빠진 그림을 붙일 길이 없었다.
 * 작업 기록은 같은 기록을 그림과 함께 다시 보내면 그림만 더한다(appendRecordImages)
 */
export async function storeChannelRecord(r: ChannelRecord, now = new Date(), opts: { allImages?: boolean } = {}): Promise<StoreResult> {
  const key = recordKey(r);
  const existing = await storedBlob(r.channel, key);
  if (existing) {
    if (opts.allImages && r.images.length) return appendRecordImages(r, key, existing.url);
    return { key, duplicate: true, images: 0, imageFailures: 0 };
  }

  const { images, video } = await copyRecordMedia(r, key);
  if (opts.allImages && images.length < r.images.length) {
    return { key, duplicate: false, images: images.length, imageFailures: r.images.length - images.length, incomplete: true };
  }
  const rest: ChannelRecord = { ...r };
  delete rest.video;
  const stored: StoredChannelRecord = {
    ...rest,
    images,
    // 복사하지 못한 영상 주소는 남기지 않는다 — 인스타 주소는 곧 만료되고, 화면은 우리 저장소 주소만 그린다
    ...(video ? { video } : {}),
    ...(r.video && !video ? { videoFailed: true } : {}),
    ...(opts.allImages && images.length ? { imageSources: r.images.map(sourceHash) } : {}),
    key,
    receivedAt: now.toISOString(),
    imageFailures: r.images.length - images.length,
  };
  await put(`channels/${r.channel}/posts/${key}.json`, JSON.stringify(stored, null, 2), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json",
  });
  return { key, duplicate: false, images: images.length, imageFailures: stored.imageFailures, ...(r.video ? { video: Boolean(video) } : {}), record: stored };
}
