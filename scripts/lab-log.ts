/**
 * lab-log.ts — 실험실 주제의 메모로 "랩로그"를 쓴다 (12/12).
 *
 * 메모는 만든 사람이 프로젝트 채팅에 남긴 날것의 한 줄·캡처다. 그 말을 그대로 싣지 않는다 — 채팅에서
 * 메모를 받은 Claude가 쓰던 도구·하던 일 맥락을 붙여 다듬은 문장으로 `content/lab-notes/<주제>.json`에
 * 적고, 캡처는 `public/media/lab/<주제>/`에 둔다. 캡처에서 글이 가리킬 자리(marks)도 그때 사람이 보는
 * 그림으로 정해 적는다. 이 단계의 모델은 자리를 짐작하지 않는다.
 *
 * 밤 실행(run.ts)이 여기를 불러 주제마다 지난 글 뒤에 들어온 메모를 모으고, 3개 이상이면 글을 한 편
 * 쓴다 — 채널로그의 "게시물 3개"와 같은 자리다. 글 모델은 메모를 도구·하던 일로 묶어 줄기 하나를
 * 잡고, 그날 앞뒤의 데브로그 제목으로 무엇을 만들던 중이었는지 맞춘다. 줄기에 들어가지 않거나 맥락이
 * 모자란 메모는 `held`로 돌려받아 다음 글로 미룬다(처리 위치는 지나가도 미룬 메모는 state에 남긴다).
 * 미루고 남은 메모가 3개가 안 되면 그날 글을 쓰지 않는다.
 *
 * 캡처는 글 모델이 섹션·문단 자리만 고르고, 그림 크기·표시 자리는 메모에 적힌 값을 그대로 쓴다.
 */
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { plainTerms } from "../lib/term-marker";
import { isHiddenLabNote } from "../lib/visibility";
import { HEADING_RULE, parseJson, reviewReadability, rewriteAsk, type GeneratedDevlog } from "./generate";
import { CORE_TERMS_RULE, styleRulesForPrompt } from "./korean-style";
import { createMessage } from "./models";
import { plainExamples, plainWriteRules } from "./plain-meaning";
import { mergeUnclear, styleUnclear } from "./readability";
import { recentDevlogShapes, repeatWriteBlock } from "./recent-shapes";
import { checkSafety, SafetyBlockError } from "./safety";
import { fmtTally, noteUsage, takeUsage } from "./usage";

export const MIN_LAB_NOTES = 3;
const ROOT = process.cwd();
const LAB_DIR = path.join(ROOT, "content", "lab");
const NOTES_DIR = path.join(ROOT, "content", "lab-notes");
const TOPICS_FILE = path.join(ROOT, "content", "lab.json");
export const LAB_STATE_FILE = path.join(ROOT, "content", "lab-state.json");
const DEVLOG_DIR = path.join(ROOT, "content", "devlog");
const MODEL = "claude-opus-5-5";
const IMAGE_RE = /^\/media\/lab\/[a-z0-9-]+\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/;

/** content/lab-notes/<주제>.json 한 줄 — 다듬은 문장만. 날것의 메모는 레포에 들어오지 않는다 */
export interface LabNote {
  /** 메모마다 하나 — 미룬 메모를 가리킬 때 쓴다 */
  id: string;
  at: string;
  tool?: string;
  task?: string;
  text: string;
  textEn?: string;
  image?: string;
  width?: number;
  height?: number;
  /** 캡처에서 글이 가리키는 자리 (lib/post-video.ts PostMark) */
  marks?: { x: number; y: number; w: number; h: number }[];
  /** 캡처 설명 — 메모를 받을 때 적어 두면 글 모델이 그 말을 바탕으로 캡션을 쓴다 */
  imageNote?: string;
  /** 메모에 캡처가 없어 웹에서 찾아 넣은 그림의 출처 — 캡션 끝에 링크로 붙는다 (lib/post-video.ts PostCredit) */
  imageCredit?: { name: string; url?: string };
}

