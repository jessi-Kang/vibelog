/**
 * worklog-images.ts — 글이 된 작업 기록에 뒤늦게 더한 그림을 채널로그 글에도 적는다 (12/21).
 *
 * 작업 기록에는 받은 뒤에도 그림을 더할 수 있다 — 같은 기록을 그림과 함께 다시 보내거나 `{channel, key, images}`로
 * 보낸다(lib/channel-store.ts appendRecordImages). 그런데 채널로그 글은 쓸 때의 기록을 frontmatter `worklog`에
 * 옮겨 적으므로, Blob 기록만 고치면 이미 나간 글의 작업 기록 칸은 그대로 그림이 없다.
 * Blob의 `-worklog` 채널 기록을 읽어, 글에 적힌 같은 열쇠의 그림보다 기록의 그림이 많으면 글 쪽을 기록으로 바꾼다.
 * 매시간 인식 실행(projects.yml)이 돌리고 고친 글은 그 실행의 커밋에 담긴다. Blob만 읽으므로 비용이 없다.
 * 로그에는 개수만 찍는다 (공개 로그).
 */
import fs from "node:fs";
import path from "node:path";
import { list } from "@vercel/blob";
import type { StoredChannelRecord } from "../lib/channel-record";

/** 글의 frontmatter `worklog` 줄에서 열쇠가 같은 기록의 그림을 바꾼다. 고친 기록 수를 돌려준다 */
export function patchWorklogImages(text: string, images: Map<string, string[]>): { text: string; changed: number } {
  const m = text.match(/^(---\n[\s\S]*?^worklog: )(.+)$/m);
  if (!m || m.index === undefined) return { text, changed: 0 };
  let items: Record<string, unknown>[];
  try {
    items = JSON.parse(m[2]);
  } catch {
    return { text, changed: 0 };
  }
  if (!Array.isArray(items)) return { text, changed: 0 };
  let changed = 0;
  for (const it of items) {
    const next = images.get(String(it.key ?? ""));
    const have = Array.isArray(it.images) ? (it.images as string[]) : [];
    if (!next || next.length <= have.length) continue;
    it.images = next;
    changed++;
  }
  if (!changed) return { text, changed: 0 };
  const start = m.index + m[1].length;
  return { text: text.slice(0, start) + JSON.stringify(items) + text.slice(start + m[2].length), changed };
}

async function main(): Promise<void> {
  const images = new Map<string, string[]>();
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "channels/", cursor, limit: 1000 });
    for (const b of page.blobs) {
      if (!/^channels\/[a-z0-9-]+-worklog\/posts\/.+\.json$/.test(b.pathname)) continue;
      const r = (await fetch(b.url, { cache: "no-store", signal: AbortSignal.timeout(15_000) })
        .then((res) => (res.ok ? res.json() : undefined))
        .catch(() => undefined)) as StoredChannelRecord | undefined;
      if (r?.key && r.images?.length) images.set(r.key, r.images);
    }
    cursor = page.cursor;
  } while (cursor);

  const root = path.join(process.cwd(), "content", "channel");
  let files = 0;
  let items = 0;
  for (const slug of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const dir = path.join(root, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const file = path.join(dir, f);
      const out = patchWorklogImages(fs.readFileSync(file, "utf8"), images);
      if (!out.changed) continue;
      fs.writeFileSync(file, out.text);
      files++;
      items += out.changed;
    }
  }
  console.log(`worklog-images · 그림을 더한 작업 기록 ${items}개 (글 ${files}편)`);
}

if (process.argv[1]?.endsWith("worklog-images.ts")) {
  main().catch((e) => {
    // 실패해도 다른 단계는 계속한다
    console.log(`worklog-images · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
  });
}
