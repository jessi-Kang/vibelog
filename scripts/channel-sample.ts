/**
 * channel-sample.ts — 게시물 기록 몇 개로 채널 로그 글을 시험 삼아 한 편 써 본다. 발행하지 않는다.
 *
 * 첫 채널 로그가 나가기 전에, 밤 실행과 같은 지시문·읽기 검사·번역·안전 검사로 어떤 글이 나오는지
 * 보려고 만들었다 (12/12). 글 파일은 `sample/`에만 쓰고 커밋하지 않는다 — channel-sample.yml이
 * 아티팩트로 올린다. 처리 위치(channel-state.json)와 채널 목록(channels.json)도 건드리지 않는다.
 *
 * 기록은 /api/channel이 받는 것과 같은 JSON 배열이다. Actions에서는 실행 입력을 환경변수로 넘기지
 * 않고 이벤트 파일(GITHUB_EVENT_PATH)에서 읽는다 — 단계 env는 로그 머리에 그대로 찍히고, 이 레포의
 * 로그는 공개다. 손으로 돌릴 때는 파일 경로를 인자로 준다: npx tsx scripts/channel-sample.ts records.json
 */
import fs from "node:fs";
import path from "node:path";
import { parseChannelRecord, recordKey, type StoredChannelRecord } from "../lib/channel-record";
import { captionLine, channelPostText, translateChannelLines, writeChannelPost } from "./channel-log";
import { checkSafety } from "./safety";
import { fmtTally, takeUsage } from "./usage";

function readInput(): unknown {
  const file = process.argv[2];
  if (file) return JSON.parse(fs.readFileSync(file, "utf8"));
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  return JSON.parse(String(event.inputs?.records ?? ""));
}

function kstDate(iso: string): string {
  return new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

function summary(text: string): void {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function main(): Promise<void> {
  const raw = readInput();
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("기록은 JSON 배열이어야 합니다");
  const now = new Date();
  const records: StoredChannelRecord[] = raw
    .map((r) => parseChannelRecord({ channel: "jessi-studynote", platform: "instagram", ...(r as object) }, now))
    .map((r) => ({ ...r, key: recordKey(r), receivedAt: now.toISOString(), imageFailures: 0 }))
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const slug = records[0].channel;
  const platform = records[0].platform;
  const name = records.at(-1)!.name ?? slug;
  const date = kstDate(records.at(-1)!.postedAt);

  const d = await writeChannelPost(name, platform, records, date, []);
  const captionsEn = await translateChannelLines(records.map(captionLine), "caption");
  const used = takeUsage("channel");
  const out = await checkSafety([d.title, d.titleEn, d.summary ?? "", d.summaryEn ?? "", d.ko, d.en, ...captionsEn].join("\n\n"));
  if (out.flags.length > 0) {
    // 걸린 원고는 로그에 적지 않는다 — 종류만 남긴다
    summary(`안전 검사에 걸려 글을 내지 않습니다: ${out.flags.join(", ")}`);
    process.exitCode = 1;
    return;
  }

  const file = path.join(process.cwd(), "sample", slug, `${date}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = channelPostText(slug, date, name, platform, d, records, captionsEn);
  fs.writeFileSync(file, text);
  summary(`## 채널 로그 시험 생성 — ${slug}/${date} (발행 안 함)\n`);
  summary(`게시물 ${records.length}개 · ${d.rewritten ? `막힌 문장 ${d.reviewed}개를 고쳐 다시 씀` : "다시 쓰기 없음"} · ${fmtTally(used)}\n`);
  summary("```markdown\n" + text + "\n```");
}

main().catch((err) => {
  console.error(`[channel-sample] 실패: ${(err as Error).message.slice(0, 300)}`);
  process.exit(1);
});
