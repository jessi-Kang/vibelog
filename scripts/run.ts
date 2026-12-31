/**
 * run.ts — collect → generate → content/ 파일 쓰기.
 *
 * 사용:
 *   npx tsx scripts/run.ts                 # 전체 실행 (ANTHROPIC_API_KEY 필요)
 *   npx tsx scripts/run.ts --collect-only  # 수집 결과만 출력 (생성·쓰기 없음, 디버깅용)
 *   npx tsx scripts/run.ts --projects-only # 새 프로젝트 인식만 — 프로젝트 목록이
 *                                          # 바뀌었을 때만 projects.json을 다시 쓴다.
 *                                          # 글·쇼츠·state는 건드리지 않는다 (짧은 주기 배치용)
 */
import { withGreeting } from "./greeting";
import { lastWork } from "../lib/last-work";
import { publishedAt } from "./published-at";
import { checkDevlogs } from "./check-markdown";
import fs from "node:fs";
import path from "node:path";
import * as step from "./step-log";
import matter from "gray-matter";
import { collectRepoDocs } from "./repo-docs";
import { MIN_HUMAN_COMMITS, collect, getCommits, getMergedPRs, getOwner, getReadme, HOURS_DAYS, isMaterialCommit, type RepoActivity, type State } from "./collect";
import {
  generateDevlog,
  reviewGrounding,
  postContext,
  type Readability,
  translateCommitLines,
  translateLine,
} from "./generate";
import { generateFigures } from "./figures";
import { choosePhotos, collectShots, fmtPhotos, MAX_PER_NIGHT, MAX_PER_POST } from "./photos";
import { fileLinkProblems } from "./post-links";
import { bodyBlocks, bodyShotsMissing, titleShotMissing } from "./title-shot";
import { cleanPhotos, cleanVideos } from "../lib/post-video";
import { fmtTally, sumTally, takeUsage } from "./usage";
import { runChannelLogs } from "./channel-log";
import { runLabLogs } from "./lab-log";
import { writeRunSections } from "./run-log";
import { fmtNum } from "../lib/format";
import { getDevlog, getDevlogs, getProject, parseSections, recentPosts, includeHiddenProjects } from "../lib/content";
import { hasRealFail } from "../lib/has-fail";
import { alignNewsShas } from "../lib/news-commits";
import { runShorts } from "./shorts";
import { shortsGate } from "./shorts-gate";
import { NoScreensError, takeListenCheck } from "./script";
import { holdLine, holdPost, publishHits } from "./style-hold";
import { checkSafety, checkSafetyMany, fmtSafety, inputFlags, SafetyBlockError, withoutTrailers, type SafetyKind } from "./safety";
import { followsCommitRule } from "./commit-rule";
import { planNameIfChanged, type PlanName } from "./plan-name";
import { enoughForPost, githubClient } from "./collect";
import { fmtReadability } from "./readability";
import { blobDel, blobDelPrefix } from "./blob-cache";
import { purgeArt } from "./art";
import type { Grounding } from "./generate";
import { checkDemoScreens } from "./check-screens";
import { hideHosts, isPublicStatus, savePrivateHomepages } from "./homepage";
import { pickAbout } from "../lib/project-about";
import { assignColors } from "../lib/project-color";
import { writePublicProjects } from "./public-projects";
import { BY_HAND_HIDDEN, assignAliases } from "../lib/hidden-projects";
import { safeIcon } from "../lib/project-icon";
import { Octokit } from "@octokit/rest";
import {
  checkIntro,
  composeIntro,
  hasIntro,
  writeIntroFigures,
  writeIntroPost,
  type Intro,
} from "./intro";

// 파이프라인은 사이트에서 잠시 숨긴 프로젝트(lib/hidden-projects.ts)도 전부 본다
includeHiddenProjects();

/** 홈의 "지난 실행"에 찍히는 한 줄 — content/run.json */
type RunLine = { text: string; textEn?: string; kind?: "cmd" | "ok" | "fail" };

/**
 * 안전 검사 ① — 커밋·PR·세션 요약을 AI에게 넘기기 전에 본다. 비밀 키나 AI에게 끼워 넣은
 * 지시가 걸린 것은 글 재료와 글 페이지의 커밋 목록에서 뺀다. 빼고 나서 글을 쓸 만한
 * 커밋이 5개 아래로 줄면 그날은 쓰지 않는다 (처리 위치를 옮기지 않으므로 다음 밤에 다시 본다).
 */
async function screenInput(a: RepoActivity): Promise<{ material: RepoActivity | null; line: RunLine }> {
  const texts = [
    ...a.commits.map((c) => withoutTrailers(c.message)),
    ...a.mergedPRs.map((p) => `${p.title}\n${p.body}\n${p.commits.map((c) => c.message).join("\n")}`),
    ...a.devlogFiles.map((f) => f.content),
    ...(a.docs ?? []).map((d) => d.text),
  ];
  const v = await checkSafetyMany(texts);
  const bad = (i: number) => inputFlags(v[i]).length > 0;
  const nc = a.commits.length;
  const np = a.mergedPRs.length;
  const commits = a.commits.filter((_, i) => !bad(i));
  const mergedPRs = a.mergedPRs.filter((_, i) => !bad(nc + i));
  const devlogFiles = a.devlogFiles.filter((_, i) => !bad(nc + np + i));
  // 뺀 커밋을 설명하던 문단도 같이 뺀다
  const docs = (a.docs ?? []).filter((d, i) => !bad(nc + np + a.devlogFiles.length + i) && commits.some((c) => c.sha === d.sha));
  const removed = texts.length - commits.length - mergedPRs.length - devlogFiles.length - docs.length;
  const kinds = [...new Set(v.flatMap((x) => inputFlags(x)))] as SafetyKind[];
  const tokens = v.reduce((s, x) => s + x.tokens, 0);
  const jevDown = v.some((x) => x.jevError);
  const id = a.repo;
  const tail = `${jevDown ? " · Jev를 못 불러 모양 규칙만으로 봄" : ""}${tokens ? ` · Jev 토큰 ${fmtNum(tokens)}` : ""}`;
  const tailEn = `${jevDown ? " · Jev unavailable, rules only" : ""}${tokens ? ` · Jev tokens ${fmtNum(tokens)}` : ""}`;
  if (removed === 0) {
    return {
      material: a,
      line: { text: `safety   · ${id} 재료 ${texts.length}개 통과${tail}`, textEn: `safety   · ${id} ${texts.length} inputs passed${tailEn}` },
    };
  }
  const material = { ...a, commits, mergedPRs, devlogFiles, docs };
  const enough = enoughForPost(commits.filter((c) => followsCommitRule(c.message)).length);
  return {
    material: enough ? material : null,
    line: {
      text: `safety   · ${id} 재료 ${removed}개를 뺐습니다 — ${fmtSafety(kinds)}${enough ? "" : " · 남은 커밋으로는 글을 쓰지 않습니다"}${tail}`,
      textEn: `safety   · ${id} removed ${removed} input${removed === 1 ? "" : "s"} — ${kinds.join(", ")}${enough ? "" : " · not enough left for a post"}${tailEn}`,
      kind: "fail",
    },
  };
}

/**
 * 읽기·듣기 검사 결과를 홈 "지난 실행"에 한 줄로 — 원고가 다시 쓰였는지, 몇
 * 문장이 걸렸는지 로그를 안 열고 보이게. 검사가 실패해도 글·영상은 나갔으므로
 * fail은 검사를 못 한 경우에만 붙인다.
 */
/** "ground · repo/date 커밋 메시지보다 구체적인 문장 2개, 다시 쓴 뒤 남은 것 0개" — 문장은 적지 않는다 */
function groundLine(id: string, g: Grounding): RunLine {
  const used = takeUsage("ground");
  const tail = used ? ` · ${fmtTally(used)}` : "";
  const tailEn = used ? ` · ${fmtTally(used, "en")}` : "";
  if (g.before == null) return { text: `ground   · ${id} 검사 못 함${tail}`, textEn: `ground   · ${id} check failed${tailEn}`, kind: "fail" };
  if (g.before === 0) return { text: `ground   · ${id} 커밋 메시지보다 구체적인 문장 없음${tail}`, textEn: `ground   · ${id} nothing beyond the commits${tailEn}` };
  const after = g.after == null ? "다시 검사 못 함" : `남은 것 ${g.after}개`;
  const afterEn = g.after == null ? "recheck failed" : `${g.after} left`;
  return { text: `ground   · ${id} 커밋 메시지보다 구체적인 문장 ${g.before}개, 다시 쓴 뒤 ${after}${tail}`, textEn: `ground   · ${id} ${g.before} beyond the commits, after rewrite ${afterEn}${tailEn}` };
}

function checkLine(
  label: "review " | "listen ",
  id: string,
  r: Readability | undefined,
  stage: "review" | "listen",
): RunLine {
  const used = takeUsage(stage);
  const tail = used ? ` · ${fmtTally(used)}` : "";
  const tailEn = used ? ` · ${fmtTally(used, "en")}` : "";
  if (!r) return { text: `${label}  · ${id} 검사 기록 없음${tail}`, textEn: `${label}  · ${id} no check record${tailEn}` };
  const f = fmtReadability(r);
  return {
    text: `${label}  · ${id} ${f.ko}${tail}`,
    textEn: `${label}  · ${id} ${f.en}${tailEn}`,
    ...(r.error && !r.rewritten ? { kind: "fail" as const } : {}),
  };
}

