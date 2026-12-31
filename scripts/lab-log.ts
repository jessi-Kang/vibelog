/**
 * lab-log.ts — 실험실 주제의 메모로 "랩로그"를 쓴다 (12/12).
 *
 * 메모는 만든 사람이 프로젝트 채팅에 남긴 날것의 한 줄·캡처다. 그 말을 그대로 싣지 않는다 — 채팅에서
 * 메모를 받은 Claude가 쓰던 도구·하던 일 맥락을 붙여 다듬은 문장으로 `content/lab-notes/<주제>.json`에
 * 적고, 캡처는 `public/media/lab/<주제>/`에 둔다. 캡처에서 글이 가리킬 자리(marks)도 그때 사람이 보는
 * 그림으로 정해 적는다. 이 단계의 모델은 자리를 짐작하지 않는다.
 *
 * (12/14 전) 밤 실행(run.ts)이 여기를 불러 주제마다 지난 글 뒤에 들어온 메모를 모으고, 3개 이상이면 글을 한 편
 * 쓴다 — 채널로그의 "게시물 3개"와 같은 자리다. 글 모델은 메모를 도구·하던 일로 묶어 줄기 하나를
 * 잡고, 그날 앞뒤의 데브로그 제목으로 무엇을 만들던 중이었는지 맞춘다. 줄기에 들어가지 않거나 맥락이
 * 모자란 메모는 `held`로 돌려받아 다음 글로 미룬다(처리 위치는 지나가도 미룬 메모는 state에 남긴다).
 * 미루고 남은 메모가 2개가 안 되면 그날 글을 쓰지 않는다.
 *
 * 12/14부터 이 모델 호출은 손으로 띄운 `lab` 입력에서만 쓴다 — 평소 랩로그는 메모를 받은 세션이 앞 메모와
 * 한 글로 묶일 맥락이 맞으면 그 자리에서 직접 써서 올린다 (scripts/lab-source.ts post, API 비용 없음).
 * 글 꼴(labPostText)·검수·공개 흐름은 같다.
 *
 * 캡처는 글 모델이 섹션·문단 자리만 고르고, 그림 크기·표시 자리는 메모에 적힌 값을 그대로 쓴다.
 *
 * 12/13부터 공개 전 메모·리서치는 Blob에 있고(lib/lab-blob.ts), 쓴 글도 레포가 아니라 Blob에 24시간 둔다(검수).
 * 공개는 scripts/lab-release.ts가 한다 — 글과 글이 쓴 소스를 그때 레포로 옮긴다.
 */
import { publishedAt } from "./published-at";
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { plainTerms } from "../lib/term-marker";
import { isHiddenLabNote } from "../lib/visibility";
import { loadResearch, parseResearch, type LabResearch } from "../lib/lab-research";
import { putReviewLog, readPending } from "../lib/lab-blob";
import { hasBlob } from "../lib/channel-store";
import { isBlobMedia } from "../lib/post-video";
import { HEADING_RULE, HIGHLIGHT_RULE, TITLE_RULE, parseJson, reviewReadability, rewriteAsk, type GeneratedDevlog } from "./generate";
import { CORE_TERMS_RULE, styleRulesForPrompt } from "./korean-style";
import { englishRulesForPrompt } from "./english-style";
import { createMessage } from "./models";
import { plainExamples, plainWriteRules } from "./plain-meaning";
import { mergeUnclear, styleUnclear } from "./readability";
import { recentDevlogShapes, repeatWriteBlock } from "./recent-shapes";
import { titleWriteBlock } from "./post-shape";
import { withGreeting } from "./greeting";
import { linkBlock, POST_LINK_RULE } from "./post-links";
import { checkSafety, SafetyBlockError } from "./safety";
import { publishHits } from "./style-hold";
import { fmtTally, noteUsage, takeUsage } from "./usage";
import { headingProblems, openingProblems, CAPTION_FLAVOR_RULE, FLAVOR_RULE, STRUCTURE_RULE } from "./flavor-rule";

/** 한 글에 들어갈 소스의 최소 — 쓸지 말지는 개수가 아니라 맥락으로 정한다 (12/14, scripts/lab-source.ts post) */
export const MIN_LAB_NOTES = 2;