export interface LabState {
  lastAt?: string;
  lastDate?: string;
  daySince?: string;
  /** 지난 글에서 미룬 메모 — 처리 위치보다 앞이어도 다음 글 재료로 다시 넘긴다 */
  held?: string[];
  heldSince?: string[];
  lastRun?: string;
}

interface RunLine {
  text: string;
  textEn?: string;
  kind?: "cmd" | "ok" | "fail";
}

interface Topic {
  slug: string;
  name: string;
  nameEn?: string;
  about?: string;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function loadNotes(slug: string): LabNote[] {
  const raw = readJson<unknown[]>(path.join(NOTES_DIR, `${slug}.json`), []);
  return (Array.isArray(raw) ? raw : [])
    .filter((n): n is LabNote => Boolean(n) && typeof n === "object" && typeof (n as LabNote).id === "string" && typeof (n as LabNote).at === "string" && typeof (n as LabNote).text === "string")
    .map((n) => (n.image && !IMAGE_RE.test(n.image) ? { ...n, image: undefined } : n))
    // 관리자가 숨긴 메모는 글 재료로 쓰지 않는다 (content/visibility.json의 lnote)
    .filter((n) => !isHiddenLabNote(slug, n.id))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * 이번 밤 재료. 같은 날 다시 돌면 그날 창 전체를(daySince 뒤 + 그 전에 미뤄 둔 것), 아니면 지난 글 뒤와
 * 지난 글이 미룬 메모를 본다 — 재실행이 마지막 조각만으로 그날 글을 덮어쓰지 않게 (채널로그와 같다)
 */
export function pickLabWindow(notes: LabNote[], st: LabState | undefined, date: string): { since: string | undefined; heldBefore: string[]; picked: LabNote[] } {
  const rerun = st?.lastDate === date;
  const since = rerun ? st?.daySince : st?.lastAt;
  const heldBefore = (rerun ? st?.heldSince : st?.held) ?? [];
  const picked = notes.filter((n) => heldBefore.includes(n.id) || !since || n.at > since);
  return { since, heldBefore, picked };
}

const SYSTEM = `당신은 "vibelog"의 랩로그 작성자입니다. vibelog는 바이브 코딩 프로젝트의 제작기를 자동으로
발행하는 블로그이고, "실험실"은 프로젝트·채널 밖의 기록을 모읍니다. 그중 한 주제에 쌓인 메모 몇 개를 받아,
메모를 남긴 사람 본인의 목소리로 짧은 글을 씁니다.

## 이 글을 읽는 사람
이 블로그도, 지난 글도 모르는 사람이 이 글 한 편만 보고 들어옵니다. 다 읽고 나서 "무엇을 하다가 무엇을
알게 됐는지"를 자기 말로 한 문장에 옮길 수 있어야 성공입니다.

## 말하는 사람
메모를 남긴 Jessi 한 사람이 "저"로 말합니다. 글에 "Jessi"라는 이름을 쓰지 않습니다. 영어는 "I".

## 재료를 읽는 법
메모 하나에는 남긴 시각, 쓰던 도구, 그 도구로 하던 일, 메모 문장이 있습니다. 캡처가 붙은 메모도 있습니다.
- 메모 문장은 이미 다듬어진 사실입니다. 메모에 없는 사실(속도, 횟수, 비용, 버전, 기능 이름)을 지어내지 않습니다.
- 메모를 하나씩 나열하지 않습니다. 같은 도구·같은 일로 묶고, 그 사이에서 달라진 것·되풀이된 것 하나를
  이야기의 줄기로 잡습니다 (전에는 이랬는데 이번엔 이랬다, 같은 일을 두 도구로 해 봤다).
- "그 무렵의 데브로그"는 그때 무엇을 만들고 있었는지 알려 주는 배경입니다. 하던 일을 짚을 때만 쓰고,
  데브로그 내용을 옮겨 적지 않습니다.
- 줄기에 들어가지 않는 메모, 무엇을 하다가 남긴 것인지 재료만으로 알 수 없는 메모는 글에 넣지 않고
  "held"에 번호를 적습니다. 그 메모는 다음 글 재료로 넘어갑니다. 억지로 끼워 넣지 않습니다.

## 캡처
캡처가 붙은 메모 중 글을 이해하는 데 도움이 되는 것은 본문 문단 사이에 넣습니다. "images"에 메모 번호,
섹션(did 뭘 했나 / why 왜 / next 다음 할 것), 그 섹션의 몇 번째 문단 뒤인지(0부터), 캡션을 적습니다.
- 캡처에 표시(테두리)가 있는 메모는 그 자리를 본문이 가리키게 씁니다("아래 캡처에 표시한 버튼").
- 캡션은 한 줄(한국어 30자 안팎, 마침표 없이). 캡처를 보지 않은 사람이 무엇을 보는지 알 수 있게.
  "캡처 설명"이 있으면 그것을 바탕으로 쓰고, 없으면 메모 문장에서 그 캡처가 보여 주는 것만 씁니다.
- held에 넣은 메모의 캡처는 넣지 않습니다. 한 메모의 캡처는 한 번만.
- "웹에서 찾아 넣은 그림"은 내가 찍은 화면이 아닙니다. 본문에서 "제 화면"처럼 쓰지 않고, 캡션은 그림이
  무엇인지만 씁니다(출처는 화면이 따로 붙입니다).

## 섹션
"## 뭘 했나" — 어떤 도구로 무엇을 하다가 무엇을 봤는지. 첫 문장은 도구와 하던 일.
"## 왜" — 왜 그게 눈에 들어왔는지, 전과 무엇이 달랐는지. 재료에 이유가 없으면 짐작하지 않고
  달라진 점만 씁니다.
"## 다음 할 것" — 메모 문장에 다음에 해 볼 일이 적혀 있을 때만 그 일을 한두 문장으로. 메모에 없으면 이 섹션을
  통째로 쓰지 않습니다. 메모에 없는 계획("며칠 더 써 본 뒤에 정합니다", "메모가 더 모이면 정합니다")을 지어내지 않습니다.
영어(en)는 "## What I did", "## Why", "## Next up"(한국어에 있을 때만).

## 문장
- 한국어 존댓말. 담백하고 구체적으로. 과장·이모지·홍보 문구·느낌표 금지. 도구를 칭찬하는 말을 붙이지 않습니다.
- 소리 내어 읽어 자연스러운 입말로. 문장은 짧게, 한 문장에 정보 하나.
${CORE_TERMS_RULE}
- 비유를 쓰지 않습니다. "결국"으로 묶어 정리하지 않습니다.
- 숫자는 아라비아 숫자와 단위로("9곳").
${styleRulesForPrompt()}
${plainWriteRules()}
${plainExamples()}
- 분량은 전체 250–500자.

${HEADING_RULE}

## summary
글 목록에서 제목 바로 아래 붙는 한 문장(25–45자, …습니다 체). 제목을 다시 말하지 않고,
제목이 말하지 않은 것 하나를 씁니다.

반드시 아래 JSON 하나만 출력합니다 (코드펜스 없이):
{"title": "한국어 제목 (…했습니다 체)", "titleEn": "English title", "summary": "한국어 요약 한 문장", "summaryEn": "English summary sentence", "ko": "한국어 마크다운", "en": "English markdown", "held": [미룬 메모 번호], "images": [{"note": 메모 번호, "section": "did", "after": 0, "caption": "한국어 캡션", "captionEn": "English caption"}]}`;

interface LabImageAsk {
  note: number;
  section: "did" | "why" | "next";
  after: number;
  caption: string;
  captionEn?: string;
}

export interface GeneratedLab extends GeneratedDevlog {
  held: number[];
  images: LabImageAsk[];
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
}

/** 그 무렵(메모 첫날 사흘 전부터 오늘까지)의 데브로그 제목·요약 — 하던 일을 맞추는 배경 */
function devlogsAround(from: string, to: string): string[] {
  if (!fs.existsSync(DEVLOG_DIR)) return [];
  const start = new Date(new Date(`${from.slice(0, 10)}T00:00:00Z`).getTime() - 3 * 86_400_000).toISOString().slice(0, 10);
  const out: string[] = [];
  for (const repo of fs.readdirSync(DEVLOG_DIR)) {
    const dir = path.join(DEVLOG_DIR, repo);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      const d = f.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(f) || d < start || d > to) continue;
      const head = fs.readFileSync(path.join(dir, f), "utf8").split(/^---$/m)[1] ?? "";
      const val = (k: string) => {
        const m = head.match(new RegExp(`^${k}: (.+)$`, "m"));
        try {
          return m ? String(JSON.parse(m[1])) : "";
        } catch {
          return "";
        }
      };
      out.push(`- ${d} ${repo}: ${val("title")}${val("summary") ? ` — ${val("summary")}` : ""}`);
    }
  }
  return out.sort().slice(-20);
}

