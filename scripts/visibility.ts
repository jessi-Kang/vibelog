/**
 * 숨김·공개 바꾸기 — 관리자가 사이트에서 누른 것을 content/visibility.json에 적는다 (visibility.yml).
 * 프로젝트는 projects.json의 hidden·별칭과 브라우저용 사본(projects.public.json)까지 같이 고친다 —
 * 다음 인식 배치를 기다리지 않고 이 커밋의 배포에서 바로 반영되게 하려는 것이다.
 *
 *   KIND=post ID=vibelog/2026-12-11 STATE=hidden npx tsx scripts/visibility.ts
 *
 * 입력은 lib/visibility.ts의 모양 검사를 통과한 것만 받는다 — 워크플로 입력은 GH_PAT을 가진 쪽이면
 * 누구나 넣을 수 있다.
 */
import fs from "node:fs";
import path from "node:path";
import { assignAliases, BY_HAND_HIDDEN } from "../lib/hidden-projects";
import { isVisibilityKind, validVisibilityId, type VisibilityFile } from "../lib/visibility";
import { writePublicProjects } from "./public-projects";

const DIR = path.join(process.cwd(), "content");

function main(): void {
  const kind = process.env.KIND;
  const id = process.env.ID;
  const state = process.env.STATE;
  if (!isVisibilityKind(kind)) throw new Error("대상 종류가 올바르지 않습니다");
  if (!validVisibilityId(kind, id)) throw new Error("대상 주소가 올바르지 않습니다");
  if (state !== "hidden" && state !== "public") throw new Error("상태는 hidden 또는 public이어야 합니다");

  const file = path.join(DIR, "visibility.json");
  const vis: VisibilityFile = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  vis[kind] = { ...(vis[kind] ?? {}), [id]: state };
  // 키 순서를 고정해 커밋 diff가 바꾼 줄만 보이게 한다
  const sorted = Object.fromEntries(
    Object.entries(vis)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, Object.fromEntries(Object.entries(v ?? {}).sort(([a], [b]) => a.localeCompare(b)))]),
  );
  fs.writeFileSync(file, JSON.stringify(sorted, null, 2) + "\n");

  if (kind === "project") {
    const pfile = path.join(DIR, "projects.json");
    const projects: { slug: string; hidden?: boolean; alias?: string }[] = JSON.parse(fs.readFileSync(pfile, "utf8"));
    const p = projects.find((x) => x.slug === id);
    if (p) {
      if (state === "hidden") p.hidden = true;
      else {
        // 밤 실행(scripts/run.ts)과 같게 — 공개한 프로젝트는 별칭을 두지 않는다
        delete p.hidden;
        delete p.alias;
      }
      const hidden = projects.filter((x) => x.hidden || BY_HAND_HIDDEN.has(x.slug)).map((x) => x.slug);
      const aliases = assignAliases(hidden, Object.fromEntries(projects.map((x) => [x.slug, x.alias])));
      for (const x of projects) if (aliases[x.slug]) x.alias = aliases[x.slug];
      fs.writeFileSync(pfile, JSON.stringify(projects, null, 2) + "\n");
      writePublicProjects();
    }
  }
  console.log(`visibility · ${kind} → ${state}`);
}

main();
