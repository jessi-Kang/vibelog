/**
 * shorts.ts — 데브로그 한 편에 대한 쇼츠 전체 단계 오케스트레이터.
 * script → audio(ko/en) → record → render(ko/en) → upload → JSON에 URL 기록.
 *
 * 사용: npx tsx scripts/shorts.ts <repo>[/<date>] [--new-script | --script-only]
 *   기본은 저장된 대본을 그대로 쓰고 목소리부터 다시 만든다 — 목소리도 같은 문장이면
 *   저장분을 받아 쓰므로, 디자인·자막을 고친 다시 만들기는 모델·TTS 비용이 들지 않는다.
 *   --new-script면 대본부터 새로 쓴다 (밤 실행은 늘 이쪽).
 *   --script-only면 대본만 새로 쓰고 멈춘다 — 실행 요약에서 문장을 보고, 괜찮으면 같은 글을
 *   new_script 없이 다시 만들면 그 초안으로 목소리부터 만든다.
 * 필요 환경변수: ANTHROPIC_API_KEY, ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID
 * 선택: BLOB_READ_WRITE_TOKEN (없으면 업로드 생략, mp4는 로컬에만 남음)
 */
import { hideHosts, isPublicStatus, resolveHomepage } from "./homepage";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { generateArt } from "./art";
import { generateScript, getProjectMeta, takeListenCheck } from "./script";
import { generateAudio } from "./audio";
import { blobDel, blobGet, blobPut } from "./blob-cache";
import { record } from "./record";
import { findReadyAt, recordingBase } from "./recording-ready";
import { begin } from "./step-log";
import { posterAtSec, renderShort, settleStages } from "./render";
import { writeRunSection } from "./run-log";
import { makeSmall } from "./small-video";
import { hideNewShort } from "./short-review";
import {
  overflowCaptions,
  segmentsJsonPath,
  shortsDir,
  shortsJsonPath,
  timingJsonPath,
  type ShortsLine,
  type ShortsScript,
  type ShortsTiming,
  type DemoSegment,
} from "./shorts-types";

export async function upload(file: string, key: string): Promise<string | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  const { put } = await import("@vercel/blob");
  // 스트림을 넘기면 SDK가 일시 오류로 재시도할 때 이미 소진된 스트림을
  // 다시 못 읽고 "Response body ... disturbed or locked"로 죽는다.
  // 파일이 수 MB라 버퍼로 읽어 재시도를 안전하게 한다.
  const { url } = await put(key, fs.readFileSync(file), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    // 재생성이 같은 키를 덮어쓴다 — 기본 캐시(1년)면 시청자가 이전 영상을
    // 계속 본다. 엣지 캐시는 짧게 잡고, 브라우저 캐시는 URL 버전 쿼리로 깬다.
    cacheControlMaxAge: 60,
  });
  return `${url}?v=${Date.now().toString(36)}`;
}

/**
 * 대본 초안 — 새로 쓴 대본은 실행이 끝나야 커밋되므로, 뒤 단계에서 죽으면 대본도 같이
 * 사라졌다. Blob에 먼저 남겨 두고 다음 다시 만들기가 이어 쓴다. 다 끝나면 지운다.
 */
const draftPath = (repo: string, date: string) => `shorts/${repo}/${date}.draft.json`;
/** 초안을 이어 쓰는 기한 — 대본만 쓰고 검토해 목소리를 만드는 데 넉넉한 사흘 */
const DRAFT_TTL_MS = 3 * 86_400_000;

/**
 * 문장 고치기를 대본에 적용한다 — 순수 함수. 언제나 고치기 전 문장(fixBase)에 적용하므로 몇 번을 돌려도
 * 결과가 같고, 처음 적용한 뒤 fix.json을 다시 고쳐도 그대로 맞는다.
 * 고친 대본을 쇼츠 JSON에 써 두면서 fix.json을 남겨 두던 때는, 다음 다시 만들기가 이미 고친 대본에
 * 같은 번호로 한 번 더 적용했다. 문장을 나눈 곳이 있으면 번호가 밀려 뒤 문장을 엉뚱한 문장으로 덮어써,
 * 12/10 apart·portfolio 편의 마지막 두 문장이 앞 문장과 같은 글이 됐고 내레이션이 같은 말을 두 번 했다.
 */