const CONTENT_DIR = path.join(process.cwd(), "content");
const STATE_FILE = path.join(CONTENT_DIR, "state.json");
const PROJECTS_FILE = path.join(CONTENT_DIR, "projects.json");
const HOURS_FILE = path.join(CONTENT_DIR, "commit-hours.json");

/** 화면의 "오늘" — countsDate·오늘 커밋 창. 벽시계 KST 날짜 그대로다.
 *  채널로그·랩로그 날짜도 이것이다 — 원료가 모이면 바로 쓰므로 "그 밤"이 아니라 쓴 날짜를 단다 (12/14) */
function todayKST(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 글·쇼츠의 날짜 버킷 — "그 밤의 날짜".
 *
 * 벽시계 KST 날짜를 쓰다가 하루가 밀렸다. GitHub cron이 제때 안 돈다:
 * 실측으로 14:00 UTC 예정 회차가 17:27에 돌았고(+3시간 27분), 아예 건너뛴
 * 날도 있었다. 23:00 회차가 KST 자정을 넘겨 돌면 그날 글이 다음 날짜로
 * 찍힌다 — 2026-09-11 글이 02:52에 발행돼 그날 낮 작업이 통째로 빠진 사고.
 *
 * 10시간을 빼서 "새벽에 돈 회차는 어젯밤 회차"로 친다. 12/14부터 하루치 실행은 새벽 4시에 돈다 —
 * 새벽까지 작업하는 날이 많아 23:00에 돌면 그 뒤 커밋이 다음 날 글로 넘어갔다. 4시 정시 실행도,
 * 예비 회차가 몇 시간 밀린 실행도 전날 날짜 글로 들어간다. 오전 10시 뒤에 수동으로 돌리면
 * 그날 날짜 그대로다 (경계는 KST 10:00, 23:00에 돌던 때는 06:00).
 */
const NIGHT_SHIFT_HOURS = 10;
export function publishDateKST(now = Date.now()): string {
  return new Date(now + (9 - NIGHT_SHIFT_HOURS) * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** 마지막 run.ts 실행 시각 — run.json의 at. regen·백필이 남긴 기록은 세지 않는다 */
function lastRunTsAt(): number {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "run.json"), "utf8"));
    const cmd = r.lines?.[0]?.text ?? "";
    if (!/scripts\/run\.ts$/.test(cmd)) return 0;
    return new Date(r.at).getTime() || 0;
  } catch {
    return 0;
  }
}

function loadState(): State {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

/** Vercel이 붙여 주는 기본 주소인가 — 자기 도메인이 아니다 */
export function isVercelDefault(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

/** 공개 파일에 써도 되는 주소 — live일 때만 (scripts/homepage.ts) */
function publicHomepageOf(a: RepoActivity): string | undefined {
  return a.homepage && isPublicStatus(a.vibelogJson?.status ?? autoStatus(a)) ? a.homepage : undefined;
}

function autoStatus(
  a: RepoActivity,
): "building" | "preview" | "live" | "resting" {
  // GitHub Release 발행이 "다 만들었다"는 선언이다. 배포 주소가 있다는 것만으로 preview를 붙이던
  // 때는 아직 만드는 중인 거짓말 탐정이 다 만든 것처럼 보였다 (10/17, 시안
  // docs/project-status-and-private.html).
  //   Release + 자기 도메인 → live (다 만들고 공개)
  //   Release, 자기 도메인 없음(주소 없음·*.vercel.app) → preview (다 만들었지만 공개 전)
  //   Release 없음 + 14일 안에 커밋 → building, 14일 넘게 조용하면 resting
  // 다 만든 것(live·preview)은 다시 커밋이 쌓여도 그대로다. 강제 지정은 vibelog.json status.
  // live일 때만 화면에 주소를 건다 (lib/public-homepage.ts).
  if (a.released) return a.homepage && !isVercelDefault(a.homepage) ? "live" : "preview";
  const days = (Date.now() - new Date(a.pushedAt).getTime()) / 86400000;
  return days <= 14 ? "building" : "resting";
}

async function updateProjects(
  activities: RepoActivity[],
  /** 이 실행에서 쓴 소개 글 — 서비스 이름과 프로젝트 설명을 projects.json에 적는다 */
  intros: Map<string, Intro> = new Map(),
  /** 이 실행에서 바뀐 기획서가 정한 서비스 이름 (scripts/plan-name.ts) */
  planNames: Map<string, PlanName> = new Map(),
): Promise<void> {
  // 설명 번역 캐시 — 원문이 안 바뀐 레포는 이전 번역을 재사용한다 (API 절약)
  const prev = new Map<
    string,
    {
      description?: string;
      descriptionEn?: string;
      color?: string;
      serviceName?: string;
      serviceNameEn?: string;
      about?: string;
      aboutEn?: string;
      aboutFromRepo?: boolean;
      icon?: unknown;
      alias?: string;
      lastActivity?: string;
      lastWorkAt?: string;
    }
  >();
  try {
    for (const p of JSON.parse(fs.readFileSync(PROJECTS_FILE, "utf8"))) {
      prev.set(p.slug, p);
    }
  } catch {
    // 첫 실행 — 캐시 없음
  }
  const descriptionEn = new Map<string, string>();
  for (const a of activities) {
    if (!a.description) continue;
    const cached = prev.get(a.repo);
    if (cached?.description === a.description && cached.descriptionEn) {
      descriptionEn.set(a.repo, cached.descriptionEn);
      continue;
    }
    // 사이트가 EN 모드일 때 카드 설명도 영어로. 번역 실패가
    // 발행을 막지 않게 격리 — 없으면 UI가 ko로 폴백한다.
    try {
      descriptionEn.set(a.repo, await translateLine(a.description));
    } catch (err) {
      console.warn(`- ${a.repo} 설명 번역 실패 (ko로 폴백):`, err);
      if (cached?.descriptionEn)
        descriptionEn.set(a.repo, cached.descriptionEn);
    }
  }

  // 프로젝트 식별색 — 한 번 정한 색은 그대로 두고 새 프로젝트만 빈 색을 받는다 (lib/project-color.ts)
  const colors = assignColors(
    activities.map((a) => a.repo),
    Object.fromEntries([...prev].map(([slug, p]) => [slug, p.color])),
  );
  // 숨긴 프로젝트(topic vibelog-hidden, 또는 손으로 적어 둔 목록)의 별칭 글자 — 한 번 정하면 이어받는다
  const isHidden = (a: RepoActivity) => a.hidden || BY_HAND_HIDDEN.has(a.repo);
  const aliases = assignAliases(
    activities.filter(isHidden).map((a) => a.repo),
    Object.fromEntries([...prev].map(([slug, p]) => [slug, p.alias])),
  );
  // 소개 글이 코드에서 찾은 서비스 이름·프로젝트 설명 — 한 번 적으면 이어받는다 (scripts/intro.ts)
  const introOf = (repo: string) => {
    const it = intros.get(repo);
    const p = prev.get(repo);
    const plan = planNames.get(repo);
    // 기획서가 새 이름을 정했는데 영어 이름은 없으면 — 이름이 그대로일 때만 예전 영어 이름을 둔다
    const planEn = plan && (plan.nameEn ?? (plan.name === p?.serviceName ? p?.serviceNameEn : plan.name));
    return {
      serviceName: it?.name ?? plan?.name ?? p?.serviceName,
      serviceNameEn: it?.nameEn ?? planEn ?? p?.serviceNameEn,
      // 아이콘도 한 번 정하면 그대로 — 소개 글이 다시 고를 때만 바뀐다
      icon: safeIcon(it?.icon ?? p?.icon),
    };
  };
  const projects = activities.map((a) => {
    const intro = introOf(a.repo);
    // 만든 사람이 고친 GitHub 설명이 소개 글의 문장보다 앞선다 (lib/project-about.ts)
    const about = pickAbout(
      prev.get(a.repo),
      { description: a.description, descriptionEn: descriptionEn.get(a.repo) },
      intros.get(a.repo),
    );
    // 화면 이름 — vibelog.json name > 기획서가 정한 이름(소개 글·plan-name.ts) > 화면에서 찾은 이름 > 레포 이름
    const name = a.vibelogJson?.name ?? intro.serviceName ?? a.repo;
    const nameEn = a.vibelogJson?.name ? undefined : intro.serviceNameEn;
    const work = lastWork(a.commitTimes, prev.get(a.repo), a.pushedAt);
    return {
    slug: a.repo,
    ...(colors[a.repo] ? { color: colors[a.repo] } : {}),
    name,
    ...(nameEn ? { nameEn } : {}),
    ...(intro.serviceName ? { serviceName: intro.serviceName } : {}),
    ...(intro.serviceNameEn ? { serviceNameEn: intro.serviceNameEn } : {}),
    ...about,
    ...(intro.icon ? { icon: intro.icon } : {}),
    description: a.description,
    ...(descriptionEn.has(a.repo)
      ? { descriptionEn: descriptionEn.get(a.repo) }
      : {}),
    status: (a.vibelogJson?.status === "paused" ? "resting" : a.vibelogJson?.status) ?? autoStatus(a),
    stack: a.vibelogJson?.stack ?? (a.language ? [a.language] : []),
    repoUrl: a.repoUrl,
    // 비공개 레포는 사이트가 GitHub 링크(레포·커밋)를 걸지 않는다 — 방문자에게는 404 화면이다
    private: Boolean(a.private),
    // 읽은 브랜치가 기본 브랜치가 아니면 적는다 — 홈·프로젝트의 실시간 커밋 수가 같은 곳을 센다 (lib/work-branch.ts)
    ...(a.branch ? { branch: a.branch } : {}),
    // 주소는 live일 때만 공개 파일에 쓴다 — 이 레포는 공개라 projects.json도 공개다.
    // 녹화용 실제 주소는 .private/에 따로 둔다 (scripts/homepage.ts)
    ...(publicHomepageOf(a) ? { homepage: publicHomepageOf(a) } : {}),
    ...(a.language ? { language: a.language } : {}),
    // 마지막 사람 커밋의 날짜와 시각 — 카드의 날짜·순서·쉬는 기준과 첫 카드 고르기가 쓴다 (lib/last-work.ts)
    ...work,
    weekCommits: a.weekCommits,
    todayCommits: a.todayCommits,
    totalCommits: a.totalCommits,
    // 이 카운트들이 어느 날(KST) 기준인지 — 화면이 "오늘 커밋"을 보여줄 때
    // 방문 시점의 오늘과 비교해, 자정이 지났으면 0부터 다시 센다
    countsDate: todayKST(),
    // 쇼츠 테마 — script.ts가 이 값을 읽어 렌더에 넘긴다
    ...(a.theme ? { theme: a.theme } : {}),
    // topic vibelog-hidden — 사이트가 이름·글·쇼츠를 숨긴다. topic을 떼면 다음 인식(1시간 안)에 다시 보인다
    // 방문자에게는 이름 대신 "미공개 <alias>"로 보인다 (lib/hidden-projects.ts)
    ...(isHidden(a) ? { hidden: true, alias: aliases[a.repo] } : {}),
    };
  });
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2) + "\n");
  writePublicProjects();
  // 녹화용 실제 주소 (live 전 주소 포함) — 커밋하지 않는 파일. 같은 실행의 쇼츠가 읽는다
  savePrivateHomepages(
    Object.fromEntries(activities.filter((a) => a.homepage).map((a) => [a.repo, a.homepage as string])),
  );
}

