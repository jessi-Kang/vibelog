/**
 * 저장해 둔 화면 녹화의 준비 시점(readyAt) 확인 (12/11) — 저장된 값과, 녹화에서 찾은 값을 나란히 적는다.
 * 녹화를 새로 찍거나 렌더하지 않는다 (비용 없음). recording-ready.ts의 찾기가 맞는지 실제 녹화로 보려고.
 *   npx tsx scripts/ready-check.ts apart/2026-12-10
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { blobGet } from "./blob-cache";
import { findReadyAt, recordingBase } from "./recording-ready";
import type { DemoSegment, ShortsScript } from "./shorts-types";

async function main() {
  const [id] = process.argv.slice(2);
  const [repo, date] = (id ?? "").split("/");
  if (!repo || !date) throw new Error("repo/date를 주세요");
  const script: ShortsScript = JSON.parse(fs.readFileSync(path.join("content", "shorts", repo, `${date}.json`), "utf8"));
  for (const lang of ["ko", "en"] as const) {
    const base = recordingBase(script, repo, date, lang);
    const meta = await blobGet(`${base}.json`);
    const webm = await blobGet(`${base}.webm`);
    if (!meta || !webm) {
      console.log(`${lang}: 저장해 둔 녹화가 없습니다`);
      continue;
    }
    const { readyAt, segments } = JSON.parse(meta.toString("utf8")) as { readyAt?: number | null; segments: string | null };
    const file = path.join(os.tmpdir(), `ready-${repo}-${lang}.webm`);
    fs.writeFileSync(file, webm);
    const found = segments ? findReadyAt(file, (JSON.parse(segments) as { screens: DemoSegment[] }).screens) : null;
    console.log(`${lang}: 저장된 readyAt ${readyAt ?? "없음"} · 녹화에서 찾은 값 ${found == null ? "못 찾음" : found.toFixed(2)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
