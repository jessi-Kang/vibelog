/**
 * lab-release.ts — 검수가 끝난 랩로그를 공개한다 (12/13).
 *
 * 밤 실행은 랩로그를 레포가 아니라 Blob에 쓴다(lib/lab-blob.ts) — 레포는 공개라, 검수 중인 글과 아직 글이 되지 않은
 * 메모·리서치를 커밋하면 사이트에서 숨겨도 GitHub에서 누구나 읽는다. 1시간마다 도는 인식 배치(projects.yml)가
 * 이 스크립트를 불러, 공개 시각(reviewUntil)이 지났거나 관리자가 글 페이지에서 먼저 "공개하기"를 누른 글을 옮긴다:
 * - 글 → content/lab/<주제>/<날짜>.md (reviewUntil 줄을 지운다)
 * - 글이 쓴 메모 → content/lab-notes/<주제>.json, 리서치 → content/lab-research/<주제>/<id>.md
 * - 그 안의 Blob 그림 → public/media/lab/<주제>/ 로 내려받고 주소를 바꾼다
 * 글이 되기 전 메모·리서치도 관리자가 "공개"를 누르면 같은 길로 옮긴다 — 그때는 visibility.yml이 바로 이 스크립트를 부른다.
 * 관리자가 검수 중에 "숨기기"를 눌렀으면 시각이 지나도 옮기기만 하고 숨긴 채 둔다(content/visibility.json이 앞선다).
 *
 * Blob 원본은 커밋이 올라간 뒤에 지운다 — 옮긴 파일을 올리지 못했는데 원본을 먼저 지우면 글이 사라진다.
 * 그래서 두 번 부른다: `--write`가 파일을 쓰고 지울 목록을 적고, 푸시가 된 뒤 `--cleanup`이 그 목록을 지운다.
 * 같은 글을 두 번 옮겨도 결과는 같다.
 */
import fs from "node:fs";
import path from "node:path";
import { hasBlob } from "../lib/channel-store";
import { deleteLab, readPending, readReviewLogs } from "../lib/lab-blob";
import { overrideOf } from "../lib/visibility";
import { allLabTopics } from "../lib/lab";

const ROOT = process.cwd();
const LIST = path.join(ROOT, ".lab-release.json");
const BLOB_URL = /https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/lab\/pending\/([a-z0-9-]+)\/media\/([A-Za-z0-9_-]+)-[A-Za-z0-9]+\.(png|jpe?g|webp)/g;

function fmValue(text: string, key: string): string | undefined {
  const fm = text.split(/^---$/m)[1] ?? "";
  const m = new RegExp(`^${key}: (.+)$`, "m").exec(fm);
  if (!m) return undefined;
  try {
    return JSON.parse(m[1]);
  } catch {
    return m[1].trim();
  }
}

/** 글·소스 안의 Blob 그림을 내려받아 이 사이트 주소로 바꾼다. 이미 받은 것은 다시 받지 않는다 */
async function localizeMedia(text: string, moved: Map<string, string>): Promise<string> {
  const urls = [...new Set([...text.matchAll(BLOB_URL)].map((m) => m[0]))];
  for (const url of urls) {
    if (!moved.has(url)) {
      const m = /\/lab\/pending\/([a-z0-9-]+)\/media\/([A-Za-z0-9_-]+)-[A-Za-z0-9]+\.(png|jpe?g|webp)$/.exec(url)!;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`그림을 받지 못했습니다 (${res.status})`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const dir = path.join(ROOT, "public", "media", "lab", m[1]);
      fs.mkdirSync(dir, { recursive: true });
      let name = `${m[2]}.${m[3]}`;
      for (let i = 2; fs.existsSync(path.join(dir, name)) && !fs.readFileSync(path.join(dir, name)).equals(bytes); i++) name = `${m[2]}-${i}.${m[3]}`;
      fs.writeFileSync(path.join(dir, name), bytes);
      moved.set(url, `/media/lab/${m[1]}/${name}`);
    }
    text = text.split(url).join(moved.get(url)!);
  }
  return text;
}