/**
 * 글을 쓸 만큼 모였나 셀 때는 겪은 일을 적은 메모만 센다 — 리서치는 메모를 확인하는 재료라 겪은 일을 늘리지 않는다.
 * 리서치도 개수에 넣던 때(12/15) 메모 하나와 그 메모로 찾은 리서치만으로 Muse 랩로그가 나가 메모를 되풀이한 글이 됐다
 */
export function countNotes(sources: LabNote[]): number {
  return sources.filter((n) => !n.research).length;
}
/** 랩로그 검수 기간 — 발행 뒤 이만큼 관리자에게만 보인다 (12/13) */
export const REVIEW_MS = 24 * 3600_000;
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
  /** 리서치(content/lab-research/<주제>/)를 메모와 같은 재료로 넘길 때 — text에는 요약이 들어간다 (12/13) */
  research?: { title: string; titleEn?: string; excerpt: string };
  /** 리서치 본문의 그림 — 글 모델이 "pic" 번호로 골라 본문에 넣는다. 표시 자리(marks)는 리서치를 쓸 때 정한 것 그대로 */
  pics?: LabPic[];
}

export interface LabPic {
  src: string;
  width: number;
  height: number;
  caption: string;
  marks?: { x: number; y: number; w: number; h: number }[];
  credit?: { name: string; url?: string };
}

/** 이 사이트 그림이거나, 공개 전 소스의 Blob 그림 (lib/lab-blob.ts) */
const okImage = (v: unknown): v is string => typeof v === "string" && (IMAGE_RE.test(v) || isBlobMedia(v));

/** 리서치 본문을 글 재료로 넘길 만큼만 — 소제목·문단을 그대로, 앞에서 이만큼 */
const RESEARCH_EXCERPT = 2500;

function researchSource(r: LabResearch): LabNote {
  return {
    id: r.id,
    at: r.at,
    ...(r.tool ? { tool: r.tool } : {}),
    text: r.summary,
    ...(r.summaryEn ? { textEn: r.summaryEn } : {}),
    research: { title: r.title, ...(r.titleEn ? { titleEn: r.titleEn } : {}), excerpt: r.body.slice(0, RESEARCH_EXCERPT) },
    ...(r.images.length
      ? {
          pics: r.images.map((v) => ({
            src: v.src,
            width: v.width,
            height: v.height,
            caption: v.caption,
            ...(v.marks?.length ? { marks: v.marks.map(({ x, y, w, h }) => ({ x, y, w, h })) } : {}),
            ...(v.credit ? { credit: v.credit } : {}),
          })),
        }
      : {}),
  };
}

/** 공개 전 소스 — 채팅에서 받은 메모·리서치는 Blob에 있다 (lib/lab-blob.ts, 12/13) */
async function blobSources(slug: string): Promise<LabNote[]> {
  if (!hasBlob()) return [];
  const out: LabNote[] = [];
  for (const x of await readPending(slug)) {
    try {
      if (x.kind === "note") {
        const n = JSON.parse(x.text) as LabNote;
        if (typeof n?.id !== "string" || typeof n.at !== "string" || typeof n.text !== "string") continue;
        out.push(n.image && !okImage(n.image) ? { ...n, image: undefined } : n);
      } else {
        const r = parseResearch(slug, x.text, { blob: true });
        if (r) out.push(researchSource(r));
      }
    } catch {
      // 깨진 파일은 건너뛴다
    }
  }
  return out.filter((n) => !isHiddenLabNote(slug, n.id));
}

/**
 * 이번 밤 재료 전부 — 메모와 리서치를 남긴 순서로. 리서치는 재료로 함께 넘기지만 글을 쓸 개수에는 넣지 않는다 (countNotes).
 * 레포에 있는 것(이미 공개된 소스와 12/13 전에 적은 미룬 메모)과 Blob의 공개 전 소스를 합친다
 */
