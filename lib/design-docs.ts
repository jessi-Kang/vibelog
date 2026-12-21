/**
 * 채널 "디자인 가이드" 탭의 문서 (12/20) — 콘텐츠를 만드는 비공개 레포(스터디노트 템플릿)의 디자인 원칙과
 * 디자인 시스템 문서를 고치지 않고 통째로 보여 준다. 문서는 그 레포 main에서 읽는다: 레포에 커밋되면
 * 화면도 바뀌어야 해서, 사본을 이 레포에 두지 않고 서버가 GitHub에서 읽어 10분 캐시한다(ISR, 비용 없음).
 * 그림(갤러리 PNG)은 md 안에 없어서 컴포넌트 묶음 제목 아래에 붙인다 — 문장은 건드리지 않는다.
 *
 * 이 문서는 화면에만 보여 준다. 글 모델 재료로 넘기지 않는다 — 코드 파일 경로와 줄 번호가 많다
 * (비공개 레포 경로를 모델에 넘기지 않는 규칙, scripts/collect.ts `withFiles`).
 *
 * 서버 전용 — 토큰(GH_PAT)을 쓴다.
 */
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const DESIGN_REPO = "jessi-Kang/studynote-template";
const REF = "main";
const REVALIDATE = 600;

export interface DesignDocDef {
  key: string;
  ko: string;
  en: string;
  files: string[];
}

/** 채널 → 보여 줄 문서. 디자인 시스템은 세 파일을 이 순서로 한 문서로 묶는다 */
const STUDYNOTE: DesignDocDef[] = [
  { key: "principles", ko: "디자인 원칙", en: "Design principles", files: ["DESIGN_PRINCIPLES.md"] },
  { key: "system", ko: "디자인 시스템", en: "Design system", files: ["DESIGN_FOUNDATION.md", "DESIGN_SYSTEM.md", "longform/DESIGN_SYSTEM.md"] },
];

/** 채널 → 보여 줄 문서. 디자인 시스템은 세 파일을 이 순서로 한 문서로 묶는다. 인스타와 유튜브 스터디노트는 같은 문서다(릴스와 가로 영상을 함께 다룬다) */
export const DESIGN_DOCS: Record<string, DesignDocDef[]> = {
  "jessi-studynote": STUDYNOTE,
  "jessi-studynote-yt": STUDYNOTE,
};

export const hasDesignDocs = (channel: string) => Boolean(DESIGN_DOCS[channel]);

/** 같은 문서를 보여 주는 채널 중 첫 채널 — 검색엔진에 알릴 대표 주소 */
export const designCanonical = (channel: string) => Object.keys(DESIGN_DOCS).find((c) => DESIGN_DOCS[c] === DESIGN_DOCS[channel]) ?? channel;

/** 그림을 받을 수 있는 폴더 — 그림 라우트(app/api/design-docs/img)가 이 밖의 경로를 거절한다 */
export const IMAGE_DIRS = ["design-system/gallery", "longform/design-system/gallery/png"] as const;
/** 본문 그림의 줄인 사본 폭 — 그림 라우트가 이 폭만 받는다 */
export const FIGURE_WIDTHS = [720, 1440] as const;
/** 문서 본문이 `![](경로)`로 넣은 그림의 폴더 (12/21) — 경로는 그 md 파일 자리에서 센다. 아래 폴더까지 받는다:
 * 바로 아래만 받던 때 원칙 문서가 principles/concepts/에 넣은 개념 그림 5장이 빈칸으로 나갔다 */
export const FIGURE_DIRS = ["design-system/principles", "design-system/figures", "longform/design-system/figures"] as const;
export const IMAGE_FILES = ["design-system/catalog.jpg"] as const;

export interface DocImage {
  path: string;
  /** 파일 내용 해시 — 그림 주소에 붙여 바뀌면 새로 받는다 */
  v: string;
  name: string;
}

export interface DesignDocPart {
  file: string;
  md: string;
  /** 제목 줄(그대로) → 그 절 끝에 붙일 그림 */
  images: Record<string, DocImage[]>;
  /** 본문 그림 — md에 적힌 주소(퍼센트 인코딩을 푼 것) → 레포 안 그림. 여기 없는 그림은 그리지 않는다 */
  figures: Record<string, DocImage>;
}

