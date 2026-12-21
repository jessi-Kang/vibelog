/**
 * check-english.ts — 사이트에 나가는 영어판에서 AI 티 나는 말·틀을 찾는다 (12/17, 목록은 scripts/english-style.ts).
 *
 *   npx tsx scripts/check-english.ts --content 파일 …   # content/ 글의 영어판(<!-- en --> 뒤, titleEn·summaryEn·aboutEn)과 JSON의 영어 값
 *   npx tsx scripts/check-english.ts --text "sentence"
 *   … --strict                                          # "강"이 하나라도 있으면 실패 (pre-commit)
 *
 * 한국어 검사(check-korean.ts)는 한국어 부분만 보므로 영어판은 이 검사가 따로 본다.
 */
import fs from "node:fs";
import { findEnglishHits } from "./english-style";
import type { StyleHit } from "./korean-style";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const rest = args.filter((a) => a !== "--strict");

/** 줄 번호가 맞게 영어가 아닌 줄은 비운다 */
export function englishPart(file: string, raw: string): string {
  if (file.endsWith(".json")) {
    const texts: string[] = [];
    const walk = (v: unknown, key = "") => {
      if (typeof v === "string") {
        // 영어 값: 한글이 없고 단어가 셋 이상인 문장 (id·주소·날짜는 빼고)
        if (!/[가-힣]/.test(v) && /[a-z]{2,}(?:\s+\S+){2,}/i.test(v) && !/^https?:/.test(v) && key !== "id") texts.push(v);
      } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, k));
    };
    walk(JSON.parse(raw));
    return texts.join("\n");
  }
  const lines = raw.split("\n");
  const cut = lines.findIndex((l) => l.trim() === "<!-- en -->");
  return lines
    .map((l, i) => {
      if (cut !== -1 && i > cut) return l;
      const m = l.match(/^(titleEn|summaryEn|aboutEn|captionEn|textEn|questionEn)\s*:\s*(.*)$/);
      return m ? m[2] : "";
    })
    .join("\n");
}

if (process.argv[1]?.endsWith("check-english.ts")) {
  const targets: { name: string; text: string }[] = [];
  if (rest[0] === "--text") targets.push({ name: "입력", text: rest.slice(1).join(" ") });
  else if (rest[0] === "--content") {
    for (const f of rest.slice(1)) targets.push({ name: f, text: englishPart(f, fs.readFileSync(f, "utf8")) });
  } else {
    console.error("쓰는 법: check-english.ts --content 파일 … | --text 문장  [--strict]");
    process.exit(1);
  }
  let strong = 0;
  let weak = 0;
  for (const t of targets) {
    const hits: StyleHit[] = findEnglishHits(t.text, { quoted: true });
    if (!hits.length) continue;
    console.log(`\n${t.name}`);
    for (const h of hits) {
      if (h.rule.level === "strong") strong++;
      else weak++;
      console.log(`  ${h.rule.level === "strong" ? "강" : "약"} ${h.line}줄 「${h.match}」 ${h.sentence.slice(0, 120)}`);
      console.log(`      → ${h.rule.why}`);
    }
  }
  console.log(strong + weak === 0 ? "\n영어 표현 검사: 걸린 곳 없음" : `\n영어 표현 검사: 강 ${strong}곳, 약 ${weak}곳 — 약은 문맥을 보고 판단한다`);
  if (strict && strong > 0) process.exit(1);
}