function devlogPath(repo: string, date: string): string {
  return path.join(CONTENT_DIR, "devlog", repo, `${date}.md`);
}

/** projects.json에 지금 적힌 서비스 이름 */
function prevServiceName(repo: string): string | undefined {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "projects.json"), "utf8")) as { slug: string; serviceName?: string }[];
    return list.find((p) => p.slug === repo)?.serviceName;
  } catch {
    return undefined;
  }
}

/** 소개 글 파일인가 (frontmatter intro: true) */
function isIntroFile(file: string): boolean {
  return fs.existsSync(file) && matter(fs.readFileSync(file, "utf8")).data.intro === true;
}

/** frontmatter manual: true인 파일은 파이프라인이 덮어쓰지 않는다 */
function isProtected(file: string): boolean {
  if (!fs.existsSync(file)) return false;
  try {
    return matter(fs.readFileSync(file, "utf8")).data.manual === true;
  } catch {
    return false;
  }
}

/** 그림(삽화·사진)을 놓을 수 있는 섹션 */
function pictureSections(d: { ko: string; en: string }) {
  // 삽질 섹션이 "없었습니다"뿐이면 페이지가 그 본문을 접는다 — 거기 그린 삽화는
  // 화면에 안 나온다. 그리지 않는다 (9/21 apart에서 1장이 그렇게 사라졌다).
  const ko = parseSections(d.ko);
  const en = parseSections(d.en);
  // 그 밖의 소식은 두 문장짜리 소식들이라 삽화 자리가 아니다
  delete ko.news;
  delete en.news;
  if (!hasRealFail(ko.fail)) {
    delete ko.fail;
    delete en.fail;
  }
  return { ko, en };
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return [];
  }
}

/** 이 실행에서 모델에 보인 사진 수 — 하룻밤 상한 */
let photosTonight = 0;

/**
 * 글 사진 — 레포의 devlog-shots/ 캡처에서 고른다 (scripts/photos.ts). 삽화 다음에 돌려 같은 문단을 피한다.
 * 파일은 <date>.photos.json이고, 사람이 쓰는 videos.json은 건드리지 않는다. 글을 새로 썼으므로 지난 사진의 자리는
 * 맞지 않는다 — 고른 사진이 없거나 실패하면 옛 파일을 지운다. 이 단계의 실패는 글 발행을 막지 않는다.
 * 글에서 빠진 지난 사진의 주소를 돌려준다.
 */
async function writePhotos(
  octokit: Octokit,
  date: string,
  d: { title: string; ko: string; en: string; stories?: string[][]; titleScreen?: string; bodyScreens?: string[][] },
  a: RepoActivity,
  runLines: RunLine[],
): Promise<string[]> {
  const id = `${a.repo}/${date}`;
  const base = devlogPath(a.repo, date).replace(/\.md$/, "");
  const file = `${base}.photos.json`;
  const old = cleanPhotos(readJson(file));
  let next: typeof old = [];
  try {
    // 올릴 곳이 없으면 모델도 부르지 않는다
    if (!process.env.BLOB_READ_WRITE_TOKEN) return old.map((p) => p.src);
    const figures = readJson(`${base}.figures.json`) as { section: string; after: number }[];
    const r = await choosePhotos(d.title, pictureSections(d), [...figures, ...cleanVideos(readJson(`${base}.videos.json`))], {
      collect: async () => {
        const got = await collectShots(octokit, a, Math.min(MAX_PER_POST, MAX_PER_NIGHT - photosTonight), d.stories);
        photosTonight += got.shots.length;
        return got;
      },
      // 비공개 레포는 사진 설명도 글처럼 커밋 메시지보다 구체적인지 본다
      ...(a.private ? { ground: (ko: string) => reviewGrounding(a, { title: "", titleEn: "", ko, en: "" } as Parameters<typeof reviewGrounding>[1]) } : {}),
    }, d.titleScreen, bodyBlocks(d.ko, d.bodyScreens).filter((b) => b.screen));
    next = r.photos;
    const gone = old.map((p) => p.src).filter((src) => !next.some((p) => p.src === src));
    if (!r.found) return gone;
    // 설명 검사(ground)의 토큰도 이 줄에 더한다 — 두면 다음 레포의 ground 줄에 섞인다
    const used = sumTally(takeUsage("photos"), takeUsage("ground"));
    const line = fmtPhotos(r);
    console.log(`- ${id} 사진 ${line.ko}`);
    runLines.push({
      text: ["photos   ·", id, line.ko, fmtTally(used) && `· ${fmtTally(used)}`].filter(Boolean).join(" "),
      textEn: ["photos   ·", id, line.en, fmtTally(used, "en") && `· ${fmtTally(used, "en")}`].filter(Boolean).join(" "),
    });
    return gone;
  } catch (err) {
    // 오류 문구는 적지 않는다 — 로그는 공개고, 요청 주소에 레포 안 이름이 들어 있을 수 있다
    const e = err as { name?: string; status?: number };
    console.error(`- ${id} 사진 실패 (글 발행에는 영향 없음): ${e.name ?? "오류"} ${e.status ?? ""}`);
    takeUsage("photos");
    takeUsage("ground");
    runLines.push({ text: `photos   · ${id} 실패 — 글은 그대로 발행`, textEn: `photos   · ${id} failed — post published without photos`, kind: "fail" });
    return old.map((p) => p.src);
  } finally {
    if (next.length) fs.writeFileSync(file, JSON.stringify(next, null, 1) + "\n");
    else if (old.length || fs.existsSync(file)) fs.rmSync(file, { force: true });
    // 화면 이름은 적지 않는다 — 실행 기록은 공개다. 빠진 캡처는 아침 세션이 찍어 넣는다 (scripts/title-shot.ts list)
    if (titleShotMissing(devlogPath(a.repo, date)))
      runLines.push({ text: `photos   · ${id} 제목에 나온 화면의 캡처가 없습니다`, textEn: `photos   · ${id} no capture of the screen in the title`, kind: "fail" });
    // 다른 글을 언급한 자리의 링크 — 문장은 적지 않고 수만 남긴다. 아침 세션이 단다 (scripts/post-links.ts)
    const links = fileLinkProblems(devlogPath(a.repo, date)).length;
    if (links)
      runLines.push({ text: `links    · ${id} 다른 글을 가리키는 링크를 확인할 곳이 ${links}곳 있습니다`, textEn: `links    · ${id} ${links} link${links === 1 ? "" : "s"} to other posts to check`, kind: "fail" });
    const bare = bodyShotsMissing(devlogPath(a.repo, date));
    if (bare)
      runLines.push({ text: `photos   · ${id} 본문이 말하는 화면 ${bare}곳에 캡처가 없습니다`, textEn: `photos   · ${id} ${bare} screen${bare === 1 ? "" : "s"} in the body without a capture`, kind: "fail" });
  }
}

/**
 * 글 삽화 — 글이 다 써진 뒤 그린다. 검증에 걸린 삽화는 그것만 빼고 글은
 * 그대로 낸다 (실행 기록에 warn). 이 단계의 실패는 글 발행을 막지 않는다.
 * 파일은 <date>.figures.json — 삽화가 없으면 옛 파일도 지운다 (재실행 때
 * 지난 그림이 새 글에 붙어 나가면 안 된다).
 */