export function applyFix(script: ShortsScript & { fixesApplied?: boolean }, raw: string): ShortsScript {
  // fixBase를 두기 전 방식(fixesApplied 표시)으로 이미 고친 대본 — 고치기 전 문장이 없으니 그대로 쓴다
  if (script.fixesApplied && !script.fixBase) return script;
  const base = script.fixBase ?? script.lines;
  const fix: { lines?: Record<string, Partial<ShortsLine>[]> } = JSON.parse(raw);
  const textKeys = ["ko", "en", "koLines", "enLines", "keywords", "keywordsEn", "stat"] as const;
  const out: ShortsLine[] = [];
  base.forEach((line, i) => {
    const repl = fix.lines?.[String(i)];
    if (!repl?.length) return void out.push(line);
    for (const r of repl) {
      const kept: ShortsLine = { ...line };
      for (const k of textKeys) delete (kept as Partial<ShortsLine>)[k];
      out.push({ ...kept, ...r } as ShortsLine);
    }
  });
  return { ...script, lines: out, fixBase: base };
}

/**
 * 대본 문장 고치기 — content/shorts/<repo>/<date>.fix.json. 대본을 검토하다 몇 문장만 고칠 때 쓴다 (12/10).
 * 초안은 Blob에만 있어 손으로 고칠 수 없고, 대본을 다시 쓰게 하면 고치지 않은 문장까지 바뀐다.
 * { "lines": { "3": [{ "ko": …, "en": …, "koLines": […], … }, …] } } — 그 번호(0부터)의 문장을 배열의
 * 문장들로 바꾼다. 번호는 고치기 전 대본(대본만 쓴 실행의 요약 표 번호에서 1을 뺀 것)을 가리킨다.
 * 둘 이상이면 문장을 나눈 것이고, 바꾼 문장은 원래 문장의 화면·그림 지정을 그대로 받는다.
 * 고친 문장의 koLines·enLines·keywords는 함께 적는다 — 안 적으면 원래 문장 것을 지운다(문장과 안 맞으므로).
 * 사람이 대본 전체를 고친 것(edited)에는 적용하지 않는다 — 그 대본의 번호가 어느 판을 가리키는지 모른다.
 */
function applyLineFixes(repo: string, date: string, script: ShortsScript): ShortsScript {
  const fixFile = path.join(process.cwd(), shortsJsonPath(repo, date).replace(/\.json$/, ".fix.json"));
  if (!fs.existsSync(fixFile)) return script;
  if (script.edited) {
    console.log(`[shorts] 손으로 고친 대본이라 문장 고치기(fix.json)는 적용하지 않습니다`);
    return script;
  }
  const raw = fs.readFileSync(fixFile, "utf8");
  const fixed = applyFix(script, raw);
  if (fixed === script) {
    console.log(`[shorts] 문장 고치기가 이미 들어간 대본입니다 — 다시 적용하지 않습니다`);
    return script;
  }
  console.log(`[shorts] 고친 문장을 반영했습니다 — 고치기 전 대본 ${fixed.fixBase?.length}문장 → ${fixed.lines.length}문장`);
  // 뒤 단계(목소리·녹화·렌더)는 쇼츠 JSON 파일을 읽으므로 고친 대본을 파일에도 쓴다
  const file = path.join(process.cwd(), shortsJsonPath(repo, date));
  const committed: ShortsScript | null = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  const out: ShortsScript = { ...fixed, media: committed?.media ?? script.media };
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  return out;
}

async function loadScript(repo: string, date: string): Promise<ShortsScript> {
  return applyLineFixes(repo, date, await loadScriptRaw(repo, date));
}