/** md 속 그림 주소를 레포 안 경로로 — md 파일이 있는 폴더에서 센다. 바깥 주소·위로 올라가는 경로는 버린다 */
export function figurePath(file: string, src: string): string | undefined {
  if (!src || /^[a-z]+:|^\/|\.\./i.test(src)) return undefined;
  const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
  let p = src.replace(/^\.\//, "");
  try {
    p = decodeURIComponent(p);
  } catch {
    return undefined;
  }
  return dir + p;
}

export interface DesignDoc {
  key: string;
  ko: string;
  en: string;
  parts: DesignDocPart[];
  /** 이 문서 파일을 바꾼 커밋 수 — 화면의 "v N" */
  version: number;
  updatedAt: string;
}

const API = "https://api.github.com";
const TOKEN = process.env.GH_PAT || process.env.GITHUB_TOKEN;
/** 개발용 — 템플릿 레포를 받아 둔 폴더가 있으면 GitHub 대신 거기서 읽는다 */
const LOCAL = process.env.DESIGN_DOCS_DIR;

async function gh(path: string, raw = false): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    headers: {
      accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json",
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
    next: { revalidate: REVALIDATE },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} ${path.split("?")[0]}`);
  return res;
}

const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

async function readText(file: string): Promise<string> {
  if (LOCAL) return readFileSync(join(LOCAL, file), "utf8");
  return (await gh(`/repos/${DESIGN_REPO}/contents/${enc(file)}?ref=${REF}`, true)).text();
}

async function listImages(dir: string): Promise<DocImage[]> {
  if (LOCAL)
    return readdirSync(join(LOCAL, dir))
      .filter((n) => /\.(png|jpe?g)$/i.test(n))
      .map((n) => ({ path: `${dir}/${n}`, v: "local", name: n }));
  const list = (await (await gh(`/repos/${DESIGN_REPO}/contents/${enc(dir)}?ref=${REF}`)).json()) as { name: string; path: string; sha: string; type: string }[];
  return list.filter((x) => x.type === "file" && /\.(png|jpe?g)$/i.test(x.name)).map((x) => ({ path: x.path, v: x.sha.slice(0, 12), name: x.name }));
}

async function fileImage(path: string): Promise<DocImage | undefined> {
  if (LOCAL) return { path, v: "local", name: path.split("/").pop()! };
  try {
    const x = (await (await gh(`/repos/${DESIGN_REPO}/contents/${enc(path)}?ref=${REF}`)).json()) as { sha: string; name: string };
    return { path, v: x.sha.slice(0, 12), name: x.name };
  } catch {
    return undefined;
  }
}

/** 본문 그림 폴더 아래의 그림 전부(아래 폴더 포함) — 레포 트리를 한 번에 받는다 */
async function listFigures(): Promise<DocImage[]> {
  const under = (path: string) => FIGURE_DIRS.some((d) => path.startsWith(`${d}/`)) && /\.(png|jpe?g)$/i.test(path);
  if (LOCAL) {
    const out: DocImage[] = [];
    const walk = (dir: string) => {
      let names: import("node:fs").Dirent[] = [];
      try {
        names = readdirSync(join(LOCAL, dir), { withFileTypes: true });
      } catch {
        return;
      }
      for (const n of names) {
        const p = `${dir}/${n.name}`;
        if (n.isDirectory()) walk(p);
        else if (under(p)) out.push({ path: p, v: "local", name: n.name });
      }
    };
    for (const d of FIGURE_DIRS) walk(d);
    return out;
  }
  const tree = (await (await gh(`/repos/${DESIGN_REPO}/git/trees/${REF}?recursive=1`)).json()) as { tree: { path: string; sha: string; type: string }[] };
  return tree.tree.filter((x) => x.type === "blob" && under(x.path)).map((x) => ({ path: x.path, v: x.sha.slice(0, 12), name: x.path.split("/").pop()! }));
}

/** 파일들을 바꾼 커밋 수와 마지막 커밋 시각 */
async function history(files: string[]): Promise<{ version: number; updatedAt: string }> {
  if (LOCAL) {
    const out = execFileSync("git", ["-C", LOCAL, "log", "--format=%cI", "--", ...files], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
    return { version: out.length, updatedAt: out[0] ?? "" };
  }
  // 커밋 목록은 파일마다 따로 묻고 해시로 합친다 — 한 파일만 바뀐 커밋도 한 번씩만 센다
  const seen = new Map<string, string>();
  for (const f of files) {
    for (let page = 1; page <= 10; page++) {
      const rows = (await (await gh(`/repos/${DESIGN_REPO}/commits?sha=${REF}&path=${encodeURIComponent(f)}&per_page=100&page=${page}`)).json()) as {
        sha: string;
        commit: { committer: { date: string } };
      }[];
      for (const r of rows) seen.set(r.sha, r.commit.committer.date);
      if (rows.length < 100) break;
    }
  }
  const dates = [...seen.values()].sort();
  return { version: seen.size, updatedAt: dates[dates.length - 1] ?? "" };
}

/** 그림을 붙일 자리 — 릴스 문서는 컴포넌트 묶음(### F. 공통 등) 끝에 그 글자로 시작하는 그림을, 카탈로그는 "## 2." 첫머리에 */
function placeImages(file: string, md: string, gallery: Record<string, DocImage[]>, catalog?: DocImage): Record<string, DocImage[]> {
  const heads = md.split("\n").filter((l) => /^#{2,3}\s/.test(l));
  const out: Record<string, DocImage[]> = {};
  if (file === "DESIGN_SYSTEM.md") {
    const comp = heads.find((h) => /^##\s+2\./.test(h));
    if (comp && catalog) out[comp] = [catalog];
    const reel = gallery["design-system/gallery"] ?? [];
    for (const h of heads) {
      const m = h.match(/^###\s+([A-Z])\.\s/);
      if (!m) continue;
      const list = reel.filter((x) => new RegExp(`^${m[1]}\\d`).test(x.name)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
      if (list.length) out[h] = list;
    }
  }
  if (file === "longform/DESIGN_SYSTEM.md") {
    const h = heads.find((x) => /^###\s+2-1\./.test(x)) ?? heads.find((x) => /^##\s+2\./.test(x));
    const list = (gallery["longform/design-system/gallery/png"] ?? []).sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
    if (h && list.length) out[h] = list;
  }
  return out;
}

export async function getDesignDocs(channel: string): Promise<DesignDoc[] | undefined> {
  const defs = DESIGN_DOCS[channel];
  if (!defs) return undefined;
  try {
    const gallery: Record<string, DocImage[]> = {};
    for (const d of IMAGE_DIRS) gallery[d] = await listImages(d).catch(() => []);
    const catalog = await fileImage(IMAGE_FILES[0]);
    const figures: Record<string, string> = {};
    for (const im of await listFigures().catch(() => [])) figures[im.path] = im.v;
    return await Promise.all(
      defs.map(async (d) => {
        const parts = await Promise.all(
          d.files.map(async (file) => {
            const md = await readText(file);
            // 이 파일이 넣은 그림만 넘긴다
            const mine: Record<string, DocImage> = {};
            for (const m of md.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
              const p = figurePath(file, m[1]);
              if (p && figures[p]) mine[figurePath("", m[1])!] = { path: p, v: figures[p], name: p.split("/").pop()! };
            }
            return { file, md, images: placeImages(file, md, gallery, catalog), figures: mine };
          }),
        );
        return { key: d.key, ko: d.ko, en: d.en, parts, ...(await history(d.files)) };
      }),
    );
  } catch (e) {
    console.error(`[design-docs] ${(e as Error).message}`);
    return undefined;
  }
}

/** 그림 라우트가 받는 경로인가 — 갤러리 폴더는 바로 아래, 본문 그림 폴더는 그 아래 폴더까지의 png·jpg만 */
export function allowedImagePath(p: string): boolean {
  if (!/^[\p{L}\p{N}_./-]{1,200}$/u.test(p) || p.includes("..")) return false;
  if ((IMAGE_FILES as readonly string[]).includes(p)) return true;
  if (!/\.(png|jpe?g)$/i.test(p)) return false;
  if (FIGURE_DIRS.some((d) => p.startsWith(`${d}/`))) return true;
  return IMAGE_DIRS.some((d) => p.startsWith(`${d}/`) && !p.slice(d.length + 1).includes("/"));
}

export async function fetchImage(p: string): Promise<Response> {
  if (LOCAL) return new Response(readFileSync(join(LOCAL, p)));
  return fetch(`${API}/repos/${DESIGN_REPO}/contents/${enc(p)}?ref=${REF}`, {
    headers: { accept: "application/vnd.github.raw", ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
}
