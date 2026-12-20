/**
 * youtube-cover.ts — 유튜브 게시물의 표지 사본을 다시 뜨고, 그 사본을 채널로그 글의 게시물 칸에 적는다.
 *
 * 받는 라우트(app/api/channel)는 기록을 받는 그 자리에서 i.ytimg.com 표지를 뜬다. 올린 지 15초쯤 뒤라
 * 유튜브가 아직 표지를 만들지 않아, 12/16–17에 받은 쇼츠 9편이 모두 사본 없이 저장됐고 글 오른쪽 칸이
 * 비어 나왔다. 같은 때 쇼츠인지 묻는 주소(/shorts/<id>)도 열리지 않아 쇼츠가 "영상"으로 적혔다.
 * 표지는 올린 뒤에 바꿀 수도 있어서, 한 번 뜬 것도 원본이 바뀌었으면 다시 뜬다(원본 지문 `coverSha`).
 *
 * 쇼츠 표지는 유튜브가 세로 그림을 가로 그림(16:9·4:3) 가운데에 놓고 양옆을 흐린 그림으로 채워 준다.
 * 화면 칸은 세로라 가운데 9:16만 잘라 둔다. 큰 그림(maxresdefault)이 없으면 hqdefault를 쓴다.
 * channel-media-repair.ts가 매시간·밤 실행에서 부른다. 유튜브 공개 그림과 Blob만 쓰므로 비용이 없다.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { youtubeId } from "../lib/channel-insights";
import type { StoredChannelRecord } from "../lib/channel-record";
import { shortAnswer } from "../lib/channel-youtube";

export type YoutubeRecord = StoredChannelRecord & { coverSha?: string };

const SIZES = ["maxresdefault", "hqdefault"] as const;

async function fetchCover(id: string): Promise<Buffer | undefined> {
  for (const size of SIZES) {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/${size}.jpg`, { signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    if (!res?.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 0 && buf.length < 8 * 1024 * 1024) return buf;
  }
  return undefined;
}

/** 쇼츠 표지의 가운데 9:16만 남긴다 — sharp가 없으면 그대로 둔다 */
async function cropVertical(buf: Buffer): Promise<Buffer> {
  try {
    const sharp = (await import("sharp")).default;
    const img = sharp(buf);
    const { width = 0, height = 0 } = await img.metadata();
    const w = Math.round((height * 9) / 16);
    if (!width || !height || w >= width) return buf;
    return await img.extract({ left: Math.round((width - w) / 2), top: 0, width: w, height }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    return buf;
  }
}

/** 표지를 새로 떠야 하면 고친 기록을, 아니면 undefined */
export async function refreshCover(r: YoutubeRecord): Promise<YoutubeRecord | undefined> {
  const id = youtubeId(r.permalink);
  if (!id) return undefined;
  const src = await fetchCover(id);
  // 쇼츠인지는 유튜브에 다시 묻는다 — 쇼츠 주소가 열리면 쇼츠다. 보낸 쪽이 가로 영상을 reel로 보낸 일이 있어(12/20)
  // reel로 적힌 기록도 묻고, 묻지 못했으면 적힌 값을 그대로 둔다
  const answer = await shortAnswer(id);
  const mediaType = answer === null ? r.mediaType : answer ? "reel" : "post";
  const sha = src ? crypto.createHash("sha1").update(src).digest("hex").slice(0, 12) : undefined;
  // 형식이 바뀌면 표지도 다시 뜬다 — 쇼츠 표지는 세로로 잘라 두었다
  const coverChanged = Boolean(sha && (sha !== r.coverSha || !r.images?.length || mediaType !== r.mediaType));
  if (!coverChanged && mediaType === r.mediaType) return undefined;
  let images = r.images ?? [];
  if (coverChanged && src) {
    const out = mediaType === "reel" ? await cropVertical(src) : src;
    // 원본이나 형식이 바뀌면 주소도 바뀐다 — 같은 주소에 덮어쓰면 CDN이 옛 그림을 계속 준다 (가로 영상 표지는 -w)
    const blob = await put(`channels/${r.channel}/media/${r.key}-yt-${sha}${mediaType === "reel" ? "" : "-w"}.jpg`, out, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "image/jpeg",
    });
    images = [blob.url];
  }
  return { ...r, images, imageFailures: images.length ? 0 : r.imageFailures, ...(mediaType ? { mediaType } : {}), ...(sha && coverChanged ? { coverSha: sha } : {}) };
}

/** 기록 파일을 새로 쓰고 옛 파일을 지운다 — 같은 key라 화면은 하나로 친다 */
export async function saveRecord(oldUrl: string, next: YoutubeRecord): Promise<void> {
  await put(`channels/${next.channel}/posts/${next.key}.json`, JSON.stringify(next, null, 2), { access: "public", addRandomSuffix: true, contentType: "application/json" });
  await del(oldUrl).catch(() => undefined);
}

/**
 * 채널로그 글(content/channel/<채널>/*.md)의 게시물 칸에 기록의 표지·형식을 적는다.
 * 글은 쓸 때의 기록을 옮겨 적으므로, 기록을 고친 뒤 글도 고치지 않으면 화면이 그대로 비어 있다.
 * 고친 파일 수를 돌려준다
 */
export function patchChannelPosts(records: YoutubeRecord[], root = path.join(process.cwd(), "content", "channel")): number {
  const byLink = new Map(records.filter((r) => r.permalink).map((r) => [r.permalink as string, r]));
  let changed = 0;
  for (const slug of new Set(records.map((r) => r.channel))) {
    if (!/^[a-z0-9-]+$/.test(slug)) continue;
    const dir = path.join(root, slug);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const file = path.join(dir, f);
      const text = fs.readFileSync(file, "utf8");
      const m = text.match(/^(---\n[\s\S]*?^posts: )(.+)$/m);
      if (!m || m.index === undefined) continue;
      let posts: Record<string, unknown>[];
      try {
        posts = JSON.parse(m[2]);
      } catch {
        continue;
      }
      let dirty = false;
      for (const p of posts) {
        const r = byLink.get(String(p.permalink ?? ""));
        if (!r) continue;
        const image = r.images?.[0];
        if (image && p.image !== image) {
          p.image = image;
          dirty = true;
        }
        if (r.mediaType && p.type !== r.mediaType) {
          p.type = r.mediaType;
          dirty = true;
        }
      }
      if (!dirty) continue;
      const start = m.index + m[1].length;
      fs.writeFileSync(file, text.slice(0, start) + JSON.stringify(posts) + text.slice(start + m[2].length));
      changed++;
    }
  }
  return changed;
}