async function writeFigures(
  repo: string,
  date: string,
  d: { title: string; ko: string; en: string },
  runLines: RunLine[],
): Promise<void> {
  const file = devlogPath(repo, date).replace(/\.md$/, ".figures.json");
  try {
    const { figures, dropped } = await generateFigures(d.title, pictureSections(d));
    for (const why of dropped) {
      console.warn(`- ${repo}/${date} 삽화 제외: ${why}`);
      runLines.push({
        text: `warn     · ${repo}/${date} 삽화 제외 — ${why}`,
        textEn: `warn     · ${repo}/${date} figure dropped — ${why}`,
      });
    }
    if (figures.length) {
      fs.writeFileSync(file, JSON.stringify(figures, null, 1) + "\n");
    } else if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
    // 토큰을 같이 남긴다 — 비용은 여기서만 정확히 센다 (out에는 thinking이 든다).
    // 어림값이 실측의 1/3이었다: 보이는 SVG 뒤에 그 3–4배의 생각이 있었다.
    // 다른 단계와 같은 tally를 쓴다 — 삽화 줄에만 cache가 빠져 있었다 (9/21 실측:
    // 로그에는 cache read 1,637이 찍히는데 홈 줄에는 in/out뿐이었다).
    const used = takeUsage("figures");
    const tok = fmtTally(used);
    console.log(`- ${repo}/${date} 삽화 ${figures.length}장 (${tok})`);
    runLines.push({
      text: `figures  · ${repo}/${date} ${figures.length}장 · ${tok}`,
      textEn: `figures  · ${repo}/${date} ${figures.length} figure${figures.length === 1 ? "" : "s"} · ${fmtTally(used, "en")}`,
    });
  } catch (err) {
    console.error(`- ${repo}/${date} 삽화 실패 (글 발행에는 영향 없음):`, err);
    runLines.push({
      text: `figures  · ${repo}/${date} 실패 — 글은 그대로 발행`,
      textEn: `figures  · ${repo}/${date} failed — post published without figures`,
      kind: "fail",
    });
  }
}

async function writeDevlog(
  repo: string,
  date: string,
  d: {
    title: string;
    titleEn: string;
    summary?: string;
    summaryEn?: string;
    ko: string;
    en: string;
    failStory?: boolean;
    shortWorthy?: boolean;
    continues?: string | null;
    news?: string[][];
    titleScreen?: string;
    bodyScreens?: string[][];
  },
  a: RepoActivity,
): Promise<void> {
  const file = devlogPath(repo, date);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // 원료 메타 — "AI가 커밋 N개로 작성" 표기와 본문의 "원료 · git log"에 쓰인다.
  // 자르지 않는다: "커밋 16개로 썼다"면서 원료에 8개만 보이면 말이 안 맞는다.
  // 화면 쪽이 10개 이상은 접어서 보여준다.
  const shas = a.commits.map((c) => [
    c.sha.slice(0, 7),
    c.message.split("\n")[0],
  ]);
  // 소식마다 든 커밋 — 재료에 있는 해시만 남기고 소식 끝 커밋 수를 그 개수로 맞춘다 (lib/news-commits.ts)
  const aligned = alignNewsShas(d.ko, d.en, d.news, new Set(a.commits.map((c) => c.sha.slice(0, 7))));

  // EN 모드용 커밋 메시지 번역 — 같은 날 재실행에서 이미 번역된 sha는
  // 기존 파일에서 재사용하고, 새 것만 번역한다. 실패해도 발행은 계속.
  const cached = new Map<string, string>();
  const msgBySha = new Map(shas.map(([sha, msg]) => [sha, msg]));
  const untranslated = (sha: string, en: string) => /[가-힣]/.test(en) && en === msgBySha.get(sha);
  try {
    const old = matter(fs.readFileSync(file, "utf8")).data;
    if (Array.isArray(old.shasEn)) {
      for (const s of old.shasEn) {
        // 한국어 제목이 그대로 저장된 값은 옮기지 못한 것이라 다시 옮긴다
        if (Array.isArray(s) && s.length >= 2 && !untranslated(String(s[0]), String(s[1])))
          cached.set(String(s[0]), String(s[1]));
      }
    }
  } catch {
    // 파일 없음 — 캐시 없음
  }
  const missing = shas.filter(([sha]) => !cached.has(sha));
  try {
    const translated = await translateCommitLines(
      missing.map(([, msg]) => msg),
    );
    missing.forEach(([sha], i) => {
      if (translated[i] && !untranslated(sha, translated[i])) cached.set(sha, translated[i]);
    });
  } catch (err) {
    console.warn(`- ${repo}/${date} 커밋 메시지 번역 실패 (ko로 폴백):`, err);
  }
  const shasEn = shas
    .filter(([sha]) => cached.has(sha))
    .map(([sha]) => [sha, cached.get(sha)]);

  // 커밋을 PR 제목 아래 묶는다 (12/13) — PR은 작업 한 건이라 제목 한 줄이 그 아래 커밋들이 무슨
  // 일이었는지 말한다. PR 수만 세던 때(prs)는 Claude가 작업마다 열고 바로 병합하는 PR이라
  // 방문자에게 뜻이 없었다. PR은 대부분 스쿼시로 병합돼 main에는 커밋 하나만 남으므로,
  // PR 브랜치의 원래 커밋을 같이 적어 화면이 그 커밋들을 제목 아래 펼친다.
  // 이 글의 커밋이 들어 있는 PR만 적고, 원래 커밋이 하나뿐인 PR은 화면이 묶지 않는다.
  const inPost = new Set(shas.map(([sha]) => sha));
  const pulls = a.mergedPRs
    .map((p) => ({ p, own: [...new Set(p.shas.map((x) => x.slice(0, 7)))].filter((x) => inPost.has(x)) }))
    .filter(({ own }) => own.length > 0)
    .sort((x, y) => x.p.number - y.p.number);
  const oldPullEn = new Map<number, string>();
  try {
    const old = matter(fs.readFileSync(file, "utf8")).data;
    if (Array.isArray(old.pulls))
      for (const g of old.pulls) {
        if (!Array.isArray(g)) continue;
        if (g[2]) oldPullEn.set(Number(g[0]), String(g[2]));
        if (Array.isArray(g[4])) for (const c of g[4]) if (Array.isArray(c) && c[2] && c[2] !== c[1]) cached.set(String(c[0]), String(c[2]));
      }
  } catch {
    // 파일 없음
  }
  // 앞 PR의 브랜치 위에서 이어 만든 PR은 앞 PR의 커밋까지 같이 딸려 온다 — 앞 PR에 이미 펼친
  // 커밋은 뒤 PR에서 뺀다 (번호 순서로 본다)
  const used = new Set<string>();
  for (const x of pulls) {
    x.p = { ...x.p, commits: x.p.commits.filter((c) => !used.has(c.sha)) };
    for (const c of x.p.commits) used.add(c.sha);
  }
  // 커밋 하나짜리 PR도 원래 커밋을 적는다 — main의 스쿼시 커밋 제목은 PR 제목이라 타입이 빠진
  // 것이 있었다(12/13). 화면은 그 커밋 메시지를 쓴다
  const grouped = pulls.filter(({ p }) => p.commits.length > 0);
  const titleNeed = grouped.filter(({ p }) => p.commits.length > 1 && !oldPullEn.has(p.number));
  const innerNeed = grouped.flatMap(({ p }) => p.commits).filter((c) => !cached.has(c.sha.slice(0, 7)));
  try {
    const translated = await translateCommitLines([
      ...titleNeed.map(({ p }) => p.title),
      ...innerNeed.map((c) => c.message.split("\n")[0]),
    ]);
    titleNeed.forEach(({ p }, i) => {
      if (translated[i]) oldPullEn.set(p.number, translated[i]);
    });
    innerNeed.forEach((c, i) => {
      const en = translated[titleNeed.length + i];
      if (en) cached.set(c.sha.slice(0, 7), en);
    });
  } catch (err) {
    console.warn(`- ${repo}/${date} PR 제목·커밋 번역 실패 (ko로 폴백):`, err);
  }
  const pullRows = pulls.map(({ p, own }) => [
    p.number,
    p.title,
    oldPullEn.get(p.number) ?? "",
    own,
    p.commits.length > 0
      ? p.commits.map((c) => [c.sha.slice(0, 7), c.message.split("\n")[0], cached.get(c.sha.slice(0, 7)) ?? ""])
      : [],
  ]);

  // 인사를 나누는 날이면 글 끝에 그날 인사를 붙인다 (scripts/greeting.ts)
  const body = withGreeting({ ko: aligned.ko, en: aligned.en }, date, repo);
  const frontmatter = [
    "---",
    `title: ${JSON.stringify(d.title)}`,
    `titleEn: ${JSON.stringify(d.titleEn)}`,
    ...(d.summary ? [`summary: ${JSON.stringify(d.summary)}`] : []),
    ...(d.summaryEn ? [`summaryEn: ${JSON.stringify(d.summaryEn)}`] : []),
    `date: "${date}"`,
    `publishedAt: "${publishedAt(file)}"`,
    `repo: ${JSON.stringify(repo)}`,
    `commits: ${a.commits.length}`,
    `failStory: ${d.failStory === true}`,
    ...(typeof d.shortWorthy === "boolean" ? [`shortWorthy: ${d.shortWorthy}`] : []),
    ...(typeof d.titleScreen === "string" ? [`titleScreen: ${JSON.stringify(d.titleScreen)}`] : []),
    ...(d.bodyScreens?.length ? [`bodyScreens: ${JSON.stringify(d.bodyScreens)}`] : []),
    ...(d.continues ? [`continues: "${d.continues}"`] : []),
    ...(pullRows.length > 0 ? [`pulls: ${JSON.stringify(pullRows)}`] : []),
    `shas: ${JSON.stringify(shas)}`,
    ...(shasEn.length > 0 ? [`shasEn: ${JSON.stringify(shasEn)}`] : []),
    ...(aligned.newsShas ? [`newsShas: ${JSON.stringify(aligned.newsShas)}`] : []),
    "---",
  ].join("\n");
  fs.writeFileSync(
    file,
    `${frontmatter}\n\n${body.ko.trim()}\n\n<!-- en -->\n\n${body.en.trim()}\n`,
  );
}

