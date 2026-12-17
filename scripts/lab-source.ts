/**
 * lab-source.ts — 채팅에서 받은 실험실 소스(메모·리서치)를 Blob에 올린다. 메모를 받은 Claude 세션이 쓴다 (12/13).
 *
 * 공개 전 소스는 레포에 커밋하지 않는다(레포가 공개다) — 여기서 Blob에 올리면 관리자 화면에 숨김 칩과 함께 바로 보이고,
 * 밤 실행이 랩로그 재료로 읽고, 그 글이 검수를 마치고 공개될 때 scripts/lab-release.ts가 레포로 옮긴다.
 * 세션 환경에 BLOB_READ_WRITE_TOKEN이 있어야 한다.
 *
 *   npx tsx scripts/lab-source.ts note <주제> <메모.json> [--image <그림 파일>]
 *     메모.json: {tool, task, text, textEn, at?, width?, height?, marks?, imageNote?, imageCredit?} — 다듬은 문장만.
 *     id·at이 없으면 붙인다. --image를 주면 그림을 올려 image에 넣는다
 *   npx tsx scripts/lab-source.ts research <주제> <리서치.md>
 *     frontmatter images의 src가 이 파일 옆의 그림 파일이면 올려서 Blob 주소로 바꾼다. id가 없으면 붙인다
 *   npx tsx scripts/lab-source.ts post <주제> <글.json>
 *     랩로그는 메모를 받은 세션이 직접 쓴다 (12/14 — API로 쓰면 멤버십과 따로 비용이 든다). 메모를 올린 뒤 pending을 읽고,
 *     이번 메모와 앞 메모가 한 글로 묶일 맥락이 맞으면(같은 도구·같은 일을 두고 겪은 것이 이어지거나, 하나의 발견·아쉬움을
 *     여러 메모가 함께 말할 때) 그 자리에서 글을 써 올린다. 맞지 않으면 쓰지 않고 다음 메모를 기다린다. 겪은 일을 적은 메모가 2개 이상이어야 한다 — 리서치는 개수에 넣지 않는다(12/16).
 *     메모를 올릴 때 리서치할 것이 있는지도 본다 (12/14, 기준 12/15) — 셋 중 하나면 세션이 웹에서 그 메모와 관련된 사실
 *     (공식 문서·발표·보도)을 찾아 research로 올린다: ① 메모에 질문·짐작이 있다("~같은데?", "왜 이러지") — 만든 사람이 채팅에서
 *     따로 궁금해할 때도 같다 ② 메모가 겪은 기능·제한의 까닭·범위(나라·요금제·버전)·바뀐 시점을 공식 자료가 더 알려 준다
 *     ③ 메모가 짐작한 원인이 사실과 다를 수 있다. 감상만 있고 확인할 사실이 없는 메모, 공개 자료가 없는 것, 이미 올린 리서치와
 *     같은 내용, 찾아도 메모를 되풀이할 뿐인 것은 돌리지 않는다 — 리서치마다 글 재료가 되므로 형식으로 매번 돌리면 글이 얇아진다.
 *     리서치는 글 재료로 함께 묶지만 메모 개수에는 넣지 않는다 — 메모 하나와 그 리서치만으로는 쓰지 않는다. 사실만 쓰고 https 출처를 둘 이상 달며,
 *     공식 문서·발표·논문의 그림을 받아 images에 출처(credit)와 가리킬 자리(marks)를 붙여 넣는다(남의 주소를 걸지 않는다).
 *     문장은 메모·글과 같은 검수 기준(korean-writing·plain-meaning, check-korean)으로 쓰고, 겪은 일은 메모에 있는 만큼만 쓴다.
 *     랩로그는 주제마다 하루 한 편이라(주소가 주제/날짜) 같은 날 글이 이미 있으면 post가 거절한다 — 글.json을 두고 다음 날 올린다.
 *     글.json: {notes: [메모 id…], title, titleEn, summary, summaryEn, ko, en, images?: [{note, pic?, section, after, caption, captionEn}]}
 *     본문·리서치·메모에 형광펜(==구절==)을 칠할 때는 scripts/generate.ts HIGHLIGHT_RULE을 따른다 — 섹션·메모마다 많아야 하나, 없어도 된다.
 *       ko·en은 content/lab/<주제>/*.md 본문과 같은 꼴(`## 뭘 했나 | 소제목`·`## 왜 | …`, 메모에 계획이 있을 때만 `## 다음 할 것`,
 *       영어는 `## What I did | …`). 존댓말, 말하는 사람은 "저". 메모에 없는 것은 쓰지 않는다. images.note는 notes 순번(1부터),
 *       section은 did·why·next, after는 그 섹션의 문단 순번 — 크기·표시 자리는 메모에 적힌 값을 그대로 쓴다.
 *     안전 검사를 거쳐 검수 중인 글(Blob lab/review/)로 올리고 content/lab-state.json·content/run.json을 고친다 — 이 둘을 main에 커밋한다.
 *     24시간 뒤(또는 관리자가 먼저 공개하면) 인식 배치가 공개한다
 *   npx tsx scripts/lab-source.ts pending <주제>
 *     글이 안 된 메모·리서치를 시각 순으로 — 글로 묶일지 판단할 때 읽는다
 *   npx tsx scripts/lab-source.ts list [주제]
 *   npx tsx scripts/lab-source.ts rm <주소>
 *
 * id는 뜻이 없는 값으로 붙인다(n-·r-날짜-무작위) — 미룬 메모 id가 공개되는 content/lab-state.json에 적히므로
 * id에 내용을 담으면 공개 전 소스의 주제가 거기서 읽힌다.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import matter from "gray-matter";
import { deleteLab, listLab, LAB_PENDING, LAB_REVIEW, putPendingMedia, putPendingNote, putPendingResearch, putReviewLog } from "../lib/lab-blob";
import { countNotes, labPostText, LAB_STATE_FILE, loadSources, MIN_LAB_NOTES, pickLabWindow, type GeneratedLab, type LabState } from "./lab-log";
import { checkSafety } from "./safety";
import { findStyleHits } from "./korean-style";
import { findEnglishHits } from "./english-style";
import { headingsOf, postShapeHits, titlesBefore } from "./post-shape";
import { writeRunSection } from "./run-log";
import { parseResearch, RESEARCH_ID_RE } from "../lib/lab-research";
import { allLabTopics } from "../lib/lab";

const stamp = (d = new Date()) => {
  const k = new Date(d.getTime() + 9 * 3600_000).toISOString();
  return `${k.slice(0, 10).replace(/-/g, "")}-${k.slice(11, 16).replace(":", "")}`;
};
const rand = () => crypto.randomBytes(3).toString("hex");

function needTopic(t: string | undefined): string {
  if (!t || !allLabTopics().some((x) => x.slug === t)) throw new Error(`content/lab.json에 없는 주제입니다: ${t} — 새 주제는 그 파일에 한 줄 더한 뒤 올린다`);
  return t;
}

/** 한국어 문체 목록의 "강" 규칙에 걸리면 올리지 않는다 — 세션이 쓴 메모·리서치·랩로그도 밤 실행 글과 같은 검사를 거친다.
 * 12/16 랩로그 소제목 "게시물 하나를 집어 맡겼습니다"가 검사 없이 올라가 공개됐다. */