export async function loadSources(slug: string): Promise<LabNote[]> {
  const repo = [...loadNotes(slug), ...loadResearch(slug).map(researchSource)];
  const blob = await blobSources(slug);
  const ids = new Set(repo.map((n) => n.id));
  return [...repo, ...blob.filter((n) => !ids.has(n.id))].sort((a, b) => a.at.localeCompare(b.at));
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
    .map((n) => (n.image && !okImage(n.image) ? { ...n, image: undefined } : n))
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

## 리서치
"(리서치)"가 붙은 재료는 메모를 남긴 사람이 정리 안 된 생각을 남기고, 그것을 웹에서 찾아본 글입니다. 제목·요약·본문 발췌가 있습니다.
- 리서치에 적힌 사실은 "찾아보니"처럼 찾아본 것으로 씁니다. 제가 직접 겪은 것처럼 쓰지 않습니다.
- 리서치 본문에 없는 숫자·사실을 더하지 않습니다. 출처 이름은 쓰지 않습니다(리서치 페이지가 따로 보여 줍니다).
- 메모와 리서치가 같은 이야기를 하면 메모(겪은 일)를 줄기로, 리서치를 그 이유나 배경으로 씁니다.

## 캡처
캡처가 붙은 메모 중 글을 이해하는 데 도움이 되는 것은 본문 문단 사이에 넣습니다. "images"에 메모 번호,
섹션(did 뭘 했나 / why 왜 / next 다음 할 것), 그 섹션의 몇 번째 문단 뒤인지(0부터), 캡션을 적습니다.
- 캡처에 표시(테두리)가 있는 메모는 그 자리를 본문이 가리키게 씁니다("아래 캡처에 표시한 버튼").
- 캡션은 한 줄(한국어 35자 안팎, 마침표 없이). 캡처를 보지 않은 사람이 무엇을 보는지 알 수 있게. 말맛은 아래 "그림 설명의 말맛"을 따릅니다.
  "캡처 설명"이 있으면 그것을 바탕으로 쓰고, 없으면 메모 문장에서 그 캡처가 보여 주는 것만 씁니다.
- held에 넣은 메모의 캡처는 넣지 않습니다. 한 메모의 캡처는 한 번만.
- 리서치의 그림은 "pic"에 그 리서치의 그림 번호를 함께 적어 고릅니다. 한 리서치에서 그림 여럿을 고를 수 있습니다.
  그 그림에 표시가 있으면 본문이 그 자리를 가리키게 씁니다.
- "웹에서 찾아 넣은 그림"은 내가 찍은 화면이 아닙니다. 본문에서 "제 화면"처럼 쓰지 않고, 캡션은 그림이
  무엇인지만 씁니다(출처는 화면이 따로 붙입니다).

${CAPTION_FLAVOR_RULE}

## 섹션
"## 뭘 했나" — 어떤 도구로 무엇을 하다가 무엇을 봤는지. 도구와 하던 일은 이 글의 첫 문단에서 알 수 있게 합니다.
"## 왜" — 왜 그게 눈에 들어왔는지, 전과 무엇이 달랐는지 — 전에는 어땠고 이번에는 무엇이 나아졌거나 나빠졌는지 비교해 씁니다. 재료에 이유가 없으면 짐작하지 않고
  달라진 점만 씁니다.
"## 다음 할 것" — 메모 문장에 다음에 해 볼 일이 적혀 있을 때만 그 일을 한두 문장으로. 메모에 없으면 이 섹션을
  통째로 쓰지 않습니다. 메모에 없는 계획("며칠 더 써 본 뒤에 정합니다", "메모가 더 모이면 정합니다")을 지어내지 않습니다.
영어(en)는 "## What I did", "## Why", "## Next up"(한국어에 있을 때만).

## 문장
- 한국어 존댓말("~습니다"를 바탕으로 이유를 덧붙이는 문장에 해요체를 씁니다 — 아래 "말투"). 구체적으로. 과장·이모지·홍보 문구·느낌표 금지. 도구를 칭찬하는 말을 붙이지 않습니다.
- 소리 내어 읽어 자연스러운 입말로. 이유와 결과처럼 붙은 일은 길어도 한 문장에 잇고, 서로 다른 일은 문장을 나눕니다.
  앞 문장에 덧붙이거나(그리고·또), 맞대거나(반면·그와 달리), 이유·결과로 이어지는(그래서·~했는데)
  문장은 그 관계를 이음말로 드러냅니다. 같은 꼴 문장을 이음말 없이 나란히 쓰면 글이 끊겨 읽힙니다.
${CORE_TERMS_RULE}
- 비유를 쓰지 않습니다. "결국"으로 묶어 정리하지 않습니다. 여러 방법을 해 본 뒤 정한 것을 말할 때("결국 ~기로 했습니다")는 씁니다.
- 숫자는 아라비아 숫자와 단위로("9곳").
${styleRulesForPrompt()}

영어판(en·titleEn·summaryEn)에서 쓰지 않는 말 — 한국어와 같은 이유로 AI 티가 납니다:
${englishRulesForPrompt()}
${plainWriteRules()}
${plainExamples()}
- 분량은 전체 250–500자.

${TITLE_RULE}

${HEADING_RULE}

${HIGHLIGHT_RULE}

${POST_LINK_RULE}

${STRUCTURE_RULE}
랩로그의 섹션은 "## 뭘 했나", "## 왜", "## 다음 할 것" 셋입니다.

${FLAVOR_RULE}

## summary
글 목록에서 제목 바로 아래 붙는 한 문장(25–45자, "~습니다"나 해요체). 제목을 다시 말하지 않고,
제목이 말하지 않은 것 하나를 씁니다. 용어 설명은 넣지 않습니다 — [[용어|설명]] 표시도, 괄호로 푼 설명도 쓰지 않습니다. 어려운 용어의 설명은 본문에 답니다.

반드시 아래 JSON 하나만 출력합니다 (코드펜스 없이):
{"title": "한국어 제목 (…했습니다 체)", "titleEn": "English title", "summary": "한국어 요약 한 문장", "summaryEn": "English summary sentence", "ko": "한국어 마크다운", "en": "English markdown", "held": [미룬 메모 번호], "images": [{"note": 메모 번호, "pic": 리서치 그림 번호(리서치일 때만), "section": "did", "after": 0, "caption": "한국어 캡션", "captionEn": "English caption"}]}`;

interface LabImageAsk {
  note: number;
  /** 리서치의 그림 번호 (1부터) */
  pic?: number;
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
  const titles = titleWriteBlock(date);
  if (titles) parts.push(titles);
  const links = linkBlock(date, topic.slug);
  if (links) parts.push(links);
  notes.forEach((n, i) => {
    if (n.research) {
      const lines = [`## 메모 ${i + 1} (리서치) — ${n.at}`, `제목: ${n.research.title}`];
      if (n.tool) lines.push(`쓰던 도구: ${n.tool}`);
      lines.push("요약:", quote(n.text), "본문 발췌:", quote(n.research.excerpt));
      (n.pics ?? []).forEach((p, k) => lines.push(`그림 ${k + 1}: ${p.credit ? `웹에서 찾아 넣은 그림 (${p.credit.name})` : "캡처"} — ${p.caption}${p.marks?.length ? ` (표시한 자리 ${p.marks.length}곳)` : ""}`));
      parts.push(lines.join("\n"));
      return;
    }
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
  const seen = new Set<string>();
  const hasPic = (x: LabImageAsk) => {
    const n = notes[x.note - 1];
    if (n.research) return Number.isInteger(x.pic) && x.pic! >= 1 && x.pic! <= (n.pics?.length ?? 0);
    return Boolean(n.image);
  };
  const images = (Array.isArray(raw.images) ? raw.images : [])
    .filter((x): x is LabImageAsk => Boolean(x) && typeof x === "object")
    .filter((x) => okNum(x.note) && hasPic(x) && !held.includes(x.note) && ["did", "why", "next"].includes(x.section) && typeof x.caption === "string" && x.caption.trim().length > 0)
    .filter((x) => !seen.has(`${x.note}/${x.pic ?? 0}`) && Boolean(seen.add(`${x.note}/${x.pic ?? 0}`)))
    .map((x) => ({
      note: x.note,
      ...(notes[x.note - 1].research ? { pic: x.pic } : {}),
      section: x.section,
      after: Number.isInteger(x.after) && x.after >= 0 ? x.after : 0,
      caption: x.caption.trim().slice(0, 80),
      ...(typeof x.captionEn === "string" && x.captionEn.trim() ? { captionEn: x.captionEn.trim().slice(0, 120) } : {}),
    }));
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
  // 소제목과 본문이 같은 말을 두 번 하는 곳도 같은 한 번의 다시 쓰기에서 고친다 (12/30)
  const reviewed = [...headingProblems(draft.ko), ...openingProblems(draft.ko), ...(await reviewReadability(draft, shapes).catch(() => []))];
  const unclear = mergeUnclear(reviewed, styleUnclear(`${draft.title}\n${draft.summary ?? ""}\n${plainTerms(draft.ko)}`));
  // 표현 목록에만 걸린 글은 모델로 다시 쓰지 않는다 — 다시 쓰기는 Opus 비용이 든다. 걸린 채로 두면
  // run.ts가 글을 숨긴 채 쓰고 세션이 고쳐 공개한다(scripts/style-hold.ts). 다른 이유로 다시 쓸 때는 같이 고친다
  if (!reviewed.length) return { ...draft, reviewed: 0, rewritten: false };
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
export function labPostText(slug: string, date: string, d: GeneratedLab, notes: LabNote[], reviewUntil = new Date(Date.now() + REVIEW_MS).toISOString()): string {
  const used = notes.filter((_, i) => !d.held.includes(i + 1));
  const researchRefs = used
    .filter((n) => n.research)
    .map((n) => ({ id: n.id, at: n.at, title: n.research!.title, ...(n.research!.titleEn ? { titleEn: n.research!.titleEn } : {}) }));
  const noteRefs = used.filter((n) => !n.research).map((n) => ({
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
  // 메모의 캡처, 또는 리서치가 고른 그림 — 크기·표시 자리·출처는 소스에 적힌 값 그대로
  const images = d.images
    .map((x) => {
      const n = notes[x.note - 1];
      const p = x.pic ? n.pics?.[x.pic - 1] : undefined;
      const pic = p ?? (n.image ? { src: n.image, width: n.width, height: n.height, marks: n.marks, credit: n.imageCredit } : undefined);
      return { x, pic };
    })
    .filter(({ pic }) => pic?.src && pic.width && pic.height)
    .map(({ x, pic }) => ({
      section: x.section,
      after: x.after,
      src: pic!.src,
      caption: x.caption,
      ...(x.captionEn ? { captionEn: x.captionEn } : {}),
      width: pic!.width,
      height: pic!.height,
      ...(pic!.marks?.length ? { marks: pic!.marks } : {}),
      ...(pic!.credit ? { credit: pic!.credit } : {}),
    }));
  const fm = [
    "---",
    `title: ${JSON.stringify(d.title)}`,
    `titleEn: ${JSON.stringify(d.titleEn)}`,
    ...(d.summary ? [`summary: ${JSON.stringify(d.summary)}`] : []),
    ...(d.summaryEn ? [`summaryEn: ${JSON.stringify(d.summaryEn)}`] : []),
    `date: "${date}"`,
    `publishedAt: "${publishedAt(path.join(LAB_DIR, slug, `${date}.md`))}"`,
    `lab: ${JSON.stringify(slug)}`,
    `notes: ${JSON.stringify(noteRefs)}`,
    ...(researchRefs.length ? [`research: ${JSON.stringify(researchRefs)}`] : []),
    // 발행 뒤 24시간은 관리자만 본다 — 인식 배치가 이 시각이 지나면 줄을 지워 공개한다 (scripts/lab-release.ts)
    `reviewUntil: ${JSON.stringify(reviewUntil)}`,
    ...(images.length ? [`images: ${JSON.stringify(images)}`] : []),
    "---",
  ].join("\n");
  // 인사를 나누는 날이면 글 끝에 그날 인사를 붙인다 (scripts/greeting.ts)
  const body = withGreeting(d, date, slug);
  return `${fm}\n\n${body.ko.trim()}\n\n<!-- en -->\n\n${body.en.trim()}\n`;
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
    const notes = await loadSources(topic.slug);
    const { since, heldBefore, picked } = pickLabWindow(notes, state[topic.slug], date);
    fresh += picked.length;
    const noteCount = countNotes(picked);
    if (noteCount < MIN_LAB_NOTES) {
      if (picked.length)
        runLines.push({
          text: `skip     · ${topic.slug} 메모가 아직 ${noteCount}개 — ${MIN_LAB_NOTES}개가 모이면 랩로그를 씁니다`,
          textEn: `skip     · ${topic.slug} ${noteCount} note${noteCount === 1 ? "" : "s"} so far — a lab log comes at ${MIN_LAB_NOTES}`,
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
      if (countNotes(picked.filter((_, i) => !d.held.includes(i + 1))) < MIN_LAB_NOTES) {
        // 줄기에 들어간 메모가 모자라면 이번엔 쓰지 않는다 — 처리 위치를 옮기지 않아 다음 밤에 다시 본다
        takeUsage("lab");
        runLines.push({
          text: `skip     · ${topic.slug} 한 이야기로 이어지는 메모가 ${MIN_LAB_NOTES}개가 안 되어 랩로그를 미룹니다`,
          textEn: `skip     · ${topic.slug} fewer than ${MIN_LAB_NOTES} notes fit one story — lab log postponed`,
        });
        continue;
      }
      const out = await checkSafety([d.title, d.titleEn, d.summary ?? "", d.summaryEn ?? "", d.ko, d.en, ...d.images.map((x) => `${x.caption}\n${x.captionEn ?? ""}`)].join("\n\n"));
      if (out.flags.length > 0) throw new SafetyBlockError("랩로그", out.flags);
      // 표현 검사("강")에 걸린 랩로그는 올리지 않는다 — 다시 쓰기에 비용을 들이지 않고, 메모는 다음 글에 그대로 남는다
      const styleLeft = publishHits(date, path.join("content", "lab", topic.slug, `${date}.md`), d, ...d.images.map((x) => x.caption));
      if (styleLeft.length) {
        runLines.push({
          text: `block    · ${topic.slug}/${date} 표현·제목 꼴 검사에 걸린 문장 ${styleLeft.length}개 — 랩로그를 올리지 않았습니다`,
          textEn: `block    · ${topic.slug}/${date} withheld — ${styleLeft.length} sentence(s) failed the Korean style check`,
          kind: "fail",
        });
        takeUsage("lab");
        continue;
      }
      // 검수 중인 글은 레포(공개)에 두지 않고 Blob에 둔다 — 공개될 때 scripts/lab-release.ts가 레포로 옮긴다 (12/13)
      if (!hasBlob()) throw new Error("Blob 키가 없어 검수 중인 글을 둘 곳이 없습니다");
      await putReviewLog(topic.slug, date, labPostText(topic.slug, date, d, picked));
      state[topic.slug] = { lastAt, lastDate: date, daySince: since, held, heldSince: heldBefore, lastRun: new Date().toISOString() };
      written++;
      const used = takeUsage("lab");
      runLines.push({
        text: `lab      · ${topic.slug}/${date} 소스 ${usedCount}개로 랩로그 (ko, en) · 24시간 검수 뒤 공개${held.length ? ` · ${held.length}개는 다음 글로` : ""}${d.rewritten ? ` · 막힌 문장 ${d.reviewed}개 고침` : ""} · ${fmtTally(used)}`,
        textEn: `lab      · ${topic.slug}/${date} lab log from ${usedCount} sources (ko, en) · public after a 24-hour review${held.length ? ` · ${held.length} held for later` : ""} · ${fmtTally(used, "en")}`,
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
      text: `collect  · 실험실 주제 ${topics.length}개, 글이 안 된 소스 ${fresh}개`,
      textEn: `collect  · ${topics.length} lab topic${topics.length === 1 ? "" : "s"}, ${fresh} source${fresh === 1 ? "" : "s"} not yet in a log`,
    });
  fs.writeFileSync(LAB_STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  return written;
}