function recentLabPosts(slug: string, date: string): { date: string; title: string }[] {
  const dir = path.join(LAB_DIR, slug);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f) && f.slice(0, 10) < date)
    .sort()
    .reverse()
    .slice(0, 8)
    .map((f) => {
      const m = fs.readFileSync(path.join(dir, f), "utf8").match(/^title: (.+)$/m);
      let title = "";
      try {
        title = m ? JSON.parse(m[1]) : "";
      } catch {
        // 제목을 못 읽으면 빈 제목으로 넘긴다
      }
      return { date: f.slice(0, 10), title };
    });
}

export function buildLabPrompt(topic: Topic, notes: LabNote[], date: string, recent: { date: string; title: string }[], devlogs: string[], shapes: string[]): string {
  const parts = [`주제: ${topic.name}${topic.about ? ` — ${topic.about}` : ""}`, `날짜: ${date}`, `메모 ${notes.length}개`];
  if (recent.length) parts.push("## 이 주제의 지난 글 (최근 것부터)", ...recent.map((r) => `- ${r.date} ${r.title}`));
  if (devlogs.length) parts.push("## 그 무렵의 데브로그 (배경)", ...devlogs);
  if (shapes.length) parts.push(repeatWriteBlock(shapes, "글"));
  notes.forEach((n, i) => {
    const lines = [`## 메모 ${i + 1} — ${n.at}`];
    if (n.tool) lines.push(`쓰던 도구: ${n.tool}`);
    if (n.task) lines.push(`하던 일: ${n.task}`);
    lines.push("메모:", quote(n.text));
    if (n.image) {
      lines.push(`${n.imageCredit ? `그림: 메모가 말한 것을 웹에서 찾아 넣은 그림 (${n.imageCredit.name})` : "캡처: 있음"}${n.marks?.length ? ` (표시한 자리 ${n.marks.length}곳)` : ""}`);
      if (n.imageNote) lines.push("캡처 설명:", quote(n.imageNote));
    }
    parts.push(lines.join("\n"));
  });
  return parts.join("\n\n");
}

