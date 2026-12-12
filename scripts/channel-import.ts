/**
 * channel-import.ts — 시험 생성(channel-sample.ts)으로 쓴 글을 그대로 실제 채널로그로 올린다.
 *
 * 첫 채널로그는 받는 주소가 생기기 전에 올린 게시물 4개로 시험 생성한 글이었고, 그 글을 다시
 * 생성하지 않고 발행하려고 만들었다 (12/12). 다시 생성하면 글이 달라지고 비용이 또 든다.
 * 하는 일은 밤 실행이 글을 쓸 때와 같다:
 *  1. 기록을 /api/channel과 같은 함수로 Blob에 저장한다 — 인스타 CDN 주소는 며칠 뒤 만료되므로
 *     그림·영상 사본을 지금 뜬다. 같은 게시물이 이미 있으면 그 기록을 쓴다 (permalink로 판별).
 *     사본이 빠진 기록은 받은 주소로 한 번 더 뜬다 (첫 실행에서 사본이 모두 실패했다).
 *  2. 글 파일의 게시물 목록을 저장한 기록(사본 주소)으로 바꿔 content/channel/<slug>/<date>.md에 쓴다.
 *  3. 처리 위치(channel-state.json)를 이 기록 뒤로 옮겨, 밤 실행이 같은 게시물로 글을 또 쓰지 않게 한다.
 * 입력은 channel-sample.ts처럼 이벤트 파일에서 읽는다 (records, post). 손으로는 파일 두 개를 인자로 준다.
 */
import fs from "node:fs";
import path from "node:path";
import { parseChannelRecord, recordKey, type StoredChannelRecord } from "../lib/channel-record";
import { copyRecordMedia, storeChannelRecord } from "../lib/channel-store";
import { writeRunSection } from "./run-log";
import { captionLine, loadRecords, STATE_FILE, updateChannels, type ChannelState } from "./channel-log";

function readInputs(): { records: unknown; post: string } {
  if (process.argv[3]) return { records: JSON.parse(fs.readFileSync(process.argv[2], "utf8")), post: fs.readFileSync(process.argv[3], "utf8") };
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  return { records: JSON.parse(String(event.inputs?.records ?? "")), post: String(event.inputs?.post ?? "") };
}

async function main(): Promise<void> {
  const { records: raw, post } = readInputs();
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("기록은 JSON 배열이어야 합니다");
  const fm = post.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw new Error("글 파일의 머리말을 읽지 못했습니다");
  const head = fm[1];
  const field = (k: string): string => JSON.parse(head.match(new RegExp(`^${k}: (.+)$`, "m"))?.[1] ?? '""');
  const slug = field("channel");
  const date = field("date");
  if (!/^[a-z0-9-]+$/.test(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("채널 이름이나 날짜가 이상합니다");
  const given: { permalink?: string; captionEn?: string }[] = JSON.parse(head.match(/^posts: (.+)$/m)?.[1] ?? "[]");

  const now = new Date();
  let existing: StoredChannelRecord[] | undefined;
  const stored: StoredChannelRecord[] = [];
  for (const r of raw) {
    const rec = parseChannelRecord({ channel: slug, ...(r as object) }, now);
    const res = await storeChannelRecord(rec, now);
    let got = res.record;
    if (got) {
      console.log(`저장 ${res.key} · 그림 ${res.images}개${res.imageFailures ? ` (실패 ${res.imageFailures})` : ""}${res.video === undefined ? "" : res.video ? " · 영상" : " · 영상 실패"}`);
    } else {
      existing ??= await loadRecords();
      got = existing.find((e) => e.channel === slug && e.key === recordKey(rec));
      if (!got) throw new Error(`이미 있다는 기록을 찾지 못했습니다: ${res.key}`);
      console.log(`이미 있음 ${res.key}`);
    }
    // 사본이 빠진 기록은 받은 주소로 한 번 더 뜬다 — 글 파일은 이 사본 주소를 쓴다.
    // Blob의 기록 자체는 고치지 않는다: 이미 글이 된 기록이라 밤 실행이 다시 읽지 않는다
    if ((rec.images.length && got.images.length < rec.images.length) || (rec.video && !got.video)) {
      const again = await copyRecordMedia(rec, got.key);
      got = { ...got, images: again.images.length >= got.images.length ? again.images : got.images, ...(again.video ? { video: again.video } : {}) };
      console.log(`다시 뜸 ${got.key} · 그림 ${got.images.length}/${rec.images.length}${rec.video ? (got.video ? " · 영상" : " · 영상 실패") : ""}`);
    }
    stored.push(got);
  }
  stored.sort((a, b) => a.postedAt.localeCompare(b.postedAt));

  const posts = stored.map((r) => {
    const en = given.find((g) => g.permalink && g.permalink === r.permalink)?.captionEn;
    return {
      postedAt: r.postedAt,
      ...(r.permalink ? { permalink: r.permalink } : {}),
      ...(r.images[0] ? { image: r.images[0] } : {}),
      ...(r.mediaType ? { type: r.mediaType } : {}),
      ...(r.video ? { video: r.video } : {}),
      ...(r.images.length > 1 ? { count: r.images.length } : {}),
      caption: captionLine(r),
      ...(en ? { captionEn: en } : {}),
    };
  });
  const text = post.replace(/^posts: .+$/m, `posts: ${JSON.stringify(posts)}`);
  const file = path.join(process.cwd(), "content", "channel", slug, `${date}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);

  const state: Record<string, ChannelState> = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
  const last = stored.reduce((m, r) => (r.receivedAt > m ? r.receivedAt : m), state[slug]?.lastReceivedAt ?? "");
  state[slug] = { lastReceivedAt: last, lastDate: date, lastRun: now.toISOString() };
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  await updateChannels(stored);
  console.log(`채널로그 ${slug}/${date} — 게시물 ${posts.length}개`);
  // 밤 실행 밖에서 올린 글도 홈 "지난 실행"의 채널로그 갈래에 남긴다 — 데브로그 줄은 그대로 둔다
  writeRunSection("channel", [
    { text: "npx tsx scripts/channel-import.ts", kind: "cmd" },
    {
      text: `channel  · ${slug}/${date} 시험 생성한 글을 게시물 ${posts.length}개와 함께 올림`,
      textEn: `channel  · ${slug}/${date} posted the sample log with ${posts.length} posts`,
    },
    { text: "publish  · content 커밋 뒤 vercel 자동 배포", textEn: "publish  · commit content, then vercel auto-deploy" },
  ]);
}

main().catch((err) => {
  console.error(`[channel-import] 실패: ${(err as Error).message.slice(0, 300)}`);
  process.exit(1);
});
