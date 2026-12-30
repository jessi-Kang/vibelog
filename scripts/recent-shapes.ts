/**
 * 최근 글·쇼츠가 어떻게 시작하고 끝났는지 — 같은 틀이 밤마다 되풀이되지 않게 (12/11).
 *
 * 읽기·듣기 검사는 글 한 편, 대본 한 편만 본다. 그래서 한 편 안에서는 틀을 피해도
 * 매일 밤 같은 첫마디와 같은 끝맺음이 나왔다 — 쇼츠 끝 문장 50편 중 19편이 "이제"로
 * 시작했고, 글 10편이 "처음에는 → 그런데 → 그래서 → 이제" 순서를 그대로 밟았다.
 * 한 편씩 보면 잘못이 없어서 검사에 걸리지 않았다. 뻔한 틀이 반복되면 글을 읽거나
 * 쇼츠를 볼 이유가 없다.
 *
 * 레포를 가리지 않고 날짜가 앞선 것만 모은다 — 방문자는 홈에서 모든 프로젝트의 글을
 * 한 줄로 본다. 모델에게만 넘기고 로그에는 적지 않는다.
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { plainTerms } from "../lib/term-marker";
import { bodyStories, sectionOrder } from "./flavor-rule";

const CONTENT = path.join(process.cwd(), "content");
const SECTION_LABEL: Record<string, string> = { did: "뭘 했나", why: "왜", fail: "삽질 포인트", reaction: "반응", next: "다음 할 것" };

const DATE_FILE = /^(\d{4}-\d{2}-\d{2})\.(md|json)$/;

function sentences(text: string): string[] {
  return plainTerms(text)
    .replace(/^[-*]\s+/gm, "")
    .replace(/[*_`#>]/g, "")
    .split(/\n+|(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[가-힣]/.test(s) && s.length >= 8);
}

/** 디렉터리 아래 레포별 날짜 파일 — 날짜가 늦은 것부터 */
function datedFiles(kind: "devlog" | "shorts", ext: "md" | "json", before: string) {
  const root = path.join(CONTENT, kind);
  if (!fs.existsSync(root)) return [];
  const out: { repo: string; date: string; file: string }[] = [];
  for (const repo of fs.readdirSync(root, { withFileTypes: true })) {
    if (!repo.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(root, repo.name))) {
      const m = DATE_FILE.exec(f);
      if (m && m[2] === ext && m[1] < before) out.push({ repo: repo.name, date: m[1], file: path.join(root, repo.name, f) });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

function section(body: string, names: string[]): string {
  for (const part of body.split(/^##\s+/m).slice(1)) {
    const nl = part.indexOf("\n");
    // 소제목 줄은 "뭘 했나 | 그 글의 소제목"일 수 있다 (lib/content.ts splitHeading)
    if (nl > 0 && names.includes(part.slice(0, nl).split(" | ")[0].trim())) return part.slice(nl + 1);
  }
  return "";
}

/**
 * 최근 글 n편의 제목과 첫·끝 문장 — "뭘 했나"의 첫 두 문장과 끝(소개가 둘째 문장에서 되풀이됐다, 12/28), "왜"와 "삽질 포인트"의
 * 처음과 끝, "다음 할 것"과 본문에 더한 이야기의 처음. 이야기 틀이 드러나는 자리다. 소개 글은 형식이 달라 뺀다.
 */
export function recentDevlogShapes(before: string, n = 8): string[] {
  const out: string[] = [];
  for (const { file } of datedFiles("devlog", "md", before)) {
    if (out.length >= n) break;
    try {
      const { data, content } = matter(fs.readFileSync(file, "utf8"));
      if (data.intro === true) continue;
      const ko = content.split(/<!--\s*en\s*-->/)[0];
      const did = sentences(section(ko, ["뭘 했나", "뭘 했다"]));
      const why = sentences(section(ko, ["왜"]));
      const fail = sentences(section(ko, ["삽질 포인트"]));
      // 본문에 더한 이야기(`### `)의 첫 문장 — 이야기마다 같은 방식으로 시작하는 것도 되풀이다 (12/25)
      const opens = bodyStories(ko).stories.map((x) => sentences(x.first)[0]);
      const next = sentences(section(ko, ["다음 할 것"]));
      const picks = [did[0], did[1], did.at(-1), why[0], why.at(-1), fail[0], fail.at(-1), next[0], ...opens].filter(
        (s, i, a): s is string => Boolean(s) && a.indexOf(s) === i,
      );
      if (picks.length === 0) continue;
      // 섹션 순서도 넘긴다 — 순서를 글마다 고르게 한 뒤로(12/31) 같은 순서가 이어지는지 모델이 알 길이 없다
      const order = sectionOrder(ko).flatMap((k) => SECTION_LABEL[k] ?? []).join(", ");
      out.push([`- 제목: ${String(data.title ?? "")}`, `  (섹션 순서: ${order})`, ...picks.map((s) => `  ${s}`)].join("\n"));
    } catch {
      // 깨진 글은 건너뛴다 — 이 목록이 없어도 글은 쓴다
    }
  }
  return out;
}

/** 최근 쇼츠 n편의 훅과 끝 문장 (한국어 내레이션) */
export function recentShortsShapes(before: string, n = 10): string[] {
  const out: string[] = [];
  for (const { file } of datedFiles("shorts", "json", before)) {
    if (out.length >= n) break;
    try {
      const j = JSON.parse(fs.readFileSync(file, "utf8"));
      const lines: { scene?: string; ko?: string }[] = Array.isArray(j.lines) ? j.lines : [];
      const ko = lines.filter((l) => typeof l.ko === "string" && l.ko.trim());
      if (ko.length === 0) continue;
      const hook = ko.find((l) => l.scene === "hook") ?? ko[0];
      const last = ko.at(-1)!;
      out.push(`- 훅: ${hook.ko!.trim()}\n  끝: ${last.ko!.trim()}`);
    } catch {
      // 깨진 대본은 건너뛴다
    }
  }
  return out;
}

/** 검사가 고른 "최근 편과 같은 틀" 문장에 붙이는 표시 — 다시 쓰기 지시가 이것을 보고 고친다 */
export const REPEAT_TAG = "[최근 편과 같은 틀]";

/** 읽기·듣기 검사에 덧붙이는 부분 — 최근 편들과 같은 틀을 되풀이한 문장도 고르게 한다 */
export function repeatReviewBlock(shapes: string[], what: "글" | "영상"): string {
  if (shapes.length === 0) return "";
  return [
    "",
    `[이 채널 최근 ${what}들의 첫 문장과 끝 문장 — 독자는 이것들을 이미 봤습니다]`,
    ...shapes,
    "",
    `이번 ${what}에서 위 문장들과 **같은 틀**을 되풀이한 문장도 고릅니다. 단어가 달라도 첫마디·끝맺음·문장 모양이`,
    `같으면 같은 틀입니다("이제 ~합니다"로 끝내기, "알고 보니 ~였습니다", "처음에는 ~했는데"로 시작하기 같은 것).`,
    `내용이 겹치는 것은 고르지 않습니다. 이런 문장의 why는 "${REPEAT_TAG}"로 시작합니다.`,
  ].join("\n");
}

/** 글·대본 지시문에 덧붙이는 부분 */
export function repeatWriteBlock(shapes: string[], what: "글" | "영상"): string {
  if (shapes.length === 0) return "";
  return [
    `## 이 채널 최근 ${what}들의 첫 문장과 끝 문장 (따라 쓰지 말 것)`,
    ...shapes,
    "",
    `방문자는 이것들을 이미 봤습니다. 이번 ${what}는 위와 다른 첫마디, 다른 끝맺음, 다른 이야기 순서로 씁니다.`,
    "단어만 바꾼 같은 문장 모양도 같은 것입니다. 그날 일어난 일 자체에서 시작하고, 달라진 것을 그대로 말하고 끝냅니다.",
  ].join("\n");
}