function styleGate(what: string, ...texts: (string | undefined)[]) {
  const hits = texts.flatMap((t) => (t ? [...findStyleHits(t), ...findEnglishHits(t, { quoted: true })] : [])).filter((h) => h.rule.level === "strong");
  if (hits.length)
    throw new Error(`${what} 문장이 표현 검사(한국어·영어)에 걸렸습니다 — 고쳐서 다시 올린다\n${hits.map((h) => `「${h.match}」 ${h.sentence}\n  → ${h.rule.why}`).join("\n")}`);
}

/** 제목·소제목 꼴 검사(scripts/post-shape.ts) — 랩로그는 앞선 글 제목과 견주고, 리서치는 TITLE_RULE 꼴만 본다 (12/17) */
function shapeGate(what: string, hits: ReturnType<typeof postShapeHits>) {
  if (hits.length) throw new Error(`${what} 제목·소제목이 꼴 검사에 걸렸습니다 — 고쳐서 다시 올린다\n${hits.map((h) => `「${h.match}」 ${h.sentence}\n  → ${h.rule.why}`).join("\n")}`);
}

function mediaName(file: string): string {
  const ext = path.extname(file).toLowerCase().replace(".jpeg", ".jpg");
  const base = path.basename(file, path.extname(file)).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "image";
  return `${base}${ext}`;
}