function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/** 모델 답에서 미룬 번호·캡처 자리를 읽는다 — 보기에 없는 번호, 캡처 없는 메모, 미룬 메모의 캡처는 버린다 */
export function parseLab(text: string, notes: LabNote[]): GeneratedLab {
  const base = parseJson(text);
  const cleaned = text.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  const raw = JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1)) as { held?: unknown; images?: unknown };
  const okNum = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= notes.length;
  const held = [...new Set((Array.isArray(raw.held) ? raw.held : []).filter(okNum))];
  const seen = new Set<number>();
  const images = (Array.isArray(raw.images) ? raw.images : [])
    .filter((x): x is LabImageAsk => Boolean(x) && typeof x === "object")
    .filter((x) => okNum(x.note) && notes[x.note - 1].image && !held.includes(x.note) && ["did", "why", "next"].includes(x.section) && typeof x.caption === "string" && x.caption.trim().length > 0)
    .filter((x) => !seen.has(x.note) && Boolean(seen.add(x.note)))
    .map((x) => ({ note: x.note, section: x.section, after: Number.isInteger(x.after) && x.after >= 0 ? x.after : 0, caption: x.caption.trim().slice(0, 80), ...(typeof x.captionEn === "string" && x.captionEn.trim() ? { captionEn: x.captionEn.trim().slice(0, 120) } : {}) }));
  return { ...base, held, images };
}