/**
 * 홈 잔디 재료 — 날짜(KST)별 시간대 커밋 수를 content/commit-hours.json에 쌓는다.
 * `{ "2026-09-11": [0시, 1시, ... 23시] }`
 *
 * 매 실행이 최근 HOURS_DAYS일을 통째로 다시 계산해 그 날짜들만 덮는다.
 * 더하지 않고 덮는 이유는 같은 날 재실행 때문이다 — 더하면 두 배가 된다.
 * 그보다 옛 날짜는 건드리지 않아 기록이 계속 쌓인다.
 */
function writeCommitHours(activities: RepoActivity[]): void {
  let hours: Record<string, number[]> = {};
  try {
    hours = JSON.parse(fs.readFileSync(HOURS_FILE, "utf8"));
  } catch {
    // 첫 실행 — 빈 기록에서 시작한다
  }
  const fresh: Record<string, number[]> = {};
  for (const a of activities) {
    // 숨긴 프로젝트(topic vibelog-hidden)도 잔디에는 센다 — 이름이 나오지 않는 숫자라서
    for (const iso of a.commitTimes) {
      const t = new Date(iso);
      if (Number.isNaN(t.getTime())) continue;
      const kst = new Date(t.getTime() + 9 * 3600 * 1000);
      const date = kst.toISOString().slice(0, 10);
      (fresh[date] ??= new Array(24).fill(0))[kst.getUTCHours()] += 1;
    }
  }
  // 다시 센 기간의 시작 — 그 이후 날짜는 이번 계산이 진실이다 (커밋이 0이면 0)
  const from = new Date(
    Date.now() + 9 * 3600 * 1000 - HOURS_DAYS * 24 * 3600 * 1000,
  )
    .toISOString()
    .slice(0, 10);
  for (const date of Object.keys(hours)) {
    if (date >= from) delete hours[date];
  }
  Object.assign(hours, fresh);
  const sorted = Object.fromEntries(
    Object.entries(hours).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.writeFileSync(HOURS_FILE, JSON.stringify(sorted, null, 2) + "\n");
  const total = Object.values(fresh).reduce(
    (n, day) => n + day.reduce((x, y) => x + y, 0),
    0,
  );
  console.log(
    `잔디: 최근 ${HOURS_DAYS}일 커밋 ${total}개 (${Object.keys(fresh).length}일)`,
  );
}

/**
 * 지난 글을 그날 커밋 전부로 다시 쓴다 — `npx tsx scripts/run.ts --rewrite vibelog/2026-10-11`.
 *
 * 수집이 커밋을 20개로 자르던 때 10/11 vibelog 글은 사람 커밋 121개 중 최근 20개만 읽어
 * 댓글 기능 이야기가 통째로 빠졌다. 처리 위치는 이미 지나가서 밤 실행은 그 커밋을 다시 읽지
 * 않는다. 그래서 창을 글에서 되짚는다: 바로 앞 글의 가장 새 커밋 뒤부터 이 글의 가장 새
 * 커밋까지. 날짜·state.json·run.json은 건드리지 않는다. 쇼츠는 워크플로가 이어서
 * 대본부터 다시 만든다 (`rewrite` 입력).
 */
async function rewritePosts(arg: string): Promise<void> {
  const octokit = githubClient();
  const owner = await getOwner(octokit);
  let failed = 0;
  for (const id of arg.split(/[\s,]+/).filter(Boolean)) {
    const [repo, date] = id.split("/");
    const post = repo && date ? getDevlog(repo, date) : undefined;
    const file = post ? devlogPath(repo, date) : "";
    // 내린 글(파일을 지운 글)도 다시 쓸 수 있다 — 그날이 그 레포의 마지막 발행이면 state.json의
    // 처리 위치가 그 글의 마지막 커밋이다 (10/23 단서를 드러내 내린 글을 새 장치로 다시 쓰려고)
    const st = repo ? loadState()[repo] : undefined;
    const lastSha = post?.shas?.[0]?.[0] ?? (!post && st?.lastDate === date ? st.lastSha : undefined);
    if (!lastSha || post?.intro || (post && isProtected(file))) {
      console.error(`- ${id}: 다시 쓸 글이 아니다 (없음·소개 글·manual·원료 없음)`);
      failed++;
      continue;
    }
    // 옛 쇼츠의 영상·포스터·낭독·녹화·대본 초안을 지운다 — 사이트에서 내려도 주소로는 열렸다.
    // 영상은 다시 만들면 덮어쓰지만 낭독·녹화는 대본이 바뀌면 이름이 달라 남는다
    const gone = await blobDelPrefix(`shorts/${repo}/${date}.`).catch((err: Error) => {
      console.warn(`- ${id}: 옛 쇼츠 파일 지우기 실패 — ${err.message}`);
      return 0;
    });
    // 내린 글의 쇼츠 그림 — content/art-purge.json에 적은 그림을 목록과 함께 지우고 비운다
    const purgeFile = path.join(CONTENT_DIR, "art-purge.json");
    let artGone = 0;
    if (fs.existsSync(purgeFile)) {
      const ids: string[] = JSON.parse(fs.readFileSync(purgeFile, "utf8"));
      artGone = await purgeArt(ids).catch(() => 0);
      if (artGone === ids.length) fs.writeFileSync(purgeFile, "[]\n");
    }
    console.log(`- ${id}: 옛 쇼츠 파일 ${gone}개, 그림 ${artGone}장 지움`);
    try {
      const commitDate = async (sha: string) => {
        const { data } = await octokit.rest.repos.getCommit({ owner, repo, ref: sha });
        return data.commit.committer?.date ?? data.commit.author?.date ?? "";
      };
      const prev = getDevlogs(repo)
        .filter((d) => !d.intro && d.date < date && d.shas?.length)
        .sort((x, y) => y.date.localeCompare(x.date))[0];
      const until = await commitDate(lastSha);
      const prevSha = prev?.shas?.[0][0];
      const since = prevSha ? await commitDate(prevSha) : new Date(new Date(until).getTime() - 7 * 86400000).toISOString();
      // 글의 커밋이 있는 브랜치 — 수집이 마지막으로 적은 작업 브랜치 (lib/work-branch.ts)
      // 비공개 레포는 파일 경로를 넘기지 않는다 (collect.ts getCommits의 withFiles)
      const { data: meta } = await octokit.rest.repos.get({ owner, repo });
      const commits = (await getCommits(octokit, owner, repo, since, until, getProject(repo)?.branch, !meta.private))
        .filter(isMaterialCommit)
        .filter((c) => !prevSha || !c.sha.startsWith(prevSha));
      const mergedPRs = (await getMergedPRs(octokit, owner, repo, since)).filter((p) => p.mergedAt <= until);
      console.log(`- ${id}: 창 ${since} – ${until}, 커밋 ${commits.length}개 (지금 글은 ${post?.shas?.length ?? "없음 — 내린 글"}${post ? "개" : ""}), PR ${mergedPRs.length}`);
      const a = {
        repo,
        owner,
        private: meta.private,
        description: getProject(repo)?.description ?? "",
        readme: await getReadme(octokit, owner, repo),
        docs: await collectRepoDocs(octokit, owner, repo, commits),
        commits,
        mergedPRs,
        devlogFiles: [],
      } as unknown as RepoActivity;
      const input = await screenInput(a);
      console.log(input.line.text);
      if (!input.material) throw new Error("안전 검사로 빼고 나니 글을 쓸 커밋이 모자라다");
      const devlog = await generateDevlog(input.material, date, postContext(recentPosts(repo, date), date, repo));
      const out = await checkSafety([devlog.title, devlog.titleEn, devlog.summary ?? "", devlog.summaryEn ?? "", devlog.ko, devlog.en].join("\n\n"));
      if (out.flags.length > 0) throw new SafetyBlockError("글", out.flags);
      if (meta.private && devlog.grounding.before !== 0 && devlog.grounding.after !== 0) {
        throw new Error("커밋 메시지보다 구체적인 문장이 남아 비공개 레포의 글을 다시 쓰지 않았다");
      }
      await writeDevlog(repo, date, devlog, input.material);
      console.log(`- ${id} 다시 씀: ${devlog.title} · ${fmtTally(takeUsage("generate"))}`);
      const styleLeft = publishHits(date, devlogPath(repo, date), devlog);
      if (styleLeft.length) {
        holdPost(id, devlogPath(repo, date), styleLeft);
        console.warn(holdLine(id, styleLeft.length).text);
      }
      await writeFigures(repo, date, devlog, []);
      const photoLines: RunLine[] = [];
      const gonePhotos = await writePhotos(octokit, date, devlog, { ...input.material, branch: getProject(repo)?.branch }, photoLines);
      // 다시 쓴 글에서 빠진 사진은 Blob에서도 지운다 — 사이트에서 내려도 주소로는 열린다 (옛 쇼츠와 같다)
      for (const src of gonePhotos) await blobDel(new URL(src).pathname.slice(1));
      for (const l of photoLines) console.log(l.text);
    } catch (err) {
      failed++;
      console.error(`- ${id} 다시 쓰기 실패:`, err instanceof SafetyBlockError ? err.message : err);
    }
  }
  if (failed > 0) process.exitCode = 1;
}

async function main(): Promise<void> {
  const rewriteAt = process.argv.indexOf("--rewrite");
  if (rewriteAt !== -1) return rewritePosts(process.argv[rewriteAt + 1] ?? "");
  const collectOnly = process.argv.includes("--collect-only");
  const projectsOnly = process.argv.includes("--projects-only");
  const state = loadState();
  const date = publishDateKST();

  // 채널로그·랩로그를 API(Opus)로 지금 쓰기 — 손으로 띄운 Run workflow의 `logs`·`lab` 입력에서만 돈다.
  // 평소에는 둘 다 맥락이 묶일 때 세션이 직접 쓴다 (scripts/channel-source.ts·lab-source.ts, 12/14·12/19).
  // 레포 글·쇼츠는 건드리지 않고, 실행 기록도 그 갈래만 바꾼다
  if (process.argv.includes("--logs-only") || process.argv.includes("--lab-only")) {
    const labOnly = process.argv.includes("--lab-only");
    const cmd = { text: `npx tsx scripts/run.ts ${labOnly ? "--lab-only" : "--logs-only"}`, kind: "cmd" as const };
    const today = todayKST();
    const channelLines: RunLine[] = [cmd];
    const labLines: RunLine[] = [cmd];
    if (!labOnly) {
      try {
        await runChannelLogs(today, channelLines, { write: true });
      } catch (err) {
        console.error("[channel] 단계 실패:", hideHosts(err));
        channelLines.push({ text: "channel  · 실패", textEn: "channel  · failed", kind: "fail" });
      }
    }
    // 랩로그는 손으로 띄운 `lab` 입력에서만 API로 쓴다 — 평소에는 메모를 받은 세션이 직접 쓴다 (scripts/lab-source.ts post)
    if (labOnly) {
      try {
        await runLabLogs(today, labLines);
      } catch (err) {
        console.error("[lab] 단계 실패:", hideHosts(err));
        labLines.push({ text: "lab      · 실패", textEn: "lab      · failed", kind: "fail" });
      }
    }
    writeRunSections(labOnly ? { lab: labLines } : { channel: channelLines });
    for (const l of [...channelLines, ...(labOnly ? labLines : [])]) console.log(l.text);
    return;
  }

  // 정기(cron) 회차 중복 가드 — 백업 회차가 여러 개 걸려 있다.
  // 이 밤의 발행이 이미 끝났으면 뒤따르는 회차는 할 일이 없다.
  // 예전엔 "최근 100분"으로 봤는데, cron이 3시간씩 밀리면서 백업 회차가
  // 그 창을 벗어나 이중 발행·TTS 중복 비용이 났다. 12시간을 보는 이유는
  // 한 밤 안의 회차들(23:00~03:00)은 다 덮으면서, 어제 남은 기록에는
  // 걸리지 않기 위해서다. 수동 Run workflow에는 이 env가 없어 항상 돈다.
  //
  // **날짜 버킷은 보지 않는다.** 처음에는 `lastDate === date`까지 같이 봤는데,
  // 그 틈으로 한 회차가 빠져나갔다 (9/15 실측): 03:00 예정 백업이 3시간 6분
  // 밀려 06:06에 떴고, publishDateKST의 경계가 06:00이라 "9/15 밤" 회차로
  // 계산됐다. 일곱 시간 전에 끝난 9/14 밤 발행은 날짜가 달라 가드에 안 걸렸고,
  // 새벽 여섯 시에 커밋 하나짜리 9/15 글과 영상이 그대로 나갔다 (TTS·렌더
  // 비용 한 번 더). 밤 회차는 24시간 간격이므로 12시간 안에 발행 기록이
  // 있으면 그건 경계가 어느 쪽으로 갈렸든 같은 밤의 중복이다.
  if (process.env.SCHEDULE_GUARD === "1" && !collectOnly && !projectsOnly) {
    const last = Math.max(
      0,
      ...Object.values(state).map((s) =>
        s.lastRun ? new Date(s.lastRun).getTime() : 0,
      ),
    );
    const sinceH = (Date.now() - last) / 3600000;
    if (last > 0 && sinceH < 12) {
      console.log(
        `${sinceH.toFixed(1)}시간 전에 발행함 — 백업 회차 종료 (이번 회차 날짜 ${date})`,
      );
      return;
    }
    // 발행이 없어도 이 밤에 이미 한 번 돌았으면 끝이다. 활동 없는 밤(0 active)은
    // 발행 기록이 안 남아 백업 슬롯 넷이 전부 돌았다 — 9/18·19에 하루 6–8번,
    // 매번 run.json만 바꿔 커밋·배포했다. 마지막 run.ts 실행(run.json의 at)이
    // 12시간 안이면 같은 밤이다. 수동 실행·regen은 SCHEDULE_GUARD가 없으니 안 걸린다.
    const lastRunAt = lastRunTsAt();
    const sinceRunH = (Date.now() - lastRunAt) / 3600000;
    if (lastRunAt > 0 && sinceRunH < 12) {
      console.log(
        `${sinceRunH.toFixed(1)}시간 전에 이미 돌았음(활동 없음) — 백업 회차 종료`,
      );
      return;
    }
  }

  if (projectsOnly) {
    // 짧은 주기 인식 배치 (projects.yml) — 새 프로젝트가 밤 23:00까지 기다리지
    // 않고 카드로 뜨게 한다. 카드의 "얼굴" 메타(목록·설명·홈페이지·상태·스택·
    // 테마·이름)가 바뀐 경우에만 다시 쓴다. 커밋 수·마지막 활동 같은 매번
    // 바뀌는 숫자는 비교에서 빼서 30분마다 커밋·배포가 나는 것을 막는다 —
    // 그 숫자들 갱신은 밤 일반 실행 몫. (slug만 비교했더니 레포 설명을 나중에
    // 채운 게 반영되지 않았다 — apart가 실제로 그랬다.)
    const activities = await collect(state, date);
    const prev = new Map<string, Record<string, unknown>>();
    try {
      for (const p of JSON.parse(fs.readFileSync(PROJECTS_FILE, "utf8"))) {
        prev.set(p.slug, p);
      }
    } catch {
      // 첫 실행 — 파일 없음
    }
    const meta = (a: RepoActivity) =>
      JSON.stringify([
        a.vibelogJson?.name ?? a.repo,
        a.description,
        publicHomepageOf(a) ?? "",
        a.vibelogJson?.status ?? autoStatus(a),
        a.vibelogJson?.stack ?? (a.language ? [a.language] : []),
        a.theme ?? "",
        a.branch ?? "",
      ]);
    const prevMeta = (p: Record<string, unknown> | undefined) =>
      p &&
      JSON.stringify([
        p.name,
        p.description ?? "",
        p.homepage ?? "",
        p.status,
        p.stack ?? [],
        p.theme ?? "",
        p.branch ?? "",
      ]);
    // 자정이 지나 카운트 기준 날짜가 어제가 됐으면 하루 1번 재계산해 쓴다 —
    // "오늘 커밋"이 0으로 리셋된 뒤 이른 아침 커밋도 첫 배치에서 잡힌다.
    const countsStale = activities.some(
      (a) => prev.get(a.repo)?.countsDate !== date,
    );
    const changed =
      prev.size !== activities.length ||
      countsStale ||
      activities.some((a) => meta(a) !== prevMeta(prev.get(a.repo)));
    if (!changed) {
      console.log(`프로젝트 변화 없음 (${activities.length}개) — 쓰기 생략`);
      return;
    }
    console.log(
      `프로젝트 목록/메타 변경 감지: [${activities.map((a) => a.repo).join(", ")}]`,
    );
    await updateProjects(activities);
    writeCommitHours(activities);
    console.log("projects.json 갱신 완료");
    return;
  }

  const runLines: {
    text: string;
    textEn?: string;
    kind?: "cmd" | "ok" | "fail";
  }[] = [{ text: "npx tsx scripts/run.ts", kind: "cmd" }];

  // 지금 어느 단계인지 관리자 자동화 화면에 남긴다 (scripts/step-log.ts)
  if (!collectOnly) step.stepLogOn();
  await step.begin("commit");
  const activities = await collect(state, date);
  runLines.push({
    text: `collect  · ${activities.length} repos, ${activities.filter((a) => a.hasActivity).length} active`,
  });
  console.log(`수집: 레포 ${activities.length}개`);
  for (const a of activities) {
    // 홈 "지난 실행"에 그대로 찍힌다 — 읽는 사람이 바로 알아듣는 문장으로 쓴다
    const reason =
      a.newCommits > 0
        ? `본문을 쓴 커밋이 아직 ${a.ruleCommits}개 (전체 ${a.newCommits}개) — ${MIN_HUMAN_COMMITS}개가 모이면 글을 씁니다`
        : a.botCommits > 0
          ? "봇이 남긴 커밋뿐이라 글을 쓰지 않습니다"
          : "지난 실행 뒤 새 커밋이 없습니다";
    const why = a.hasActivity
      ? "생성 대상"
      : reason
        ? `건너뜀 — ${reason}`
        : "건너뜀";
    console.log(
      `- ${a.repo}: 커밋 ${a.commits.length}(봇 ${a.botCommits} 제외), PR ${a.mergedPRs.length}, ` +
        `devlog ${a.devlogFiles.length} → ${why}`,
    );
    // 글을 안 쓴 레포는 전부 홈에 이유를 남긴다 — "왜 글이 없지"를 로그를 안 열고
    // 알 수 있게. 새 커밋이 0개인 레포도 줄을 만든다: 줄을 안 만들던 때, 기본 브랜치가
    // 아닌 곳에 커밋 103개가 쌓인 거짓말 탐정이 실행 기록에서 이름째 사라져 아무도 몰랐다 (10/19)
    if (!a.hasActivity) {
      runLines.push({
        text: `skip     · ${a.repo} ${reason}`,
        textEn: `skip     · ${a.repo} ${
          a.newCommits > 0
            ? `only ${a.ruleCommits} of ${a.newCommits} commit${a.newCommits === 1 ? "" : "s"} have a body — a post comes at ${MIN_HUMAN_COMMITS}`
            : a.botCommits > 0
              ? `only bot commits — no post`
              : `no new commits since the last run`
        }`,
      });
    }
  }
  if (collectOnly) {
    console.log(JSON.stringify(activities, null, 2));
    return;
  }

  await step.end();

  let failed = 0;
  const published: string[] = [];

  // 소개 글 — 소개 글이 없는 프로젝트는 레포 코드를 읽고 "무엇을 만드는 프로젝트인가"를
  // 먼저 쓴다 (scripts/intro.ts). 새 프로젝트는 이 글이 첫 글이 되고, 그 밤의 일반 글은
  // 다음 밤으로 넘긴다 — 같은 날짜에 글이 둘이면 주소가 겹친다. 그날 커밋은 처리 위치를
  // 옮기지 않으므로 다음 밤 글에 그대로 들어간다.
  const intros = new Map<string, Intro>();
  const introTonight = new Set<string>();
  const octokit = githubClient();
  for (const a of activities) {
    if (hasIntro(a.repo)) continue;
    // AI가 "무엇을 만드는지 아직 모르겠다"고 한 레포는 새로 푸시될 때까지 다시 묻지 않는다
    if (state[a.repo]?.introDeferredAt && state[a.repo]?.introDeferredAt === a.pushedAt) continue;
    try {
      // 그 시점의 코드로 쓴다 — 새 프로젝트는 그 밤, 이미 글이 있던 프로젝트는 첫 글 하루 전 (scripts/intro.ts)
      const { date: day, r } = await composeIntro(octokit, a.owner, a.repo, a.description, date);
      if (!r) {
        console.log(`- ${a.repo}: 판단할 코드가 아직 없어 소개 글을 미룸`);
        runLines.push({
          text: `skip     · ${a.repo} 판단할 코드가 아직 없어 소개 글을 미룹니다`,
          textEn: `skip     · ${a.repo} not enough code yet to tell what it is — intro post waits`,
        });
        continue;
      }
      if (r.status === "deferred") {
        state[a.repo] = { ...state[a.repo], introDeferredAt: a.pushedAt };
        console.log(`- ${a.repo}: 무엇을 만드는지 아직 알 수 없다는 답 — 소개 글을 미룸`);
        runLines.push({
          text: `skip     · ${a.repo} 무엇을 만드는지 아직 알 수 없어 소개 글을 미룹니다`,
          textEn: `skip     · ${a.repo} can't tell what it is yet — intro post waits for new code`,
        });
        continue;
      }
      // live 전 사이트 주소가 글에 옮겨졌으면 내지 않는다 — 공개 파일에는 live 주소만 둔다
      const hidden = a.homepage && !publicHomepageOf(a) ? new URL(a.homepage).host : null;
      await checkIntro(r.intro, hidden);
      writeIntroPost(a.repo, day, r.intro);
      intros.set(a.repo, r.intro);
      if (day === date) introTonight.add(a.repo);
      console.log(`- ${a.repo}/${day}.md 소개 글: ${r.intro.title}`);
      const introUsed = takeUsage("intro");
      runLines.push({
        text: `intro    · ${a.repo}/${day} 소개 글 (ko, en) · ${fmtTally(introUsed)}`,
        textEn: `intro    · ${a.repo}/${day} intro post (ko, en) · ${fmtTally(introUsed, "en")}`,
      });
      const f = await writeIntroFigures(a.repo, day, r.intro);
      for (const why of f.dropped) {
        runLines.push({
          text: `warn     · ${a.repo}/${day} 삽화 제외 — ${why}`,
          textEn: `warn     · ${a.repo}/${day} figure dropped — ${why}`,
        });
      }
      const figUsed = takeUsage("figures");
      runLines.push({
        text: `figures  · ${a.repo}/${day} ${f.count}장 · ${fmtTally(figUsed)}`,
        textEn: `figures  · ${a.repo}/${day} ${f.count} figure${f.count === 1 ? "" : "s"} · ${fmtTally(figUsed, "en")}`,
      });
    } catch (err) {
      if (err instanceof SafetyBlockError) {
        runLines.push({
          text: `block    · ${a.repo} ${err.message}`,
          textEn: `block    · ${a.repo} intro post withheld by the safety check — ${err.flags.join(", ")}`,
          kind: "fail",
        });
        continue;
      }
      // 소개 글이 실패해도 그 밤의 일반 글은 막지 않는다
      console.error(`- ${a.repo} 소개 글 실패:`, hideHosts(err));
      runLines.push({ text: `intro    · ${a.repo} 실패 — 일반 글은 계속`, textEn: `intro    · ${a.repo} failed — regular posts continue`, kind: "fail" });
    }
  }

  for (const a of activities) {
    if (!a.hasActivity) continue;
    // 그 밤 날짜에 소개 글이 이미 있으면(이 실행에서 썼거나, 낮에 intro 입력으로 썼거나) 일반 글을
    // 쓰지 않는다 — 같은 파일이라 덮어쓰면 소개 글이 사라진다. 커밋은 다음 밤 글에 들어간다
    if (introTonight.has(a.repo) || isIntroFile(devlogPath(a.repo, date))) {
      console.log(`- ${a.repo}: 오늘 밤 날짜에 소개 글이 있다 — 일반 글은 다음 밤에`);
      continue;
    }
    const file = devlogPath(a.repo, date);
    if (isProtected(file)) {
      console.log(`- ${a.repo}/${date}.md: manual 보호 — 건너뜀`);
      published.push(a.repo); // 글은 이미 있으므로 쇼츠는 시도한다
    } else {
      try {
        // 안전 검사 ① — 커밋·PR·세션 요약을 AI에게 넘기기 전에 본다 (scripts/safety.ts)
        await step.begin("safe");
        const input = await screenInput({ ...a, docs: await collectRepoDocs(octokit, a.owner, a.repo, a.commits) });
        runLines.push(input.line);
        if (!input.material) continue; // 걸러 내고 나니 글을 쓸 만큼 안 남았다 — 다음 밤에 다시 본다
        await step.begin("write");
        const devlog = await generateDevlog(input.material, date, postContext(recentPosts(a.repo, date), date, a.repo));
        // 안전 검사 ② — 완성된 글을 발행하기 전에 본다. 걸리면 그날 글을 올리지 않는다
        const out = await checkSafety([devlog.title, devlog.titleEn, devlog.summary ?? "", devlog.summaryEn ?? "", devlog.ko, devlog.en].join("\n\n"));
        if (out.flags.length > 0) throw new SafetyBlockError("글", out.flags);
        // 재료(커밋·PR·세션 요약)가 밝히지 않은 것을 구체적으로 밝힌 문장이 다시 쓴 뒤에도 남았거나,
        // 그 검사를 못 했으면 비공개 레포의 글은 올리지 않는다 — 공개 레포는 파일까지 누구나 보지만,
        // 비공개 레포에서 새는 길은 이 글뿐이다 (10/23 게임 증거물이 글 제목에 나갔다)
        if (a.private && devlog.grounding.before !== 0 && devlog.grounding.after !== 0) {
          const why = devlog.grounding.after == null ? "커밋 메시지보다 구체적인지 검사하지 못해" : `커밋 메시지보다 구체적인 문장이 ${devlog.grounding.after}개 남아`;
          console.warn(`- ${a.repo}/${date} ${why} 글을 올리지 않음`);
          takeUsage("generate");
          takeUsage("ground");
          runLines.push({
            text: `block    · ${a.repo}/${date} ${why} 글을 올리지 않았습니다 (비공개 레포)`,
            textEn: `block    · ${a.repo}/${date} withheld — the post named more than the commits did (private repo)`,
            kind: "fail",
          });
          continue;
        }
        await writeDevlog(a.repo, date, devlog, input.material);
        console.log(`- ${a.repo}/${date}.md 생성: ${devlog.title}`);
        // 표현 검사("강")를 통과하지 못한 글은 숨긴 채 두고 세션이 고쳐 공개한다 — 다시 쓰기에 비용을 들이지 않는다
        const styleLeft = publishHits(date, devlogPath(a.repo, date), devlog);
        if (styleLeft.length) {
          holdPost(`${a.repo}/${date}`, devlogPath(a.repo, date), styleLeft);
          runLines.push(holdLine(`${a.repo}/${date}`, styleLeft.length));
        }
        const genUsed = takeUsage("generate");
        runLines.push({
          text: `generate · ${a.repo}/${date}.md (ko, en) · ${fmtTally(genUsed)}`,
          textEn: `generate · ${a.repo}/${date}.md (ko, en) · ${fmtTally(genUsed, "en")}`,
        });
        runLines.push(checkLine("review ", `${a.repo}/${date}`, devlog.readability, "review"));
        runLines.push(groundLine(`${a.repo}/${date}`, devlog.grounding));
        // 숨겨 둔 글은 쇼츠를 만들지 않는다 — 대본이 걸린 문장을 그대로 옮긴다
        if (!styleLeft.length) published.push(a.repo);
        await step.begin("fig");
        await writeFigures(a.repo, date, devlog, runLines);
        await writePhotos(octokit, date, devlog, input.material, runLines);
        await step.end();
      } catch (err) {
        await step.end("fail");
        if (err instanceof SafetyBlockError) {
          // 무엇이 걸렸는지 종류만 남긴다 — 실행 기록은 홈에 공개된다
          console.warn(`- ${a.repo}/${date} ${err.message}`);
          runLines.push({
            text: `block    · ${a.repo}/${date} ${err.message}`,
            textEn: `block    · ${a.repo}/${date} withheld by the safety check — ${err.flags.join(", ")}`,
            kind: "fail",
          });
          continue;
        }
        // 한 레포의 실패가 나머지 발행을 막지 않게 한다
        failed++;
        console.error(`- ${a.repo} 생성 실패:`, err);
        runLines.push({
          text: `generate · ${a.repo} 실패`,
          textEn: `generate · ${a.repo} failed`,
          kind: "fail",
        });
        continue;
      }
    }
    state[a.repo] = {
      // 소개 글을 미룬 표시(introDeferredAt)처럼 이 자리가 쓰지 않는 값은 이어받는다
      ...state[a.repo],
      lastSha: a.latestSha ?? state[a.repo]?.lastSha,
      lastRun: new Date().toISOString(),
      // 같은 날 재실행이 같은 창을 다시 쓰도록 날짜 버킷과 창 시작을 남긴다
      lastDate: date,
      daySince: a.since,
    };
  }

  await step.end();

  // 채널 — 채널 목록과 잔디용 게시물 시각만 고친다 (scripts/channel-log.ts). 채널로그 글은 맥락이 묶일 때
  // 세션이 쓴다(scripts/channel-source.ts, 12/19). 실패해도 레포 글·쇼츠를 막지 않고,
  // 줄은 실행 기록의 채널로그 갈래에 따로 모은다 (lib/run-log.ts)
  const channelLines: RunLine[] = [];
  try {
    await runChannelLogs(todayKST(), channelLines);
  } catch (err) {
    console.error("[channel] 단계 실패:", hideHosts(err));
    channelLines.push({ text: "channel  · 실패 — 레포 글은 계속", textEn: "channel  · failed — repo posts continue", kind: "fail" });
  }

  // 랩로그는 밤 실행이 쓰지 않는다 (12/14) — 메모를 받은 세션이 맥락이 맞으면 그 자리에서 직접 쓴다
  // (scripts/lab-source.ts post). API로 쓰면 멤버십과 따로 비용이 든다. 손으로 띄운 `lab` 입력만 API로 쓴다

  // 쇼츠보다 먼저 projects.json을 갱신한다 — 쇼츠(script.ts)가 여기서
  // homepage(데모 URL)·theme을 읽으므로, 이 실행에서 처음 감지된 배포
  // 주소가 그날 쇼츠에 바로 쓰여야 한다. 뒤에 두면 하루 밀린다.
  // 서비스 이름은 기획서가 1순위다 — 기획서가 바뀐 프로젝트만 이름을 다시 읽는다 (scripts/plan-name.ts).
  // 파일 목록의 지문이 지난번과 같으면 AI를 부르지 않아서, 대부분의 밤은 GitHub 호출만 레포당 두 번이다
  const planNames = new Map<string, PlanName>();
  for (const a of activities) {
    // 소개 글을 이 실행에서 썼으면 거기서 이미 기획서를 읽었다. vibelog.json name은 언제나 이긴다
    if (!hasIntro(a.repo) || intros.has(a.repo) || a.vibelogJson?.name) continue;
    try {
      const r = await planNameIfChanged(octokit, a.owner, a.repo, state[a.repo]?.planSha, a.branch);
      if (r.status === "same") continue;
      state[a.repo] = { ...state[a.repo], planSha: r.planSha };
      if (r.status !== "found") continue;
      const before = prevServiceName(a.repo);
      if (r.found.name === before) continue;
      planNames.set(a.repo, r.found);
      console.log(`- ${a.repo}: 기획서의 서비스 이름 ${before ?? a.repo} → ${r.found.name}`);
      runLines.push({
        text: `name     · ${a.repo} 기획서에 맞춰 서비스 이름을 ${r.found.name}(으)로 바꿨습니다`,
        textEn: `name     · ${a.repo} service name updated from the plan doc to ${r.found.nameEn ?? r.found.name}`,
      });
    } catch (err) {
      // 이름을 못 읽어도 글·쇼츠는 막지 않는다 — 지문을 남기지 않았으니 다음 밤에 다시 본다
      console.warn(`- ${a.repo} 기획서 이름 확인 실패:`, hideHosts(err));
    }
  }

  await updateProjects(activities, intros, planNames);
  writeCommitHours(activities);

  // 쇼츠 단계 (2단계) — 실패해도 데브로그 발행은 막지 않는다
  if (process.env.SKIP_SHORTS === "1") {
    console.log("쇼츠: SKIP_SHORTS=1 — 건너뜀");
  } else if (
    !process.env.ELEVENLABS_API_KEY ||
    !process.env.ELEVENLABS_VOICE_ID
  ) {
    console.log("쇼츠: ELEVENLABS_API_KEY/VOICE_ID 없음 — 건너뜀");
  } else {
    for (const repo of published) {
      // 만들 만한 날인지 먼저 본다 — 대본·목소리·그림에 돈을 쓰기 전이다 (scripts/shorts-gate.ts)
      await step.begin("judge");
      const gate = shortsGate(repo, date);
      await step.end();
      if (!gate.make) {
        console.log(`- ${repo} ${gate.reason}`);
        runLines.push({ text: `skip     · ${repo} ${gate.reason}`, textEn: `skip     · ${repo} ${gate.reasonEn}` });
        continue;
      }
      try {
        await runShorts(repo, date);
        await step.end();
        const scriptUsed = takeUsage("script");
        runLines.push({
          text: `shorts   · ${repo}/${date} (ko, en) · 대본 ${fmtTally(scriptUsed)}`,
          textEn: `shorts   · ${repo}/${date} (ko, en) · script ${fmtTally(scriptUsed, "en")}`,
        });
        runLines.push(checkLine("listen ", `${repo}/${date}`, takeListenCheck(repo, date), "listen"));
        // 데모 화면이 한 곳으로 몰렸으면 남긴다 — 같은 페이지가 비율만 달리
        // 되풀이되는 영상은 봐야 알게 되는 부류다
        const collapse = checkDemoScreens(repo, date);
        if (collapse) {
          runLines.push({
            text: `warn     · ${repo}/${date} 데모 화면 중복 — 같은 자리를 두 번 보여줍니다 (${collapse.repeated.join(", ")}, 정류장 ${collapse.stops}개)`,
            textEn: `warn     · ${repo}/${date} duplicate demo screen — same view shown twice (${collapse.repeated.join(", ")}, ${collapse.stops} stops)`,
            kind: "fail",
          });
          console.warn(
            `데모 화면 중복: ${repo}/${date} ${collapse.repeated.join(", ")} (정류장 ${collapse.stops}개)`,
          );
        }
      } catch (err) {
        // 녹화할 화면이 없어 멈춘 것은 실패가 아니다
        await step.end(err instanceof NoScreensError ? "ok" : "fail");
        if (err instanceof SafetyBlockError) {
          console.warn(`- ${repo} ${err.message}`);
          runLines.push({
            text: `block    · ${repo}/${date} ${err.message}`,
            textEn: `block    · ${repo}/${date} short withheld by the safety check — ${err.flags.join(", ")}`,
            kind: "fail",
          });
          continue;
        }
        if (err instanceof NoScreensError) {
          // 돈을 쓰기 전에 멈춘 것이다 — 실패가 아니라 건너뜀
          console.log(`- ${repo} ${err.message}`);
          runLines.push({
            text: `skip     · ${repo} ${err.message}`,
            textEn: `skip     · ${repo} short skipped — no recordable screens (login or landing only)`,
          });
          continue;
        }
        console.error(
          `- ${repo} 쇼츠 실패 (데브로그 발행에는 영향 없음):`,
          hideHosts(err),
        );
        runLines.push({
          text: `shorts   · ${repo} 실패 — 글 발행은 계속`,
          textEn: `shorts   · ${repo} failed — post still published`,
          kind: "fail",
        });
      }
    }
  }

  // 글이 쓴 대로 보이는지 — 의도 없는 서식(취소선·굵게·표)이 먹혔으면 여기
  // 남긴다. 글은 사람이 읽기 전에 발행되므로 조용히 지나가는 부류다 (apart
  // 9/12 글에서 "6~12점"의 물결표가 취소선으로 먹혀 문장 가운데가 그어졌다).
  for (const f of checkDevlogs()) {
    const where = f.file.replace(/^content\/devlog\//, "");
    runLines.push({
      text: `warn     · ${where} 의도 없는 서식(${f.type}) — "${f.snippet}"`,
      textEn: `warn     · ${where} unintended markup (${f.type}) — "${f.snippet}"`,
      kind: "fail",
    });
    console.warn(`의도 없는 서식: ${f.file} [${f.type}] ${f.snippet}`);
  }

  runLines.push({
    text: "publish  · content 커밋 뒤 vercel 자동 배포",
    textEn: "publish  · commit content, then vercel auto-deploy",
  });
  writeRunSections({ devlog: runLines, channel: channelLines });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
  console.log("projects.json / state.json / run.json 갱신 완료");
  // 2는 "몇 레포만 실패" — 워크플로가 나머지 글을 커밋한 뒤 실행을 실패로 표시한다.
  // 1(실행 자체가 죽음)과 갈라야 반쯤 쓴 파일을 커밋하지 않는다.
  if (failed > 0) process.exitCode = 2;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
