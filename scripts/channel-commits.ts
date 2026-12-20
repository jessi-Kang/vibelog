/**
 * channel-commits.ts — 채널 콘텐츠를 만드는 레포의 커밋을 그 채널의 작업 기록으로 받는다 (12/20).
 *
 * 스터디노트 콘텐츠의 템플릿처럼, 채널 게시물을 만드는 코드가 GitHub 레포에 있으면 그 커밋은 데브로그가 아니라
 * 채널로그의 재료다 — 커밋 하나가 "만들며 고친 것·정한 것"이라 작업 기록(lib/worklog.ts)과 뜻이 같다.
 * 어느 레포를 어느 채널로 읽는지는 content/channel-repos.json에 적는다(레포마다 한 줄). 여기 적힌 레포는
 * topic `vibelog`가 달려 있어도 프로젝트(데브로그)로 세지 않는다 (scripts/collect.ts listVibelogRepos).
 *
 * 채널은 커밋이 바꾼 파일 경로로 나눈다: `paths`의 앞머리에 드는 파일은 그 채널, 나머지 파일은 기본 `channel`.
 * 두 쪽 파일을 함께 바꾼 커밋은 양쪽에 한 번씩 들어간다. 경로는 나누는 데만 쓰고 기록에 남기지 않는다 —
 * 비공개 레포의 파일 이름이 글로 나가는 길이 된다(10/23). `skip`에 적은 커밋은 받지 않는다(레포로 옮긴 첫 커밋 등).
 *
 * 커밋 한 건 = 채널마다 기록 한 건: 본문이 caption(무엇을 왜 했나), 타입이 기록 종류다(제목은 commitToWorklog 설명).
 * 열쇠는 커밋 주소로 만들어(lib/channel-record.ts recordKey) 매시간 같은 커밋을 다시 읽어도 한 건으로 남는다.
 * 데브로그와 같은 커밋만 받는다 — 봇·병합·Initial commit을 빼고, 본문이 40자 이상인 것(커밋 규칙).
 * 받는 주소(/api/channel)와 같은 문장 검사(lib/worklog-check.ts)를 지나지 못한 커밋은 받지 않고 개수만 찍는다 —
 * 작업 기록은 받은 문장이 그대로 채널 페이지에 실린다. 영어판은 보내지 않는다 — 채널로그를 쓰는 세션이 글을 쓸 때 옮긴다(post의 worklogEn).
 *
 * 화면을 고친 커밋은 고치기 전·후 캡처를 같은 커밋의 `worklog/`에 넣는다 — 그 그림이 기록에 붙는다(splitWorklogFiles, 12/21).
 *
 * 비용 없음(GitHub API·Blob). projects.yml이 매시간 부른다. 환경: GH_PAT, BLOB_READ_WRITE_TOKEN.
 *   npx tsx scripts/channel-commits.ts [--days 7] [--dry [--all]]   (--dry는 저장하지 않고 커밋마다 나눈 채널을 찍는다)
 */
import fs from "node:fs";
import type { Octokit } from "@octokit/rest";
import { getCommits, getOwner, getWorkBranch, githubClient, isMaterialCommit } from "./collect";
import { commitBody, followsCommitRule } from "./commit-rule";
import { checkSafety } from "./safety";
import { hasBlob, storeChannelRecord } from "../lib/channel-store";
import type { ChannelPlatform, ChannelRecord } from "../lib/channel-record";
import { worklogProblems } from "../lib/worklog-check";
import { worklogSlug, type WorklogType } from "../lib/worklog";
import { channelRepos, type ChannelRepo } from "./channel-repos";
import { WORKLOG_DIR } from "../lib/repo-media";

/** 바뀐 파일 경로로 커밋이 들어갈 채널들 — 파일이 없으면 기본 채널 하나 */
export function channelsForFiles(cfg: Pick<ChannelRepo, "channel" | "paths">, files: string[]): string[] {
  const out = new Set<string>();
  for (const f of files) out.add(cfg.paths?.find((p) => f.startsWith(p.prefix))?.channel ?? cfg.channel);
  if (!out.size) out.add(cfg.channel);
  return [...out];
}