export async function writeLabPost(topic: Topic, notes: LabNote[], date: string): Promise<GeneratedLab & { reviewed: number; rewritten: boolean }> {
  const client = new Anthropic();
  const system = [{ type: "text" as const, text: SYSTEM, cache_control: { type: "ephemeral" as const } }];
  const shapes = recentDevlogShapes(date);
  const user = buildLabPrompt(topic, notes, date, recentLabPosts(topic.slug, date), devlogsAround(notes[0].at, date), shapes);
  const first = await createMessage(client, { model: MODEL, max_tokens: 16000, system, messages: [{ role: "user", content: user }] });
  noteUsage("lab", first.usage);
  const firstText = textOf(first.content);
  const draft = parseLab(firstText, notes);
  const reviewed = await reviewReadability(draft, shapes).catch(() => []);
  const unclear = mergeUnclear(reviewed, styleUnclear(`${draft.title}\n${plainTerms(draft.ko)}`));
  if (!unclear.length) return { ...draft, reviewed: 0, rewritten: false };
  try {
    const second = await createMessage(client, {
      model: MODEL,
      max_tokens: 16000,
      system,
      messages: [
        { role: "user", content: user },
        { role: "assistant", content: firstText },
        { role: "user", content: rewriteAsk(unclear) },
      ],
    });
    noteUsage("lab", second.usage);
    return { ...parseLab(textOf(second.content), notes), reviewed: unclear.length, rewritten: true };
  } catch {
    // 다시 쓰기가 깨지면 첫 원고를 낸다 — 채널로그와 같다
    return { ...draft, reviewed: unclear.length, rewritten: false };
  }
}

/** 랩로그 파일 — 글이 쓴 메모와 본문 캡처. 미룬 메모는 넣지 않는다 */
export function labPostText(slug: string, date: string, d: GeneratedLab, notes: LabNote[]): string {
  const used = notes.filter((_, i) => !d.held.includes(i + 1));
  const noteRefs = used.map((n) => ({
    // id는 메모 하나를 숨길 때 쓴다 (lib/visibility.ts lnote)
    id: n.id,
    at: n.at,
    ...(n.tool ? { tool: n.tool } : {}),
    ...(n.task ? { task: n.task } : {}),
    text: n.text,
    ...(n.textEn ? { textEn: n.textEn } : {}),
    ...(n.image ? { image: n.image } : {}),
    ...(n.image && n.imageCredit ? { imageCredit: n.imageCredit } : {}),
  }));
  const images = d.images
    .map((x) => ({ x, n: notes[x.note - 1] }))
    .filter(({ n }) => n.image && n.width && n.height)
    .map(({ x, n }) => ({
      section: x.section,
      after: x.after,
      src: n.image,
      caption: x.caption,
      ...(x.captionEn ? { captionEn: x.captionEn } : {}),
      width: n.width,
      height: n.height,
      ...(n.marks?.length ? { marks: n.marks } : {}),
      ...(n.imageCredit ? { credit: n.imageCredit } : {}),
    }));
  const fm = [
    "---",
    `title: ${JSON.stringify(d.title)}`,
    `titleEn: ${JSON.stringify(d.titleEn)}`,
    ...(d.summary ? [`summary: ${JSON.stringify(d.summary)}`] : []),
    ...(d.summaryEn ? [`summaryEn: ${JSON.stringify(d.summaryEn)}`] : []),
    `date: "${date}"`,
    `lab: ${JSON.stringify(slug)}`,
    `notes: ${JSON.stringify(noteRefs)}`,
    ...(images.length ? [`images: ${JSON.stringify(images)}`] : []),
    "---",
  ].join("\n");
  return `${fm}\n\n${d.ko.trim()}\n\n<!-- en -->\n\n${d.en.trim()}\n`;
}

function isManual(file: string): boolean {
  try {
    return /^manual: true$/m.test(fs.readFileSync(file, "utf8").split(/^---$/m)[1] ?? "");
  } catch {
    return false;
  }
}