async function write(): Promise<void> {
  const now = Date.now();
  const toDelete: string[] = [];
  const released: string[] = [];
  for (const log of await readReviewLogs()) {
    const until = fmValue(log.text, "reviewUntil");
    const early = overrideOf("post", `${log.topic}/${log.date}`) === "public";
    if (!early && until && Date.parse(until) > now) continue;
    const moved = new Map<string, string>();
    const pending = await readPending(log.topic);
    const noteIds = new Set(((fmValue(log.text, "notes") as unknown as { id?: string }[]) ?? []).map((n) => n.id).filter(Boolean));
    const researchIds = new Set(((fmValue(log.text, "research") as unknown as { id: string }[]) ?? []).map((r) => r.id));

    // 메모 — 레포의 메모 파일에 더한다 (이미 있는 id는 건너뛴다)
    const notesFile = path.join(ROOT, "content", "lab-notes", `${log.topic}.json`);
    const notes = fs.existsSync(notesFile) ? (JSON.parse(fs.readFileSync(notesFile, "utf8")) as { id: string; at: string }[]) : [];
    for (const p of pending.filter((x) => x.kind === "note" && noteIds.has(x.id))) {
      const n = JSON.parse(await localizeMedia(p.text, moved)) as { id: string; at: string };
      if (!notes.some((x) => x.id === n.id)) notes.push(n);
      toDelete.push(p.url);
    }
    notes.sort((a, b) => a.at.localeCompare(b.at));
    fs.mkdirSync(path.dirname(notesFile), { recursive: true });
    fs.writeFileSync(notesFile, `${JSON.stringify(notes, null, 2)}\n`);

    // 리서치 — 한 편에 파일 하나
    for (const p of pending.filter((x) => x.kind === "research" && researchIds.has(x.id))) {
      const file = path.join(ROOT, "content", "lab-research", log.topic, `${p.id}.md`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, await localizeMedia(p.text, moved));
      toDelete.push(p.url);
    }

    // 글 — 공개 시각 줄을 지워 공개한다
    const file = path.join(ROOT, "content", "lab", log.topic, `${log.date}.md`);
    const body = (await localizeMedia(log.text, moved)).replace(/^reviewUntil: .*\n/m, "");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    toDelete.push(log.url, ...moved.keys());
    released.push(`${log.topic}/${log.date}`);
  }
  await releaseForced(toDelete, released);
  fs.writeFileSync(LIST, JSON.stringify({ released, toDelete }));
  console.log(released.length ? `공개: ${released.join(", ")}` : "공개할 랩로그 없음");
}

/**
 * 글이 되기 전에 관리자가 "공개"를 누른 메모·리서치 (12/15) — 공개 예약과 상관없이 바로 레포로 옮긴다.
 * 그림은 받아 오되 Blob의 그림 원본은 지우지 않는다 — 같은 소스를 쓴 검수 중 글이 아직 그 주소를 가리킬 수 있다
 */
async function releaseForced(toDelete: string[], released: string[]): Promise<void> {
  for (const { slug: topic } of allLabTopics()) {
    const pending = (await readPending(topic)).filter(
      (p) => !toDelete.includes(p.url) && overrideOf(p.kind === "note" ? "lnote" : "research", `${topic}/${p.id}`) === "public",
    );
    if (!pending.length) continue;
    const moved = new Map<string, string>();
    const notesFile = path.join(ROOT, "content", "lab-notes", `${topic}.json`);
    const notes = fs.existsSync(notesFile) ? (JSON.parse(fs.readFileSync(notesFile, "utf8")) as { id: string; at: string }[]) : [];
    for (const p of pending) {
      if (p.kind === "note") {
        const n = JSON.parse(await localizeMedia(p.text, moved)) as { id: string; at: string };
        if (!notes.some((x) => x.id === n.id)) notes.push(n);
      } else {
        const file = path.join(ROOT, "content", "lab-research", topic, `${p.id}.md`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, await localizeMedia(p.text, moved));
      }
      toDelete.push(p.url);
      released.push(`${topic}/${p.id}`);
    }
    if (pending.some((p) => p.kind === "note")) {
      notes.sort((a, b) => a.at.localeCompare(b.at));
      fs.mkdirSync(path.dirname(notesFile), { recursive: true });
      fs.writeFileSync(notesFile, `${JSON.stringify(notes, null, 2)}\n`);
    }
  }
}

async function cleanup(): Promise<void> {
  if (!fs.existsSync(LIST)) return;
  const { toDelete } = JSON.parse(fs.readFileSync(LIST, "utf8")) as { toDelete: string[] };
  await deleteLab(toDelete);
  fs.rmSync(LIST);
  console.log(`Blob 원본 ${toDelete.length}개 지움`);
}

async function main() {
  if (!hasBlob()) {
    console.log("Blob 키가 없어 건너뜀");
    return;
  }
  if (process.argv.includes("--cleanup")) await cleanup();
  else await write();
}

main().catch((e) => {
  console.error(`[lab-release] ${(e as Error).message.slice(0, 200)}`);
  process.exit(1);
});