async function note(topic: string, file: string, image?: string) {
  const n = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  if (typeof n.text !== "string" || !n.text.trim()) throw new Error("text(다듬은 문장)가 없습니다");
  styleGate("메모", n.text, typeof n.textEn === "string" ? n.textEn : undefined, typeof n.imageNote === "string" ? n.imageNote : undefined);
  n.at = typeof n.at === "string" ? n.at : new Date().toISOString();
  n.id = typeof n.id === "string" ? n.id : `n-${stamp(new Date(String(n.at)))}-${rand()}`;
  if (image) n.image = await putPendingMedia(topic, mediaName(image), fs.readFileSync(image));
  const url = await putPendingNote(topic, n as { id: string });
  console.log(`메모 ${n.id} 올림: ${url}`);
}

async function research(topic: string, file: string) {
  const raw = fs.readFileSync(file, "utf8");
  const { data, content } = matter(raw);
  styleGate("리서치", String(data.title ?? ""), String(data.summary ?? ""), String(data.question ?? ""), content, typeof data.titleEn === "string" ? data.titleEn : undefined, ...(Array.isArray(data.images) ? data.images.map((x: { caption?: string }) => x?.caption) : []));
  shapeGate("리서치", postShapeHits({ title: String(data.title ?? ""), headings: headingsOf(content) }, []));
  data.at = typeof data.at === "string" ? data.at : new Date().toISOString();
  data.id = typeof data.id === "string" && RESEARCH_ID_RE.test(data.id) ? data.id : `r-${stamp(new Date(String(data.at)))}-${rand()}`;
  const images = Array.isArray(data.images) ? (data.images as Record<string, unknown>[]) : [];
  for (const img of images) {
    if (typeof img.src !== "string" || /^https:\/\//.test(img.src)) continue;
    const local = path.resolve(path.dirname(file), img.src);
    img.src = await putPendingMedia(topic, mediaName(local), fs.readFileSync(local));
  }
  const out = matter.stringify(content, data);
  const r = parseResearch(topic, out, { blob: true });
  if (!r) throw new Error("리서치 형식이 틀렸습니다 — id·at·title·summary를 확인한다");
  if (r.images.length !== images.length) throw new Error(`그림 ${images.length - r.images.length}개가 형식 검사에서 빠졌습니다 — section(s1…)·after·width·height·caption을 확인한다`);
  const url = await putPendingResearch(topic, String(data.id), out);
  console.log(`리서치 ${data.id} 올림 (그림 ${r.images.length}개): ${url}`);
}

/** 지난 글 뒤의 메모와 지난 글이 미룬 메모 */
function readState(): Record<string, LabState> {
  try {
    return JSON.parse(fs.readFileSync(LAB_STATE_FILE, "utf8")) as Record<string, LabState>;
  } catch {
    return {};
  }
}

const todayKST = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** 지난 글 뒤의 메모와 지난 글이 미룬 메모 */
async function windowOf(topic: string, date = "") {
  return pickLabWindow(await loadSources(topic), readState()[topic], date);
}

async function pending(topic: string) {
  for (const n of (await windowOf(topic)).picked) console.log(`${n.id} · ${n.at.slice(0, 16)} · ${n.tool ?? "-"} · ${n.text.replace(/\s+/g, " ").slice(0, 160)}`);
}

async function post(topic: string, file: string) {
  const draft = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<GeneratedLab> & { notes?: unknown };
  const ids = Array.isArray(draft.notes) ? draft.notes.filter((x): x is string => typeof x === "string") : [];
  for (const k of ["title", "titleEn", "summary", "summaryEn", "ko", "en"] as const)
    if (typeof draft[k] !== "string" || !String(draft[k]).trim()) throw new Error(`${k}가 비었습니다`);
  const date = todayKST();
  // 랩로그는 주제마다 하루 한 편이다(주소가 주제/날짜) — 같은 날 두 번째 글은 앞 글을 덮으므로 다음 날 올린다
  const taken = fs.existsSync(path.join("content", "lab", topic, `${date}.md`)) || (await listLab(`${LAB_REVIEW}${topic}/${date}`)).length > 0;
  if (taken) throw new Error(`${topic}/${date} 랩로그가 이미 있습니다 — 덮어쓰지 않는다. 글.json을 두고 다음 날 올린다`);
  const { since, heldBefore, picked: win } = await windowOf(topic, date);
  const byId = new Map(win.map((n) => [n.id, n] as const));
  const bad = ids.filter((i) => !byId.has(i));
  if (bad.length) throw new Error(`글이 안 된 메모가 아닙니다: ${bad.join(", ")} — pending으로 확인한다`);
  const notes = ids.map((i) => byId.get(i)!);
  // 리서치는 메모를 확인하는 재료라 개수에 넣지 않는다 — 메모 하나와 그 리서치로 쓴 Muse 글이 메모를 되풀이했다 (12/16)
  if (countNotes(notes) < MIN_LAB_NOTES) throw new Error(`겪은 일을 적은 메모가 ${MIN_LAB_NOTES}개 이상 있어야 한다 (리서치는 세지 않는다) — 다음 메모를 기다린다`);
  const images = (Array.isArray(draft.images) ? draft.images : []).filter((x) => x && Number.isInteger(x.note) && x.note >= 1 && x.note <= notes.length);
  const d = { ...(draft as GeneratedLab), held: [], images };
  styleGate("랩로그", d.title, d.summary, d.ko, d.titleEn, d.summaryEn, d.en, ...images.map((x) => x.caption));
  shapeGate("랩로그", postShapeHits({ title: d.title, titleEn: d.titleEn, headings: headingsOf(d.ko) }, titlesBefore(date), titlesBefore(date, { en: true })));
  const out = await checkSafety([d.title, d.titleEn, d.summary ?? "", d.summaryEn ?? "", d.ko, d.en, ...images.map((x) => `${x.caption}\n${x.captionEn ?? ""}`)].join("\n\n"));
  if (out.flags.length) throw new Error(`안전 검사에 걸렸습니다: ${out.flags.join(", ")} — 고쳐서 다시 올린다`);
  const url = await putReviewLog(topic, date, labPostText(topic, date, d, notes));
  // 쓰지 않은 메모는 다음 글로 넘긴다 — 처리 위치가 지나가도 잃지 않게
  const held = win.filter((n) => !ids.includes(n.id)).map((n) => n.id);
  const lastAt = notes.reduce((m, n) => (n.at > m ? n.at : m), "");
  const state = readState();
  state[topic] = { lastAt, lastDate: date, daySince: since, held, heldSince: heldBefore, lastRun: new Date().toISOString() };
  fs.writeFileSync(LAB_STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  writeRunSection("lab", [
    {
      text: `lab      · ${topic}/${date} 소스 ${notes.length}개로 랩로그 (ko, en) · 메모를 받은 세션이 씀 · 24시간 검수 뒤 공개${held.length ? ` · ${held.length}개는 다음 글로` : ""}`,
      textEn: `lab      · ${topic}/${date} lab log from ${notes.length} sources (ko, en) · written by the session that took the notes · public after a 24-hour review${held.length ? ` · ${held.length} held for later` : ""}`,
    },
  ]);
  console.log(`랩로그 ${topic}/${date} 올림 (검수 중): ${url}`);
  console.log("content/lab-state.json·content/run.json을 main에 커밋한다");
}

async function main() {
  const [cmd, a, b, ...rest] = process.argv.slice(2);
  if (cmd === "note") {
    const i = rest.indexOf("--image");
    await note(needTopic(a), b, i >= 0 ? rest[i + 1] : undefined);
  } else if (cmd === "research") await research(needTopic(a), b);
  else if (cmd === "pending") await pending(needTopic(a));
  else if (cmd === "post") await post(needTopic(a), b);
  else if (cmd === "list") for (const x of await listLab(`${LAB_PENDING}${a ? `${a}/` : ""}`)) console.log(x.pathname, x.url);
  else if (cmd === "rm") await deleteLab([a]);
  else throw new Error("쓰는 법: note|research|pending|post|list|rm (파일 맨 위 설명)");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
