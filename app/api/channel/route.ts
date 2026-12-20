/**
 * 채널로그 받기 (POST) — GitHub 없이 운영하는 채널이 게시물을 올린 뒤 기록 한 건을 보낸다.
 * 보내는 쪽은 Zapier의 Webhooks 단계처럼 키를 가진 자동화뿐이다 (`Authorization: Bearer <CHANNEL_INGEST_KEY>`).
 *
 * 받은 기록은 글이 되기 전에 비밀 키 검사를 지난다. 끼워 넣은 지시는 여기서 막지 않는다: 프롬프트는
 * 원래 AI에게 하는 말이라 그 검사에 걸리는 것이 정상이다. 대신 글을 쓰는 쪽이 프롬프트를 지시가 아닌 인용
 * 재료로 넘기고(세션이 쓸 때도 같다), 완성된 글은 지금 데브로그와 같은 발행 전 검사를 거친다.
 */
import { timingSafeEqual } from "node:crypto";
import { ChannelRecordError, parseChannelRecord, parseImageAppend } from "@/lib/channel-record";
import { appendImagesByKey, hasBlob, isStoredRecord, storeChannelRecord } from "@/lib/channel-store";
import { fillYoutubeRecord } from "@/lib/channel-youtube";
import { checkSafety, fmtSafety } from "@/scripts/safety";
import { englishProblems, worklogProblems } from "@/lib/worklog-check";
import { isWorklogChannel, isWorklogNoImage, isWorklogType, WORKLOG_NO_IMAGE, WORKLOG_TYPES } from "@/lib/worklog";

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

  // 이미 받은 작업 기록에 그림만 더한다 — {channel, key, images} (12/21). 화면을 고친 기록이 그림 없이 들어와도
  // 문장을 다시 보내지 않고 열쇠로 그림을 붙인다. 하나라도 못 뜨면 더하지 않는다
  let append;
  try {
    append = parseImageAppend(body);
  } catch (e) {
    if (e instanceof ChannelRecordError) return json({ error: e.message }, 400);
    throw e;
  }
  if (append) {
    if (!isWorklogChannel(append.channel)) return json({ error: "그림 더하기는 작업 기록 채널(-worklog)만 받습니다" }, 422);
    if (append.rejected) return json({ error: `images에 https 주소가 아닌 값이 ${append.rejected}개 있습니다` }, 422);
    if (!append.images.length) return json({ error: "images가 비었습니다" }, 422);
    const a = await appendImagesByKey(append.channel, append.key, append.images);
    if (!a) return json({ error: "그 열쇠의 기록이 없습니다 — 보낼 때 받은 key와 channel을 확인해 주세요" }, 404);
    if (a.incomplete) return json({ error: `그림 ${a.images + a.imageFailures}장 가운데 ${a.imageFailures}장을 받지 못해 더하지 않았습니다. 주소를 확인해 다시 보내 주세요`, images: a.images, imageFailures: a.imageFailures }, 422);
    return json({ ok: true, key: a.key, duplicate: true, images: a.images, imagesAdded: a.imagesAdded ?? 0 }, 200);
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
    // 캡처는 https 주소만 사본을 뜬다 — 파일 경로나 data: 주소를 보내면 말없이 빠져 그림 없는 기록이 된다
    if (record.imagesRejected) return json({ error: `images에 https 주소가 아닌 값이 ${record.imagesRejected}개 있습니다 — 캡처를 https 주소로 올려 다시 보내 주세요` }, 422);
    // 고친 것 대부분이 화면이라 그림이 없으면 무엇이 바뀌었는지 보이지 않는다 — 그림이 없으면 까닭을 골라야 받는다 (12/21).
    // 이미 저장한 기록에는 그림을 붙일 수 없어서, 빠뜨린 채 들어오면 고칠 길이 없었다
    if (!record.images.length && !isWorklogNoImage(record.noImage)) {
      return json({ error: `images에 고치기 전·후 캡처를 넣어 주세요. 화면이 바뀌지 않은 일이면 noImage에 ${WORKLOG_NO_IMAGE.join(", ")} 가운데 하나를 넣습니다` }, 422);
    }
    // 영어 화면은 보낸 영어판을 그대로 쓴다 — 빠지면 영어 화면에 한국어가 섞인다.
    // 이미 받은 기록에 그림만 더하러 같은 문장을 다시 보낸 것이면 문장 검사를 건너뛴다 — 받을 때 지난 문장이고,
    // 그 뒤에 늘어난 검사에 걸려 그림을 붙일 수 없게 되면 안 된다 (12/21)
    const appending = record.images.length > 0 && (await isStoredRecord(record));
    const problems = appending ? [] : [...worklogProblems([record.caption, record.intent]), ...englishProblems(record)];
    if (problems.length) return json({ error: "작업 기록 문장을 고쳐 다시 보내 주세요", problems }, 422);
  }

  const safety = await checkSafety([record.title, record.caption, record.prompt, record.intent].filter(Boolean).join("\n\n"));
  if (safety.flags.includes("secret")) {
    // 무엇이 걸렸는지 종류만 — 내용은 응답에도 로그에도 남기지 않는다
    return json({ error: `받을 수 없는 내용이 있습니다 (${fmtSafety(["secret"])})` }, 422);
  }

  const worklog = isWorklogChannel(record.channel);
  const r = await storeChannelRecord(await fillYoutubeRecord(record), undefined, { allImages: worklog });
  // 작업 기록은 그림을 하나라도 못 받으면 저장하지 않는다 — 고쳐 같은 문장으로 다시 보내면 된다.
  // 이미 저장된 기록을 같은 문장과 그림으로 다시 보내면 그림만 더한다(imagesAdded) — 이때도 하나라도 못 받으면 더하지 않는다
  if (r.incomplete) {
    return json({ error: `그림 ${r.images + r.imageFailures}장 가운데 ${r.imageFailures}장을 받지 못해 저장하지 않았습니다. 주소를 확인해 다시 보내 주세요`, images: r.images, imageFailures: r.imageFailures }, 422);
  }
  // 채널로그는 여기서 띄우지 않는다 — 맥락이 묶일 때 세션이 쓴다 (scripts/channel-source.ts, 12/19).
  // 게시물 3개가 모이면 API 실행을 띄우던 때는 서로 이어지지 않는 게시물도 개수만 차면 한 글이 됐다
  return json({ ok: true, key: r.key, duplicate: r.duplicate, images: r.images, imageFailures: r.imageFailures, ...(r.imagesAdded !== undefined ? { imagesAdded: r.imagesAdded } : {}), ...(record.imagesRejected ? { imagesRejected: record.imagesRejected } : {}), ...(r.video !== undefined ? { video: r.video } : {}) }, r.duplicate ? 200 : 201);
}