async function loadScriptRaw(repo: string, date: string): Promise<ShortsScript> {
  const file = path.join(process.cwd(), shortsJsonPath(repo, date));
  // 사람이 문장을 고쳐 커밋한 대본(edited: true)은 Blob 초안보다 앞선다 — 초안은 고치기 전 문장이다.
  // 대본을 검토하다 한두 문장만 고칠 때 대본 전체를 다시 써서 비용이 들지 않게 하려는 것이다 (12/10)
  if (fs.existsSync(file)) {
    const committed: ShortsScript & { edited?: boolean } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (committed.edited) {
      console.log(`[shorts] 고친 대본을 그대로 씁니다 — 대본을 새로 쓰지 않습니다`);
      return committed;
    }
  }
  const draft = await blobGet(draftPath(repo, date));
  const { draftAt, ...fromDraft } = draft ? (JSON.parse(draft.toString("utf8")) as ShortsScript & { draftAt?: string }) : { draftAt: undefined };
  // 오래된 초안은 버린 것으로 본다 (12/10). 대본만 써 보고 그만둔 초안이 Blob에 남아 있으면, 몇 주 뒤
  // 디자인만 고치려고 돌린 다시 만들기가 발행된 대본 대신 그 초안을 읽어 목소리까지 만들었다
  const stale = draft !== null && (!draftAt || Date.now() - Date.parse(draftAt) > DRAFT_TTL_MS);
  if (stale) {
    console.log(`[shorts] ${DRAFT_TTL_MS / 86_400_000}일이 지난 대본 초안은 버립니다 — 발행된 대본을 씁니다`);
    await blobDel(draftPath(repo, date));
  }
  if (draft && !stale) {
    // 지난번에 대본까지 쓰고 죽은 실행이 있다 — 그 대본으로 이어 간다
    const script = fromDraft as ShortsScript;
    const committed: ShortsScript | null = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : null;
    fs.writeFileSync(file, JSON.stringify({ ...script, media: committed?.media ?? script.media }, null, 2) + "\n");
    console.log(`[shorts] 끝나지 못한 지난 실행의 대본을 이어 씁니다 — 대본을 새로 쓰지 않습니다`);
    return script;
  }
  if (!fs.existsSync(file)) {
    throw new Error(`저장된 대본이 없습니다: ${shortsJsonPath(repo, date)} — 대본부터 새로 쓰려면 new_script를 켜세요`);
  }
  console.log(`[shorts] 저장된 대본을 그대로 씁니다 — 대본을 새로 쓰지 않습니다`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * 화면 녹화를 Blob에 두고 다시 쓴다 (10/18). 다시 만들기(regen)는 대본·목소리는 저장된 것을 쓰면서
 * 화면만 그날 사이트를 새로 찍어서, 9월 편을 다시 만들자 10월 글·쇼츠·실행 기록이 화면에 나왔다 —
 * 그 편이 말하는 날의 화면이 아니다. 처음 찍은 녹화를 남겨 두고, 대본이 고른 화면이 같으면 그것을
 * 받아 쓴다. 키는 문장마다 고른 화면(screen·find·shot)이다 — 대본을 새로 써서 화면이 바뀌면 새로 찍는다.
 * 녹화 길이가 모자라면(목소리 틈이 늘어 영상이 길어지면) 새로 찍는다.
 */
function recordingFile(repo: string, date: string, lang: "ko" | "en"): string {
  return path.join(process.cwd(), shortsDir(repo), lang === "ko" ? `${date}.webm` : `${date}.en.webm`);
}

async function saveRecording(script: ShortsScript, repo: string, date: string, lang: "ko" | "en", sec: number): Promise<void> {
  const base = recordingBase(script, repo, date, lang);
  const segFile = path.join(process.cwd(), segmentsJsonPath(repo, date, lang));
  const webm = recordingFile(repo, date, lang);
  // 준비 시점(readyAt)도 같이 적는다 — 정류장 시각이 이 시점부터 잰 값이라, 없으면 다시 쓸 때 렌더가 녹화를 0초부터
  // 재생해 페이지를 여는 중인 화면이 나갔다 (recording-ready.ts)
  let readyAt: number | null = null;
  try {
    readyAt = JSON.parse(fs.readFileSync(`${webm}.meta.json`, "utf8")).readyAt;
  } catch {
    // 메타가 없으면 적지 않는다
  }
  await Promise.all([
    blobPut(`${base}.webm`, fs.readFileSync(webm)),
    blobPut(`${base}.json`, JSON.stringify({ sec, readyAt, segments: fs.existsSync(segFile) ? fs.readFileSync(segFile, "utf8") : null })),
  ]);
}

async function restoreRecording(script: ShortsScript, repo: string, date: string, lang: "ko" | "en", need: number): Promise<boolean> {
  const base = recordingBase(script, repo, date, lang);
  const meta = await blobGet(`${base}.json`);
  if (!meta) return false;
  try {
    const { sec, segments, readyAt } = JSON.parse(meta.toString("utf8")) as {
      sec: number;
      segments: string | null;
      readyAt?: number | null;
    };
    if (sec < need) {
      console.log(`[shorts] 저장해 둔 화면 녹화(${lang})가 ${sec}초라 ${need}초에 모자랍니다 — 새로 찍습니다`);
      return false;
    }
    const webm = await blobGet(`${base}.webm`);
    if (!webm) return false;
    fs.mkdirSync(path.dirname(recordingFile(repo, date, lang)), { recursive: true });
    const file = recordingFile(repo, date, lang);
    fs.writeFileSync(file, webm);
    if (segments) fs.writeFileSync(path.join(process.cwd(), segmentsJsonPath(repo, date, lang)), segments);
    // 준비 시점 — 렌더가 녹화를 이만큼 건너뛰어 재생한다. 12/11 전에 저장한 녹화는 적혀 있지 않아 녹화에서 찾고,
    // 못 찾으면 새로 찍는다 (0초부터 재생하면 정류장마다 페이지를 여는 중인 화면이 나간다)
    let ready = typeof readyAt === "number" ? readyAt : null;
    if (ready == null && segments) {
      ready = findReadyAt(file, (JSON.parse(segments) as { screens: DemoSegment[] }).screens);
      if (ready != null) console.log(`[shorts] 저장해 둔 녹화(${lang})의 준비 시점을 녹화에서 찾았습니다: ${ready.toFixed(1)}초`);
    }
    if (ready == null) {
      console.log(`[shorts] 저장해 둔 녹화(${lang})의 준비 시점을 알 수 없어 새로 찍습니다`);
      return false;
    }
    fs.writeFileSync(`${file}.meta.json`, JSON.stringify({ readyAt: Number(ready.toFixed(2)) }) + "\n");
    console.log(`[shorts] 저장해 둔 화면 녹화를 씁니다 (${lang}) — 그날 찍은 화면이 그대로 나갑니다`);
    return true;
  } catch {
    return false;
  }
}

/**
 * 대본만 쓰고 멈춘다 — 목소리를 사기 전에 사람이 문장을 본다 (12/10). 다시 만들기에서 대본부터 새로
 * 쓰면 대본과 목소리·녹화·렌더가 한 실행에 묶여, 문장이 어색해도 목소리가 이미 만들어져 있었다.
 * 초안은 Blob에 두고(다음 다시 만들기가 그대로 이어 쓴다, loadScript) 문장만 실행 요약에 적는다.
 * 대본은 generateScript 안의 안전 검사를 지난 것이라 공개 로그에 적어도 된다 — 듣기 검사가 고른
 * 막힌 문장은 적지 않고 개수만 적는다 (CLAUDE.md "Actions 로그도 공개다").
 */
function writeScriptSummary(repo: string, date: string, script: ShortsScript): void {
  const listen = takeListenCheck(repo, date);
  const left = listen ? (listen.after ?? listen.before) : null;
  const rows = script.lines.map((l, i) => `| ${i + 1} | ${l.scene} | ${l.ko.replace(/\|/g, "\\|")} | ${l.en.replace(/\|/g, "\\|")} |`);
  const md = [
    `### ${repo}/${date} 대본 초안 (${script.template})`,
    "",
    `듣기 검사: ${left === null ? "결과 없음" : `남은 막힌 문장 ${left}개`} · 목소리는 아직 만들지 않았습니다`,
    "",
    "| # | 장면 | ko | en |",
    "|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
}

/**
 * 발행된 쇼츠의 커밋되는 파일들(대본 JSON·타이밍·화면 구간) — 실행 앞에 그대로 떠 두었다가, 실행이
 * 중간에 죽으면 되돌린다. 대본을 새로 쓰면 발행 JSON이 영상 주소 없이 바로 덮어써지는데, 뒤 단계가
 * 실패해도 워크플로는 content/를 커밋해서 사이트에 영상 없는 검은 카드가 떴다 (12/10, 그때는 대본만
 * 쓰는 실행만 막았다). 새 대본은 Blob 초안에 남아 있으므로 다시 돌리면 거기서 이어 간다.
 */
function publishedFiles(repo: string, date: string): string[] {
  return [
    shortsJsonPath(repo, date),
    timingJsonPath(repo, date, "ko"),
    timingJsonPath(repo, date, "en"),
    segmentsJsonPath(repo, date, "ko"),
    segmentsJsonPath(repo, date, "en"),
  ].map((f) => path.join(process.cwd(), f));
}

export async function runShorts(
  repo: string,
  date: string,
  opts: { newScript?: boolean; scriptOnly?: boolean } = {},
): Promise<void> {
  const snapshot = new Map(
    publishedFiles(repo, date).map((f) => [f, fs.existsSync(f) ? fs.readFileSync(f) : null] as const),
  );
  try {
    const before = snapshot.get(path.join(process.cwd(), shortsJsonPath(repo, date)));
    const wasPublished = Boolean(before && (JSON.parse(before.toString("utf8")) as ShortsScript).media?.ko);
    await buildShorts(repo, date, { ...opts, wasPublished });
  } catch (err) {
    for (const [f, data] of snapshot) {
      if (data) fs.writeFileSync(f, data);
      else fs.rmSync(f, { force: true });
    }
    console.warn(`[shorts] ${repo}/${date} 실패 — 발행된 대본·타이밍을 실행 전으로 되돌렸습니다`);
    throw err;
  }
}

async function buildShorts(
  repo: string,
  date: string,
  { newScript = true, scriptOnly = false, wasPublished }: { newScript?: boolean; scriptOnly?: boolean; wasPublished: boolean },
): Promise<void> {
  let script: ShortsScript;
  await begin("script");
  if (newScript) {
    console.log(`[shorts] ${repo}/${date} 대본 생성`);
    // 대본 생성은 발행된 쇼츠 JSON을 덮어쓴다. 대본만 쓰는 실행은 영상(media)이 없는 그 파일이
    // 그대로 커밋돼, 사이트 쇼츠 목록이 영상 없는 검은 카드로 바뀌었다 (12/10) — 원래 파일을 되돌린다
    const published = path.join(process.cwd(), shortsJsonPath(repo, date));
    const before = scriptOnly && fs.existsSync(published) ? fs.readFileSync(published, "utf8") : null;
    script = await generateScript(repo, date);
    await blobPut(draftPath(repo, date), JSON.stringify({ ...script, draftAt: new Date().toISOString() }));
    // 새 대본에는 지난 대본에 맞춰 둔 문장 고치기(fix.json)·사람이 고친 대본 표시(edited)가 맞지 않는다
    fs.rmSync(published.replace(/\.json$/, ".fix.json"), { force: true });
    if (scriptOnly) {
      if (before !== null) {
        const { edited: _drop, ...rest } = JSON.parse(before) as ShortsScript & { edited?: boolean };
        fs.writeFileSync(published, JSON.stringify(rest, null, 2) + "\n");
      }
      else fs.rmSync(published, { force: true });
      writeScriptSummary(repo, date, script);
      return;
    }
  } else {
    script = await loadScript(repo, date);
  }

  // 손으로 고친 문장(fix.json·edited)은 대본 검사를 거치지 않는다 — 자막이 두 줄을 넘는 문장을 알린다
  const wide = overflowCaptions(script.lines);
  if (wide.length > 0) {
    console.warn(`[shorts] 자막이 두 줄에 안 드는 문장 ${wide.length}개: ${wide.map((w) => `#${w.index} ${w.lang}`).join(", ")} — 영상에서는 두 줄씩 나눠 띄웁니다`);
  }

  // 생성 그림 — 하나를 크게 보여 줄 문장마다 (10/11, 둥근 평면 · 강조색 한 가지, 투명 배경).
  // 키가 없거나 실패하면 그 문장은 함께 고른 아이콘·모티프로 간다
  await begin("voice");
  await generateArt(repo, date);

  console.log(`[shorts] 내레이션·음악 생성`);
  await generateAudio(repo, date, ["ko", "en"]);

  // 두 언어의 무대를 녹화·렌더 전에 같이 본다 — 영어판만 걸려도 한국어 렌더에 몇 분을 쓰기 전에 멈춘다
  for (const lang of ["ko", "en"] as const) {
    settleStages(structuredClone(script), JSON.parse(fs.readFileSync(path.join(process.cwd(), timingJsonPath(repo, date, lang)), "utf8")), lang);
  }

  // live 전 사이트는 녹화하지 않는다 (10/23) — 대본도 화면을 고르지 않는다 (script.ts).
  // 지난 대본을 다시 렌더할 때도 같다: 화면을 고른 문장은 플레이스홀더로 나간다
  await begin("rec");
  const live = isPublicStatus(getProjectMeta(repo).status);
  const demoUrl = live ? script.demo.url || (await resolveHomepage(repo)) : "";
  // 캡처와 무대로 그리는 편은 녹화를 쓰지 않는다 — 녹화 화면을 고른 지난 대본만 찍는다
  const recorded = script.lines.some((l) => l.screen || l.find) || !script.lines.some((l) => l.capture || l.stage);
  if (!recorded) {
    console.log("[shorts] 녹화 화면을 쓰는 문장이 없어 녹화하지 않습니다");
  } else if (!live) {
    console.log("[shorts] 정식 공개 전 — 화면을 녹화하지 않습니다");
  } else if (demoUrl) {
    // 언어별로 따로 녹화 — 사이트를 그 언어 모드로 켜서, 영어 영상에
    // 한국어 화면이 나오지 않게 한다
    for (const lang of ["ko", "en"] as const) {
      const timing: ShortsTiming = JSON.parse(
        fs.readFileSync(
          path.join(process.cwd(), timingJsonPath(repo, date, lang)),
          "utf8",
        ),
      );
      const need = Math.ceil(timing.duration) + 2;
      if (await restoreRecording(script, repo, date, lang, need)) continue;
      console.log(`[shorts] 화면 녹화 (${lang})`);
      await record(repo, date, need, lang);
      await saveRecording(script, repo, date, lang, need);
    }
  } else {
    console.warn("[shorts] demo.url 없음 — 플레이스홀더로 렌더");
  }

  // 영상은 실행마다 새 주소에 올린다 (12/10). 같은 주소에 덮어쓰던 때는 올리는 순간 발행본이 바뀌었다 —
  // 한국어를 올린 뒤 영어가 실패하면 두 언어가 다른 대본의 영상이 됐고, 새 영상이 더 나빠도 이전 영상이
  // 남지 않아 되돌리려면 다시 만들어 비용을 또 들여야 했다. 이제 이전 영상은 Blob에 그대로 있고, JSON만 새 주소를 가리킨다.
  const stamp = Date.now().toString(36);
  const hasBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const media: Record<string, string> = {};
  for (const lang of ["ko", "en"] as const) {
    console.log(`[shorts] 렌더 (${lang})`);
    const mp4 = await renderShort(repo, date, lang);
    // 썸네일 = 훅 헤드라인이 다 켜진 순간의 프레임 (CSS 재현 대신 진짜 프레임 —
    // 훅이 언어별로 다르므로 en도 따로 뽑는다).
    // 첫 프레임은 안 된다: 콜드오픈이 있으면 타이핑이 막 시작된 빈 터미널이다.
    {
      const posterKey =
        lang === "ko" ? `${date}.${stamp}.poster.jpg` : `${date}.${stamp}.en.poster.jpg`;
      const poster = mp4.replace(/\.mp4$/, ".poster.jpg");
      try {
        const posterTiming: ShortsTiming = JSON.parse(
          fs.readFileSync(
            path.join(process.cwd(), timingJsonPath(repo, date, lang)),
            "utf8",
          ),
        );
        const posterAt = posterAtSec(script, posterTiming);
        execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", posterAt.toFixed(2), "-i", mp4, "-frames:v", "1", "-q:v", "3", poster]);
        const url = await upload(poster, `shorts/${repo}/${posterKey}`);
        if (url) media[lang === "ko" ? "poster" : "posterEn"] = url;
      } catch (err) {
        console.warn(`[shorts] 포스터 추출·업로드 실패(${lang}) — 썸네일은 CSS 폴백:`, err);
      }
    }
    if (!hasBlob) {
      console.log(`[shorts] BLOB_READ_WRITE_TOKEN 없음 — 로컬 파일만: ${mp4}`);
      continue;
    }
    // 업로드가 실패하면 실행 전체를 실패로 둔다 — 한쪽 언어만 새 영상인 채로 발행하지 않는다.
    // 발행 JSON은 runShorts가 되돌리고, 대본·목소리·녹화는 저장해 두었으니 다시 돌리면 렌더부터다
    const url = await upload(mp4, `shorts/${repo}/${date}.${stamp}.${lang}.mp4`);
    if (!url) throw new Error(`영상 업로드 결과가 비었습니다 (${lang})`);
    media[lang] = url;
    console.log(`[shorts] 업로드: ${url}`);
    // 작게 보는 화면(데스크톱 팝업)용 사본 — 실패해도 원본으로 재생된다
    try {
      const small = mp4.replace(/\.mp4$/, ".sm.mp4");
      makeSmall(mp4, small);
      const smUrl = await upload(small, `shorts/${repo}/${date}.${stamp}.${lang}.sm.mp4`);
      if (smUrl) media[`${lang}Sm`] = smUrl;
    } catch (err) {
      console.warn(`[shorts] 작은 사본 실패(${lang}) — 원본만:`, err instanceof Error ? err.message : err);
    }
  }

  // 두 언어가 다 올라간 뒤에 한 번에 바꾼다 (승인 큐·블로그 임베드가 이걸 읽는다).
  // 이전 실행의 작은 사본·썸네일이 새 영상과 섞이지 않게 media는 통째로 바꾼다
  if (Object.keys(media).length > 0) {
    const jsonPath = path.join(process.cwd(), shortsJsonPath(repo, date));
    const saved: ShortsScript = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    // 새 편은 숨긴 채 내보내고 관리자가 보고 공개한다 (short-review.ts)
    if (hideNewShort(repo, date, wasPublished)) console.log(`[shorts] ${repo}/${date} 숨김으로 내보냅니다 — 관리자 화면에서 확인한 뒤 공개`);
    saved.media = media;
    fs.writeFileSync(jsonPath, JSON.stringify(saved, null, 2) + "\n");
  }
  await blobDel(draftPath(repo, date));
}

/** 단독 실행(=재생성)일 때만 홈 "지난 실행" 패널에 기록을 남긴다 */
function writeRegenRunLog(repo: string, date: string, newScript: boolean): void {
  writeRunSection("devlog", [
    { text: `npx tsx scripts/shorts.ts ${repo}/${date}${newScript ? " --new-script" : ""}`, kind: "cmd" },
    {
      text: `shorts   · ${repo}/${date} 다시 만듦 (ko, en)${newScript ? " — 대본 새로 씀" : " — 대본 그대로"}`,
      textEn: `shorts   · ${repo}/${date} remade (ko, en)${newScript ? " — new script" : " — same script"}`,
    },
    {
      text: "publish  · content 커밋 → vercel 자동 배포",
      textEn: "publish  · commit content → vercel auto-deploy",
    },
  ]);
}

if (process.argv[1]?.endsWith("shorts.ts")) {
  // 자막 규칙·프레임 디자인처럼 영상 쪽 수정이 잦아서, 이미 발행된 글의
  // 영상을 통째로 다시 만드는 재생성 진입점을 CLI에 둔다.
  // 사용: npx tsx scripts/shorts.ts <repo>[/<date>]  (날짜 생략 = 최신 글)
  const argv = process.argv.slice(2);
  // --script-only는 대본부터 새로 쓰는 경우에만 뜻이 있다 — 대본만 쓰고 목소리 앞에서 멈춘다
  const scriptOnly = argv.includes("--script-only");
  const newScript = argv.includes("--new-script") || scriptOnly;
  const args = argv.filter((a) => !a.startsWith("--")).join("/").split("/").filter(Boolean);
  const repo = args[0];
  let date = args[1];
  if (!repo) {
    console.error("사용: npx tsx scripts/shorts.ts <repo>[/<date>]");
    process.exit(1);
  }
  if (!date) {
    const dir = path.join(process.cwd(), "content", "devlog", repo);
    const dates = fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .filter((f) => f.endsWith(".md"))
          .map((f) => f.slice(0, -3))
          .sort()
      : [];
    if (dates.length === 0) {
      console.error(`글이 없습니다: content/devlog/${repo}/`);
      process.exit(1);
    }
    date = dates[dates.length - 1];
    console.log(`[shorts] 날짜 생략 — 최신 글 사용: ${date}`);
  }
  if (!fs.existsSync(path.join(process.cwd(), "content", "devlog", repo, `${date}.md`))) {
    console.error(`글이 없습니다: content/devlog/${repo}/${date}.md`);
    process.exit(1);
  }
  runShorts(repo, date, { newScript, scriptOnly })
    .then(() => (scriptOnly ? undefined : writeRegenRunLog(repo, date, newScript)))
    .catch((err) => {
      console.error(hideHosts(err));
      process.exit(1);
    });
}
