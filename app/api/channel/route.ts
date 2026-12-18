/**
 * 채널로그 받기 (POST) — GitHub 없이 운영하는 채널이 게시물을 올린 뒤 기록 한 건을 보낸다.
 * 보내는 쪽은 Zapier의 Webhooks 단계처럼 키를 가진 자동화뿐이다 (`Authorization: Bearer <CHANNEL_INGEST_KEY>`).
 *
 * 받은 기록은 글이 되기 전에 비밀 키 검사를 지난다. 끼워 넣은 지시는 여기서 막지 않는다: 프롬프트는
 * 원래 AI에게 하는 말이라 그 검사에 걸리는 것이 정상이다. 대신 밤 실행이 프롬프트를 지시가 아닌 인용
 * 재료로 넘기고, 완성된 글은 지금 데브로그와 같은 발행 전 검사를 거친다.
 */
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { pendingChannelPosts } from "@/lib/channel-pending";
import { dispatch } from "@/lib/dispatch";
import { ChannelRecordError, parseChannelRecord, skipsChannelLog } from "@/lib/channel-record";
import { hasBlob, storeChannelRecord } from "@/lib/channel-store";
import { fillYoutubeRecord } from "@/lib/channel-youtube";
import { checkSafety, fmtSafety } from "@/scripts/safety";
import { englishProblems, worklogProblems } from "@/lib/worklog-check";
import { isWorklogChannel, isWorklogType, WORKLOG_TYPES } from "@/lib/worklog";

export const dynamic = "force-dynamic";
/** 릴스 영상을 Blob으로 복사하는 데 시간이 걸린다 (lib/channel-store.ts MAX_VIDEO_BYTES) */
export const maxDuration = 120;

/** 기록 한 건은 캡션 4천 자·프롬프트 2만 자를 다 채워도 글자 수로 3만 자 안팎이다 — 넉넉히 128K자 */
const MAX_BODY = 128 * 1024;

function authorized(req: Request): boolean {
  const key = process.env.CHANNEL_INGEST_KEY;
  if (!key) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${key}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  // 키가 없거나 틀리면 이유를 말하지 않는다 — 이 주소가 살아 있는지도 알려 주지 않으려는 것 (lib/dispatch.ts와 같다)
  if (!authorized(req)) {
    if (!process.env.CHANNEL_INGEST_KEY) console.warn("[channel] CHANNEL_INGEST_KEY 없음");
    return json({ error: "unauthorized" }, 401);
  }
  if (!hasBlob()) {
    console.warn("[channel] Blob 저장소 정보(BLOB_STORE_ID 또는 BLOB_READ_WRITE_TOKEN) 없음 — Vercel 프로젝트에 Blob 저장소를 연결해야 합니다");
    return json({ error: "저장소가 연결되어 있지 않습니다" }, 503);
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: "기록이 너무 큽니다 (128KB까지)" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "JSON으로 읽을 수 없습니다" }, 400);
  }

  let record;
  try {
    record = parseChannelRecord(body);
  } catch (e) {
    if (e instanceof ChannelRecordError) return json({ error: e.message }, 400);
    throw e;
  }

  // 작업 기록은 보낸 문장이 그대로 채널 페이지에 실린다 — 대화를 옮겨 적었거나 문체 검사에 걸리면 받지 않고
  // 걸린 문장과 고칠 방향을 돌려준다. 보낸 쪽이 고쳐 다시 보내면 된다 (lib/worklog-check.ts)
  if (isWorklogChannel(record.channel)) {
    // 종류는 시간 옆 뱃지가 된다 — 빠지면 그 기록만 뱃지 없이 섞이므로 받지 않는다
    if (!isWorklogType(record.type)) return json({ error: `type은 ${WORKLOG_TYPES.join(", ")} 가운데 하나여야 합니다` }, 422);
    // 영어 화면은 보낸 영어판을 그대로 쓴다 — 빠지면 영어 화면에 한국어가 섞인다
    const problems = [...worklogProblems([record.caption, record.intent]), ...englishProblems(record)];
    if (problems.length) return json({ error: "작업 기록 문장을 고쳐 다시 보내 주세요", problems }, 422);
  }

  const safety = await checkSafety([record.title, record.caption, record.prompt, record.intent].filter(Boolean).join("\n\n"));
  if (safety.flags.includes("secret")) {
    // 무엇이 걸렸는지 종류만 — 내용은 응답에도 로그에도 남기지 않는다
    return json({ error: `받을 수 없는 내용이 있습니다 (${fmtSafety(["secret"])})` }, 422);
  }

  const r = await storeChannelRecord(await fillYoutubeRecord(record));
  // 글이 되지 않은 게시물이 3개 모였으면 채널로그를 바로 쓰는 실행을 띄운다 (12/14) — 하루치 실행을
  // 기다리지 않는다. 답은 먼저 보내고 뒤에서 센다. 못 띄우면 1시간마다 도는 인식 배치가 다시 본다
  if (!r.duplicate && !skipsChannelLog(record.channel)) {
    after(async () => {
      try {
        if ((await pendingChannelPosts(record.channel)).length >= 3) await dispatch("devlog.yml", { logs: "true" });
      } catch (err) {
        console.warn("[channel] 채널로그 실행을 띄우지 못함", (err as Error).message.slice(0, 120));
      }
    });
  }
  return json({ ok: true, key: r.key, duplicate: r.duplicate, images: r.images, imageFailures: r.imageFailures, ...(r.video !== undefined ? { video: r.video } : {}) }, r.duplicate ? 200 : 201);
}