/** 커밋 타입 → 작업 기록 종류. 뱃지 색이 글 아래 git log와 같다(feat 민트·fix 주황·나머지 회색) */
const TYPE_OF: Record<string, WorklogType> = { feat: "feat", design: "feat", asset: "feat", fix: "fix", docs: "flow", chore: "flow", test: "check" };

/**
 * 커밋 메시지를 작업 기록으로. 작업 기록 탭은 받은 문장을 줄글로 그리고 명사로 맺은 문장을 받지 않는데(lib/worklog-check.ts),
 * 커밋 제목은 "~옮김"처럼 명사로 맺는 꼴이라 caption에 넣지 않는다 — 본문(무엇을 왜 했나)이 caption이고 제목은 title에만 둔다.
 * 본문은 72자 안팎에서 접어 쓰므로 빈 줄로 나뉜 문단 안의 줄은 띄어쓰기로 잇고, 목록의 `- `는 떼어 한 줄씩 둔다.
 */
export function commitToWorklog(message: string): { type: WorklogType; title: string; caption: string } {
  const subject = message.split("\n")[0].trim();
  const m = subject.match(/^([a-z]+)(?:\([^)]*\))?!?:\s*(.+)$/);
  const type = TYPE_OF[m?.[1] ?? ""] ?? "flow";
  const title = (m?.[2] ?? subject).trim();
  const lines: string[] = [];
  for (const raw of commitBody(message).split("\n")) {
    const l = raw.trim();
    const item = /^[-*•]\s+/.test(l);
    if (!l) lines.push("");
    else if (item) lines.push(l.replace(/^[-*•]\s+/, ""));
    else if (lines.length && lines[lines.length - 1] !== "" && !/[.!?]$/.test(lines[lines.length - 1]) ) lines[lines.length - 1] += ` ${l}`;
    else lines.push(l);
  }
  const caption = lines.filter(Boolean).join("\n");
  return { type, title, caption };
}

/** 커밋이 바꾼 파일 경로 전부 — 한 번에 300개까지라 넘기며 받는다(커밋 하나 3,000개 한도) */
async function commitFiles(octokit: Octokit, owner: string, repo: string, sha: string): Promise<{ filename: string; status: string }[]> {
  const files: { filename: string; status: string }[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data } = await octokit.rest.repos.getCommit({ owner, repo, ref: sha, per_page: 300, page });
    const part = (data.files ?? []).map((f) => ({ filename: f.filename, status: f.status ?? "" }));
    files.push(...part);
    if (part.length < 300) break;
  }
  return files;
}

/**
 * 커밋의 `worklog/` 캡처를 그 기록의 그림으로 (12/21, lib/repo-media.ts) — 화면을 고친 커밋에 고치기 전·후 캡처를 같이 넣으면
 * 작업 기록에 그림이 붙는다. 캡처는 커밋 해시로 가리켜 뒤에 파일이 바뀌어도 그 커밋 때 그림을 뜬다.
 * 채널을 나눌 때는 캡처 파일을 세지 않는다 — 캡처만 바꾼 커밋(다른 기록에 붙일 그림을 올린 것)은 기록으로 받지 않는다
 */
