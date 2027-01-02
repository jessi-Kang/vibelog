/**
 * 데브로그 본문에 더한 이야기(`### `)와 그림 자리 검사 (12/25). 규칙은 scripts/flavor-rule.ts의
 * SIDE_STORIES_RULE·STORY_PICTURE_RULE이다. 밤 실행은 읽기 검사의 다시 쓰기에서 같은 함수로 고치고,
 * 세션이 직접 쓰거나 고친 글은 pre-commit에서 여기로 막는다.
 *
 * 막는 것: 이야기 수와 길이, 한국어판과 영어판의 짝, 소식 분량, 소제목 줄 바로 뒤에 놓은 그림.
 * 알리기만 하는 것: 그림이 하나도 없는 이야기 — 문장으로 충분하면 비우는 것이 규칙이라 막지 않는다.
 *
 *   npx tsx scripts/check-stories.ts content/devlog/<repo>/<date>.md …
 */
import { existsSync, readFileSync } from "node:fs";
import { newsOtherLog, newsTooLong, storyProblems } from "./flavor-rule";
import { pictureSpot, splitParas } from "./figure-types";
import { parseSections } from "../lib/content";

type Spot = { section: string; after: number };

let bad = 0;
for (const file of process.argv.slice(2)) {
  const [ko, en = ""] = readFileSync(file, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "").split("<!-- en -->");
  const fail = (msg: string) => {
    bad++;
    console.error(`${file}: ${msg}`);
  };
  for (const p of storyProblems(ko, en)) fail(`${p.sentence} — ${p.why}`);
  for (const p of newsOtherLog(ko)) fail(`${p.sentence} — ${p.why}`);
  // 규칙이 생기기 전 글도 고칠 때 지나가므로, 소식 분량은 이야기를 더한 글에서만 본다
  if (/^### /m.test(ko)) {
    const news = newsTooLong(ko);
    if (news) fail(news);
  }
  const pics: Spot[] = ["figures", "videos", "photos"].flatMap((kind) => {
    const path = file.replace(/\.md$/, `.${kind}.json`);
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Spot[]) : [];
  });
  const sections = parseSections(ko) as Record<string, string | undefined>;
  for (const [key, text] of Object.entries(sections)) {
    if (typeof text !== "string") continue;
    const paras = splitParas(text);
    const spots = pics.filter((p) => p.section === key).map((p) => p.after);
    for (const after of spots)
      if (pictureSpot(paras, after) !== after) fail(`${key} 섹션의 그림 자리 ${after} — 소제목 줄이거나 없는 문단이다. 소제목 아래 문단의 순번을 쓴다`);
    paras.forEach((p, i) => {
      if (!p.startsWith("### ")) return;
      const next = paras.findIndex((q, j) => j > i && q.startsWith("### "));
      const end = next < 0 ? paras.length : next;
      if (!spots.some((a) => a > i && a < end)) console.log(`${file}: "${p.slice(4)}" 이야기에 그림이 없다 — 눈으로 보면 아는 일이면 캡처, 순서나 갈래면 다이어그램을 넣는다`);
    });
  }
}
process.exit(bad ? 1 : 0);
