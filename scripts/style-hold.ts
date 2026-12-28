/**
 * style-hold.ts — 한국어 표현 검사("강")를 통과하지 못한 글은 숨긴 채 쓰고, 세션이 고쳐 공개한다 (12/16).
 *
 * 밤 실행(데브로그·채널로그·소개 글·랩로그)은 글을 쓴 뒤 표현 검사를 돌린다. 목록에만 걸린 글을 모델로
 * 다시 쓰면 Opus 비용이 들어서, 걸린 글은 파일은 쓰되 content/visibility.json에 숨김으로 적고
 * content/style-held.json에 걸린 규칙을 남긴다. 방문자에게는 보이지 않는다.
 * 고치는 것은 Claude 세션이 한다(API 비용 없음): 글 파일의 걸린 문장을 고치고 `release`로 공개한다.
 * pre-commit의 content 검사가 고친 파일을 다시 보므로 통과하지 못한 글은 공개되지 않는다.
 *
 *   npx tsx scripts/style-hold.ts list            # 숨겨 둔 글과 걸린 문장
 *   npx tsx scripts/style-hold.ts release <글 id>  # 다시 검사해 통과하면 숨김을 풀고 목록에서 뺀다
 */
import fs from "node:fs";
import path from "node:path";
import { findStyleHits, type StyleHit } from "./korean-style";
import { findEnglishHits } from "./english-style";
import { plainTerms } from "../lib/term-marker";
import { SafetyBlockError } from "./safety";
import { fileRepeatHits, repeatIntroHits, type RepeatHit } from "./repeat-intro";
import { fileShapeHits, headingsOf, postShapeHits, titlesBefore } from "./post-shape";

const HELD = path.join("content", "style-held.json");
const VIS = path.join("content", "visibility.json");

export interface HeldPost {
  /** 글 파일 (레포 기준 경로) */
  file: string;
  at: string;
  /** 걸린 규칙 id — 문장은 글 파일에 있다 */
  rules: string[];
}

function readJson<T>(file: string, empty: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return empty;
  }
}

function writeJson(file: string, data: unknown) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

/** 발행할 문장에서 "강"만 — 한국어 목록과 영어 목록(scripts/english-style.ts, 12/17)을 같이 본다. 따옴표 안도 본문이다 */
export function strongStyleHits(...texts: (string | undefined)[]): StyleHit[] {
  return texts
    .flatMap((t) => (t ? [...findStyleHits(plainTerms(t), { quoted: true }), ...findEnglishHits(plainTerms(t), { quoted: true })] : []))
    .filter((h) => h.rule.level === "strong");
}

/** 발행 전 검사에 넘기는 글 — 영어판도 같이 본다 */
export interface PublishPost {
  title: string;
  titleEn?: string;
  summary?: string;
  summaryEn?: string;
  ko: string;
  en?: string;
}

/**
 * 발행 전 검사 전부 — 표현 검사("강")와 제목·소제목 꼴 검사(scripts/post-shape.ts, 12/17).
 * 꼴 검사는 앞선 글의 제목과 견주므로 날짜와 이 글의 파일(자기 자신은 빼고 비교한다)을 받는다.
 * intro 글은 꼴 검사에서 TITLE_RULE 꼴만 본다(소개 글 제목은 형식이 달라 최근 제목과 비교하지 않는다).
 */
export function publishHits(date: string, file: string, p: PublishPost, ...more: (string | undefined)[]): StyleHit[] {
  const at = /content\/(devlog|channel|lab)\/([^/]+)\//.exec(file);
  const intro = file.includes("/devlog/") && /^intro:\s*true/m.test(safeRead(file));
  return [
    ...strongStyleHits(p.title, p.summary, p.ko, p.titleEn, p.summaryEn, p.en, ...more),
    ...postShapeHits(
      { title: p.title, titleEn: p.titleEn, headings: headingsOf(p.ko) },
      intro ? [] : titlesBefore(date, { file }),
      intro ? [] : titlesBefore(date, { file, en: true }),
    ),
    // 글마다 되풀이되는 첫 문단 (scripts/repeat-intro.ts, 12/28)
    ...(at && !intro ? repeatIntroHits(at[1], at[2], date, p.ko, p.en) : []).map(repeatStyleHit),
  ];
}

const repeatStyleHit = (h: RepeatHit): StyleHit => ({ rule: { id: "첫 문단 되풀이", level: "strong", re: /$^/g, why: h.why }, match: h.sentence, sentence: h.sentence, line: 0 });

