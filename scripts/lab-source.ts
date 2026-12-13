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
 *   npx tsx scripts/lab-source.ts ready <주제> <id,id,...>
 *     랩로그는 개수가 아니라 맥락이 모이면 쓴다 (12/14). 메모를 올린 세션이 그 주제의 글이 안 된 메모(pending)를 읽고,
 *     이번 메모와 앞 메모가 한 글로 묶일 만큼 맥락이 찼으면 묶을 id를 적는다 — 같은 도구·같은 일을 두고 겪은 것이
 *     이어지거나, 하나의 발견·아쉬움을 여러 메모가 함께 말할 때. 판단은 세션이 하므로 API 비용이 없다.
 *     적은 뒤 devlog.yml `logs` 실행을 바로 띄우고(글 모델 Opus 비용), 띄우지 못하면 1시간 인식 배치가 받는다
 *   npx tsx scripts/lab-source.ts pending <주제>
 *     글이 안 된 메모·리서치를 시각 순으로 — ready를 판단할 때 읽는다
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
import { execFileSync } from "node:child_process";
import { deleteLab, listLab, LAB_PENDING, putPendingMedia, putPendingNote, putPendingResearch, putReady } from "../lib/lab-blob";
import { LAB_STATE_FILE, loadSources, pickLabWindow, type LabState } from "./lab-log";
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

function mediaName(file: string): string {
  const ext = path.extname(file).toLowerCase().replace(".jpeg", ".jpg");
  const base = path.basename(file, path.extname(file)).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "image";
  return `${base}${ext}`;
}

async function note(topic: string, file: string, image?: string) {
  const n = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  if (typeof n.text !== "string" || !n.text.trim()) throw new Error("text(다듬은 문장)가 없습니다");
  n.at = typeof n.at === "string" ? n.at : new Date().toISOString();
  n.id = typeof n.id === "string" ? n.id : `n-${stamp(new Date(String(n.at)))}-${rand()}`;
  if (image) n.image = await putPendingMedia(topic, mediaName(image), fs.readFileSync(image));
  const url = await putPendingNote(topic, n as { id: string });
  console.log(`메모 ${n.id} 올림: ${url}`);
}

async function research(topic: string, file: string) {
  const raw = fs.readFileSync(file, "utf8");
  const { data, content } = matter(raw);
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
async function windowNotes(topic: string) {
  let st: LabState | undefined;
  try {
    st = (JSON.parse(fs.readFileSync(LAB_STATE_FILE, "utf8")) as Record<string, LabState>)[topic];
  } catch {
    st = undefined;
  }
  return pickLabWindow(await loadSources(topic), st, "").picked;
}

async function pending(topic: string) {
  for (const n of await windowNotes(topic)) console.log(`${n.id} · ${n.at.slice(0, 16)} · ${n.tool ?? "-"} · ${n.text.replace(/\s+/g, " ").slice(0, 160)}`);
}

async function ready(topic: string, ids: string[]) {
  const known = new Set((await windowNotes(topic)).map((n) => n.id));
  const bad = ids.filter((i) => !known.has(i));
  if (bad.length) throw new Error(`글이 안 된 메모가 아닙니다: ${bad.join(", ")} — pending으로 확인한다`);
  if (ids.length < 2) throw new Error("한 글로 묶을 메모를 2개 이상 적는다");
  const mark = await putReady(topic, ids);
  console.log(`맥락 표시 ${topic}: 메모 ${ids.length}개`);
  // 바로 띄운다 — 막히면(권한·연결) 1시간 인식 배치가 표시를 받는다 (scripts/logs-ready.ts)
  try {
    execFileSync("gh", ["api", "-X", "POST", "repos/jessi-Kang/vibelog/actions/workflows/devlog.yml/dispatches", "-f", "ref=main", "-f", "inputs[logs]=true"], { stdio: "pipe" });
    console.log("랩로그 실행을 띄웠습니다");
  } catch {
    console.log(`실행을 바로 띄우지 못했습니다 — 1시간 안에 인식 배치가 띄웁니다 (${mark.at})`);
  }
}

async function main() {
  const [cmd, a, b, ...rest] = process.argv.slice(2);
  if (cmd === "note") {
    const i = rest.indexOf("--image");
    await note(needTopic(a), b, i >= 0 ? rest[i + 1] : undefined);
  } else if (cmd === "research") await research(needTopic(a), b);
  else if (cmd === "pending") await pending(needTopic(a));
  else if (cmd === "ready") await ready(needTopic(a), (b ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  else if (cmd === "list") for (const x of await listLab(`${LAB_PENDING}${a ? `${a}/` : ""}`)) console.log(x.pathname, x.url);
  else if (cmd === "rm") await deleteLab([a]);
  else throw new Error("쓰는 법: note|research|pending|ready|list|rm (파일 맨 위 설명)");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