/** 밤 실행의 랩로그 단계 — 실행 기록 줄을 runLines에 더한다. 실패해도 던지지 않는다 */
export async function runLabLogs(date: string, runLines: RunLine[]): Promise<number> {
  const topics = readJson<Topic[]>(TOPICS_FILE, []);
  const state = readJson<Record<string, LabState>>(LAB_STATE_FILE, {});
  const head = runLines.length;
  let fresh = 0;
  let written = 0;
  for (const topic of topics) {
    const notes = loadNotes(topic.slug);
    const { since, heldBefore, picked } = pickLabWindow(notes, state[topic.slug], date);
    fresh += picked.length;
    if (picked.length < MIN_LAB_NOTES) {
      if (picked.length)
        runLines.push({
          text: `skip     · ${topic.slug} 메모가 아직 ${picked.length}개 — ${MIN_LAB_NOTES}개가 모이면 랩로그를 씁니다`,
          textEn: `skip     · ${topic.slug} ${picked.length} note${picked.length === 1 ? "" : "s"} so far — a lab log comes at ${MIN_LAB_NOTES}`,
        });
      continue;
    }
    const file = path.join(LAB_DIR, topic.slug, `${date}.md`);
    if (isManual(file)) continue;
    try {
      const d = await writeLabPost(topic, picked, date);
      const usedCount = picked.length - d.held.length;
      const lastAt = picked.reduce((m, n) => (n.at > m ? n.at : m), "");
      const held = d.held.map((i) => picked[i - 1].id);
      if (usedCount < MIN_LAB_NOTES) {
        // 줄기에 들어간 메모가 모자라면 이번엔 쓰지 않는다 — 처리 위치를 옮기지 않아 다음 밤에 다시 본다
        takeUsage("lab");
        runLines.push({
          text: `skip     · ${topic.slug} 이어지는 메모가 ${usedCount}개뿐이라 랩로그를 미룹니다`,
          textEn: `skip     · ${topic.slug} only ${usedCount} notes fit one story — lab log postponed`,
        });
        continue;
      }
      const out = await checkSafety([d.title, d.titleEn, d.summary ?? "", d.summaryEn ?? "", d.ko, d.en, ...d.images.map((x) => `${x.caption}\n${x.captionEn ?? ""}`)].join("\n\n"));
      if (out.flags.length > 0) throw new SafetyBlockError("랩로그", out.flags);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, labPostText(topic.slug, date, d, picked));
      state[topic.slug] = { lastAt, lastDate: date, daySince: since, held, heldSince: heldBefore, lastRun: new Date().toISOString() };
      written++;
      const used = takeUsage("lab");
      runLines.push({
        text: `lab      · ${topic.slug}/${date} 메모 ${usedCount}개로 랩로그 (ko, en)${held.length ? ` · ${held.length}개는 다음 글로` : ""}${d.rewritten ? ` · 막힌 문장 ${d.reviewed}개 고침` : ""} · ${fmtTally(used)}`,
        textEn: `lab      · ${topic.slug}/${date} lab log from ${usedCount} notes (ko, en)${held.length ? ` · ${held.length} held for later` : ""} · ${fmtTally(used, "en")}`,
      });
    } catch (err) {
      takeUsage("lab");
      if (err instanceof SafetyBlockError) {
        runLines.push({ text: `block    · ${topic.slug}/${date} ${err.message}`, textEn: `block    · ${topic.slug}/${date} withheld by the safety check — ${err.flags.join(", ")}`, kind: "fail" });
        continue;
      }
      console.error(`[lab] ${topic.slug} 실패: ${(err as Error).message.slice(0, 200)}`);
      runLines.push({ text: `lab      · ${topic.slug} 실패`, textEn: `lab      · ${topic.slug} failed`, kind: "fail" });
    }
  }
  if (fresh > 0)
    runLines.splice(head, 0, {
      text: `collect  · 실험실 주제 ${topics.length}개, 글이 안 된 메모 ${fresh}개`,
      textEn: `collect  · ${topics.length} lab topic${topics.length === 1 ? "" : "s"}, ${fresh} note${fresh === 1 ? "" : "s"} not yet in a log`,
    });
  fs.writeFileSync(LAB_STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  return written;
}