function safeRead(file: string): string {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

/** 글 하나를 숨김으로 적고 고칠 목록에 넣는다. id는 visibility의 post 모양(`레포/날짜`) */
export function holdPost(id: string, file: string, hits: StyleHit[]) {
  const vis = readJson<Record<string, Record<string, string>>>(VIS, {});
  vis.post = { ...(vis.post ?? {}), [id]: "hidden" };
  writeJson(VIS, vis);
  const held = readJson<Record<string, HeldPost>>(HELD, {});
  held[id] = { file: repoPath(file), at: new Date().toISOString(), rules: [...new Set(hits.map((h) => h.rule.id))] };
  writeJson(HELD, held);
}

/**
 * 숨겨 둘 수 없는 것(쇼츠 대본)이 걸렸을 때 — 안전 검사에 걸린 것과 같이 그날 내지 않는다.
 * 목소리를 만들기 전에 던져 ElevenLabs 비용이 들지 않는다
 */
export class StyleBlockError extends SafetyBlockError {
  constructor(what: string, n: number) {
    super(what, []);
    this.message = `표현 검사에 걸린 문장 ${n}개 — ${what}을 내지 않았습니다`;
    this.name = "StyleBlockError";
  }
}

/** 실행 기록 줄 — 홈에 공개되므로 문장은 적지 않고 개수만 */
export function holdLine(id: string, n: number) {
  return {
    text: `hold     · ${id} 표현 검사에 걸린 문장 ${n}개 — 고친 뒤 공개합니다`,
    textEn: `hold     · ${id} ${n} sentence(s) failed the Korean style check — published after fixing`,
    kind: "fail" as const,
  };
}

/**
 * 레포 기준 경로 — 밤 실행이 Actions 러너의 절대 경로(/home/runner/…)를 적어 세션에서 파일을 못 찾았다 (12/17).
 * 적을 때 레포 기준으로 바꾸고, 이미 절대 경로로 적힌 것은 content/부터 잘라 읽는다
 */
function repoPath(file: string): string {
  if (!path.isAbsolute(file)) return file;
  const rel = path.relative(process.cwd(), file);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return rel;
  const i = file.lastIndexOf(`${path.sep}content${path.sep}`);
  return i >= 0 ? file.slice(i + 1) : file;
}

function fileHits(file: string): StyleHit[] {
  file = repoPath(file);
  // 한국어 부분만 본다 — 영어판(<!-- en --> 뒤)과 머리말의 커밋 목록은 빼고
  const raw = fs.readFileSync(file, "utf8");
  const [ko, en = ""] = raw.split("<!-- en -->");
  const lines = ko.split("\n").filter((l) => !/^(shas|shasEn|pulls|pullsEn)\s*:/.test(l));
  return [...strongStyleHits(lines.join("\n"), en), ...fileShapeHits(file), ...fileRepeatHits(file).map(repeatStyleHit)];
}

if (process.argv[1]?.endsWith("style-hold.ts")) {
  const [cmd, id] = process.argv.slice(2);
  const held = readJson<Record<string, HeldPost>>(HELD, {});
  if (cmd === "list") {
    const ids = Object.keys(held);
    if (!ids.length) console.log("숨겨 둔 글 없음");
    for (const k of ids) {
      console.log(`\n${k}  (${held[k].file})`);
      for (const h of fileHits(held[k].file)) console.log(`  ${h.line}줄 「${h.match}」 ${h.sentence}\n      → ${h.rule.why}`);
    }
  } else if (cmd === "release" && id) {
    const h = held[id];
    if (!h) throw new Error(`${id}는 숨겨 둔 목록에 없습니다`);
    const left = fileHits(h.file);
    if (left.length) {
      for (const x of left) console.error(`  ${x.line}줄 「${x.match}」 ${x.sentence}`);
      console.error(`아직 ${left.length}곳이 걸립니다 — 고친 뒤 다시 돌린다`);
      process.exit(1);
    }
    const vis = readJson<Record<string, Record<string, string>>>(VIS, {});
    if (vis.post?.[id] === "hidden") delete vis.post[id];
    writeJson(VIS, vis);
    delete held[id];
    writeJson(HELD, held);
    console.log(`${id} 공개 — content/visibility.json·content/style-held.json을 main에 커밋한다`);
  } else {
    console.error("쓰는 법: style-hold.ts list | release <글 id>");
    process.exit(1);
  }
}
