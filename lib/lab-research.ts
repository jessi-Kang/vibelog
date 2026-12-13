/**
 * 실험실 리서치 — 만든 사람이 프로젝트 채팅에 남긴 정리 안 된 생각을, 받은 Claude가 웹에서 찾아본 뒤 쓴 글 (12/13).
 * 메모보다 길어서 따로 읽는 페이지(/lab/<주제>/r/<id>)를 둔다. 메모와 함께 그 주제의 "소스"가 되고, 밤 실행이
 * 랩로그를 쓸 때 메모와 같은 재료로 센다 (scripts/lab-log.ts).
 *
 * 파일은 content/lab-research/<주제>/<id>.md — frontmatter에 제목·요약·출발한 생각(다듬은 문장)·출처, 본문은
 * `## 소제목` 섹션과 `<!-- en -->` 뒤 영어판. 만든 사람이 채팅에 쓴 문장은 그대로 넣지 않는다 (CLAUDE.md lab-notes 줄과 같다).
 *
 * 공개 기준은 메모와 같다 — 공개된 랩로그가 이 리서치를 썼을 때만 방문자에게 보이고, 그 전에는 관리자만 본다
 * (lib/lab-sources.ts).
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { cleanVideos, type PostVideo } from "./post-video";

export interface LabSourceLink {
  name: string;
  nameEn?: string;
  url: string;
}

export type ResearchImage = Omit<PostVideo, "section" | "kind"> & { kind: "image"; section: string };

export interface LabResearch {
  topic: string;
  id: string;
  at: string;
  title: string;
  titleEn?: string;
  summary: string;
  summaryEn?: string;
  /** 출발한 생각 — 받은 Claude가 다듬은 문장. 채팅 원문이 아니다 */
  question?: string;
  questionEn?: string;
  /** 무엇을 쓰다가 든 생각인가 (메모의 tool과 같다) */
  tool?: string;
  sources: LabSourceLink[];
  /**
   * 본문 사이 그림 — 공식 문서·사이트 그림이나 캡처. section은 본문 `## 소제목`의 순번("s1"부터), after는 그 섹션의
   * 몇 번째 문단 뒤인가(0부터). 가리킬 자리(marks)는 저장할 때 그림을 보고 정한다 — 랩로그 그림과 같다 (12/13)
   */
  images: ResearchImage[];
  body: string;
  bodyEn?: string;
}

const DIR = path.join(process.cwd(), "content", "lab-research");
export const RESEARCH_ID_RE = /^r-[a-z0-9-]{1,80}$/;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** 출처는 https 주소만 — 글 본문 링크와 달리 출처는 남의 사이트가 본뜻이라 막지 않고, 새 창·nofollow로 연다 */
function cleanSources(v: unknown): LabSourceLink[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => {
      const url = str(s.url, 500);
      const name = str(s.name, 120);
      try {
        if (!url || !name || new URL(url).protocol !== "https:") return null;
      } catch {
        return null;
      }
      return { name, url, ...(str(s.nameEn, 160) ? { nameEn: str(s.nameEn, 160) } : {}) };
    })
    .filter((s): s is LabSourceLink => s !== null)
    .slice(0, 30);
}

/** blob: 공개 전 리서치는 그림이 아직 Blob에 있다 (lib/lab-blob.ts) */
export function parseResearch(topic: string, raw: string, opts: { blob?: boolean } = {}): LabResearch | null {
  const { data, content } = matter(raw);
  const id = str(data.id, 90);
  const at = str(data.at, 40);
  const title = str(data.title, 140);
  const summary = str(data.summary, 400);
  if (!id || !RESEARCH_ID_RE.test(id) || !at || !title || !summary) return null;
  const [ko, en] = content.split(/<!--\s*en\s*-->/);
  return {
    topic,
    id,
    at,
    title,
    summary,
    ...(str(data.titleEn, 200) ? { titleEn: str(data.titleEn, 200) } : {}),
    ...(str(data.summaryEn, 600) ? { summaryEn: str(data.summaryEn, 600) } : {}),
    ...(str(data.question, 400) ? { question: str(data.question, 400) } : {}),
    ...(str(data.questionEn, 600) ? { questionEn: str(data.questionEn, 600) } : {}),
    ...(str(data.tool, 40) ? { tool: str(data.tool, 40) } : {}),
    sources: cleanSources(data.sources),
    images: cleanVideos(data.images, opts)
      .filter((v) => /^s\d{1,2}$/.test(String(v.section)))
      .slice(0, 12)
      .map((v): ResearchImage => ({ ...v, section: String(v.section), kind: "image" })),
    body: ko.trim(),
    ...(en?.trim() ? { bodyEn: en.trim() } : {}),
  };
}

const cache = new Map<string, LabResearch[]>();

/** 한 주제의 리서치 전부 — 남긴 순서대로 */
export function loadResearch(topic: string): LabResearch[] {
  const hit = cache.get(topic);
  if (hit && process.env.NODE_ENV === "production") return hit;
  const dir = path.join(DIR, topic);
  if (!/^[a-z0-9-]+$/.test(topic) || !fs.existsSync(dir)) return [];
  const out = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseResearch(topic, fs.readFileSync(path.join(dir, f), "utf8")))
    .filter((r): r is LabResearch => r !== null)
    .sort((a, b) => a.at.localeCompare(b.at));
  cache.set(topic, out);
  return out;
}

/** 읽는 데 걸리는 분 — 한국어 1분에 500자 */
export function readMinutes(r: LabResearch): number {
  return Math.max(1, Math.round(r.body.replace(/\s+/g, "").length / 500));
}

/** 본문의 `## 소제목` — 리서치 페이지의 차례 */
export function researchToc(body: string): { id: string; label: string }[] {
  return [...body.matchAll(/^##\s+(.+)$/gm)].map((m, i) => ({ id: `s${i + 1}`, label: m[1].trim() }));
}