export function splitWorklogFiles(owner: string, repo: string, sha: string, files: { filename: string; status: string }[]) {
  const shots = files.filter((f) => f.filename.startsWith(WORKLOG_DIR) && f.status !== "removed" && /\.(png|jpe?g|webp)$/i.test(f.filename));
  return {
    images: shots.slice(0, 10).map((f) => `https://github.com/${owner}/${repo}/blob/${sha}/${f.filename.split("/").map(encodeURIComponent).join("/")}`),
    rest: files.filter((f) => !f.filename.startsWith(WORKLOG_DIR)).map((f) => f.filename),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const all = args.includes("--all"); // 시험용 — skip에 적은 커밋도 나눠 본다(--dry와 함께)
  const days = Number(args[args.indexOf("--days") + 1]) || 7;
  const repos = channelRepos();
  if (!repos.length) return console.log("channel-commits: content/channel-repos.json에 적은 레포가 없습니다");
  if (!dry && !hasBlob()) throw new Error("BLOB_READ_WRITE_TOKEN이 없습니다");

  const platforms = new Map(
    (JSON.parse(fs.readFileSync("content/channels.json", "utf8")) as { slug: string; platform: ChannelPlatform }[]).map((c) => [c.slug, c.platform] as const),
  );
  const octokit = githubClient();
  const owner = await getOwner(octokit);
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  for (const cfg of repos) {
    const label = cfg.channel; // 비공개 레포 이름은 실행 기록에 찍지 않는다 — Actions 로그는 공개다
    const missing = [cfg.channel, ...(cfg.paths ?? []).map((p) => p.channel)].filter((c) => !platforms.has(worklogSlug(c)));
    if (missing.length) {
      console.log(`channel-commits: ${label} — channels.json에 ${missing.map(worklogSlug).join(", ")}가 없어 건너뜁니다`);
      continue;
    }
    let repoInfo;
    try {
      repoInfo = (await octokit.rest.repos.get({ owner, repo: cfg.repo })).data;
    } catch {
      console.log(`channel-commits: ${label} — 레포를 읽지 못했습니다`);
      continue;
    }
    // 레포 크기(size)는 GitHub가 늦게 고쳐서 커밋이 있어도 0으로 나온다 — 빈 레포는 커밋 목록의 409로 가른다
    let listed;
    try {
      const branch = await getWorkBranch(octokit, owner, cfg.repo, repoInfo.default_branch);
      listed = await getCommits(octokit, owner, cfg.repo, since, undefined, branch === repoInfo.default_branch ? undefined : branch, false);
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        console.log(`channel-commits: ${label} — 레포가 비어 있습니다`);
        continue;
      }
      throw e;
    }
    const skip = new Set(cfg.skip ?? []);
    const commits = listed.filter((c) => (!skip.has(c.sha) || (all && dry)) && isMaterialCommit(c) && followsCommitRule(c.message));
    const added = new Map<string, number>();
    let dup = 0;
    let rejected = 0;
    let failed = 0;
    // 오래된 것부터 — 기록 시각 순서로 쌓인다
    for (const c of [...commits].reverse()) {
      const { type, title, caption } = commitToWorklog(c.message);
      if (worklogProblems([caption]).length || (await checkSafety(`${title}\n\n${caption}`)).flags.includes("secret")) {
        rejected++;
        continue;
      }
      const files = await commitFiles(octokit, owner, cfg.repo, c.sha);
      const { images, rest } = splitWorklogFiles(owner, cfg.repo, c.sha, files);
      if (files.length && !rest.length) continue; // 캡처만 올린 커밋
      const targets = channelsForFiles(cfg, rest);
      for (const ch of targets) {
        const record: ChannelRecord = {
          channel: worklogSlug(ch),
          platform: platforms.get(worklogSlug(ch))!,
          postedAt: new Date(c.date).toISOString(),
          // 열쇠를 커밋마다 하나로 정하려는 주소다 — 화면에는 그리지 않는다(작업 기록에는 주소 칸이 없다)
          permalink: `https://github.com/${owner}/${cfg.repo}/commit/${c.sha}`,
          title,
          caption,
          images,
          type,
        };
        if (dry) console.log(`  ${c.sha.slice(0, 8)} → ${ch}  [${type}] ${title}${images.length ? ` · 그림 ${images.length}장` : ""}`);
        else {
          // 그림을 하나라도 못 뜨면 저장하지 않는다 — 다음 시간에 다시 읽는다(저장하면 같은 기록으로 보고 그림을 다시 붙이지 않는다)
          const saved = await storeChannelRecord(record, undefined, { allImages: true });
          if (saved.incomplete) {
            failed++;
            continue;
          }
          if (saved.duplicate) {
            dup++;
            continue;
          }
        }
        added.set(ch, (added.get(ch) ?? 0) + 1);
      }
    }
    const per = [...added].map(([ch, n]) => `${ch} ${n}개`).join(", ") || "없음";
    console.log(`channel-commits: ${label} 커밋 ${commits.length}개 — 새 작업 기록 ${per}${dup ? `, 이미 받은 것 ${dup}개` : ""}${rejected ? `, 문장 검사에 걸려 받지 않은 것 ${rejected}개` : ""}${failed ? `, 그림을 못 받아 다음에 다시 읽을 것 ${failed}개` : ""}${dry ? " (저장 안 함)" : ""}`);
  }
}

if (process.argv[1]?.endsWith("channel-commits.ts")) {
  main().catch((e) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
