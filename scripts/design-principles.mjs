#!/usr/bin/env node
/**
 * 스터디노트 디자인 원칙이 바뀌었는지 세션에 알린다 (12/21).
 *
 * 바이브로그 화면도 스터디노트 템플릿 레포의 디자인 원칙·디자인 시스템 문서를 따른다. 그 문서는 비공개
 * 레포에 있고 수시로 고쳐져서, 문서를 이 레포에 옮겨 두면 금방 낡는다. 그래서 사본을 두지 않고 마지막으로
 * 확인한 커밋만 `.claude/design-principles-seen.json`에 적어 두고, 세션이 시작될 때 그 뒤 커밋이 있는지 본다.
 * 모델을 부르지 않는다 — 바뀐 곳을 읽고 사이트에 무엇을 반영할지는 세션이 정한다.
 *
 * 문서 목록은 디자인 가이드 탭과 같은 것을 쓴다 (lib/design-docs.ts STUDYNOTE의 files). 두 곳이 갈라지지 않게
 * 그 파일에서 읽는다.
 *
 *   node scripts/design-principles.mjs status   바뀐 커밋 제목 (SessionStart 훅, 실패해도 조용히 끝난다)
 *   node scripts/design-principles.mjs diff     마지막 확인 뒤 바뀐 곳 (세션이 읽는다)
 *   node scripts/design-principles.mjs show     지금 문서 전체
 *   node scripts/design-principles.mjs seen     지금 커밋을 확인한 것으로 적는다 (반영을 마친 뒤 main에 커밋)
 *
 * 문서 원문·커밋 제목은 화면(세션)에만 찍는다. 이 레포의 코드·커밋·PR·문서에 옮기지 않는다 — 레포가 공개다.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEEN = join(ROOT, ".claude/design-principles-seen.json");
const src = readFileSync(join(ROOT, "lib/design-docs.ts"), "utf8");
const REPO = src.match(/DESIGN_REPO = "([^"]+)"/)?.[1];
const FILES = [...new Set([...src.matchAll(/files: \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])))];
/** 템플릿 레포를 받아 둔 폴더 — 프로젝트 세션은 레포 옆에 받아 둔다 */
const LOCAL = [process.env.DESIGN_DOCS_DIR, join(ROOT, "../studynote-template")].find((d) => d && existsSync(join(d, ".git")));

const cmd = process.argv[2] ?? "status";
const seen = existsSync(SEEN) ? JSON.parse(readFileSync(SEEN, "utf8")) : {};

function git(...args) {
  return execFileSync("git", ["-C", LOCAL, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 });
}

function gh(path) {
  return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }));
}

/** 문서를 바꾼 커밋, 새것부터 — [{sha, date, title}] */
function commits() {
  if (LOCAL) {
    try { git("fetch", "-q", "origin", "main"); } catch { /* 받아 둔 것으로 본다 */ }
    const out = git("log", "origin/main", "--format=%H%x09%cI%x09%s", "--", ...FILES).trim();
    return out ? out.split("\n").map((l) => { const [sha, date, title] = l.split("\t"); return { sha, date, title }; }) : [];
  }
  const all = new Map();
  for (const f of FILES) {
    for (const c of gh(`repos/${REPO}/commits?sha=main&per_page=100&path=${encodeURIComponent(f)}`)) {
      all.set(c.sha, { sha: c.sha, date: c.commit.committer.date, title: c.commit.message.split("\n")[0] });
    }
  }
  return [...all.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function since(list) {
  const i = list.findIndex((c) => c.sha === seen.sha);
  return i < 0 ? list : list.slice(0, i);
}

function read(file, ref = "main") {
  if (LOCAL) return git("show", `origin/${ref}:${file}`);
  return execFileSync("gh", ["api", "-H", "accept: application/vnd.github.raw", `repos/${REPO}/contents/${file}?ref=${ref}`], { encoding: "utf8", maxBuffer: 1 << 24 });
}

try {
  if (cmd === "status") {
    const list = commits();
    const fresh = since(list);
    if (!fresh.length) {
      console.log(`스터디노트 디자인 원칙: 마지막 확인 뒤 바뀐 것 없음 (${seen.sha?.slice(0, 7) ?? "-"}).`);
    } else {
      console.log(`스터디노트 디자인 원칙·시스템 문서가 마지막 확인 뒤 ${fresh.length}번 바뀌었습니다. UI를 고치기 전에 \`node scripts/design-principles.mjs diff\`로 바뀐 곳을 읽고, 바이브로그 화면에 반영할 것이 있으면 고친 뒤 \`seen\`을 main에 커밋하세요 (원문·제목은 레포에 옮기지 않는다):`);
      for (const c of fresh.slice(0, 10)) console.log(`- ${c.date.slice(0, 10)} ${c.title}`);
    }
  } else if (cmd === "diff") {
    if (!seen.sha) { console.log("확인 기록이 없습니다. show로 전체를 읽으세요."); process.exit(0); }
    if (LOCAL) { git("fetch", "-q", "origin", "main"); process.stdout.write(git("diff", `${seen.sha}..origin/main`, "--", ...FILES)); }
    else {
      const cmp = gh(`repos/${REPO}/compare/${seen.sha}...main`);
      for (const f of cmp.files.filter((x) => FILES.includes(x.filename))) console.log(`--- ${f.filename}\n${f.patch ?? "(diff 없음)"}\n`);
    }
  } else if (cmd === "show") {
    for (const f of FILES) console.log(`\n===== ${f} =====\n${read(f)}`);
  } else if (cmd === "seen") {
    const [head] = commits();
    writeFileSync(SEEN, JSON.stringify({ sha: head.sha, checkedAt: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
    console.log(`확인 기록: ${head.sha.slice(0, 7)} (${head.date.slice(0, 10)})`);
  } else {
    console.error("status | diff | show | seen");
    process.exit(1);
  }
} catch (e) {
  // 훅에서 도는 것이라 세션을 막지 않는다 — 템플릿 레포를 못 읽는 환경(토큰 없음)도 있다
  console.log(`스터디노트 디자인 원칙을 읽지 못했습니다 (${cmd}). 템플릿 레포 접근을 확인하세요.`);
  if (cmd !== "status") process.exit(1);
}
