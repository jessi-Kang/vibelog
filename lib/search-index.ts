/**
 * 사이트 전체 검색의 색인 (12/16) — 빌드 때 공개된 것만 모아 한 파일로 만들고(app/search-index.json), 브라우저가 검색 칸을
 * 처음 열 때 받아 그 자리에서 찾는다(components/site-search.tsx). 검색 서비스·API를 부르지 않는다.
 *
 * 공개 목록 함수만 쓴다 — getDevlogs·getProjects·getChannelCards·getLabCards·publicResearch는 숨긴 프로젝트·채널·주제·글과
 * 검수 중인 랩로그를 이미 빼고, 글 안의 숨긴 게시물·메모도 뺀 사본을 준다(withoutHiddenItems). 사이트맵·llms.txt와 같은 길이다
 * (lib/structured-data.ts). 관리자는 app/api/private/search가 숨긴 것을 따로 내려준다.
 *
 * 글이 되기 전 채널 게시물·작업 기록은 Blob에 있어 빌드 때 없다 — 브라우저가 채널 페이지와 같은 주소에서 받아 더한다.
 */
import { type DevlogEntry, getChannelCards, getDevlogs, getLabCards, getProjects } from "./content";
import { lnoteId } from "./item-id";
import { compact, cpostDoc, diff, kst, wlogDoc, type LiveChannel, type SearchDoc } from "./search-docs";
import { labTopicOf } from "./lab";
import { forcedPublicNotes, publicResearch } from "./lab-sources";
import { loadResearch } from "./lab-research";
import { postPath } from "./post-id";
import { projectName } from "./project-name";
import { plainTerms, termsOnly } from "./term-marker";
import { isHiddenWorklog } from "./visibility";
import { worklogSlug } from "./worklog";
import { channelOf } from "./channels";

/** 본문은 이만큼까지만 — 색인 파일이 커지면 검색 칸을 여는 첫 순간이 늦어진다 */
const BODY_MAX = 5000;

/** 마크다운을 읽는 글자로 — 링크는 글자만, 그림·주석·코드 표시·머리 기호는 지운다 */
export type { SearchDoc, SearchKind } from "./search-docs";

export function plainText(md: string | undefined, max = BODY_MAX): string | undefined {
  if (!md) return undefined;
  const s = plainTerms(md)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+[^|\n]*\|\s*/gm, "") // "## 뭘 했나 | 소제목" — 섹션 이름은 표지라 지우고 소제목만
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>~]+/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return s ? s.slice(0, max) : undefined;
}

interface Names {
  src: (d: DevlogEntry) => { ko: string; en?: string };
}

function postDocs(posts: DevlogEntry[], names: Names, href: (d: DevlogEntry) => string): SearchDoc[] {
  const out: SearchDoc[] = [];
  for (const d of posts) {
    const n = names.src(d);
    const u = href(d);
    out.push(
      compact({
        k: d.channel ? "channellog" : d.lab ? "lablog" : "devlog",
        u,
        d: d.date,
        t: termsOnly(d.title),
        te: diff(d.title, d.titleEn && termsOnly(d.titleEn)),
        s: d.summary && plainText(d.summary, 300),
        se: d.summaryEn && plainText(d.summaryEn, 400),
        b: plainText(d.body),
        be: plainText(d.bodyEn),
        src: n.ko,
        srcE: diff(n.ko, n.en),
      }),
    );
    if (d.short) {
      out.push(
        compact({
          k: "short",
          id: `${d.repo}/${d.date}`,
          u: `${u}?open=short`,
          d: d.date,
          t: termsOnly(d.short.hook || d.title),
          s: termsOnly(d.title),
          se: d.titleEn && termsOnly(d.titleEn),
          src: n.ko,
          srcE: diff(n.ko, n.en),
          img: d.short.media?.poster,
        }),
      );
    }
    for (const p of d.channel?.posts ?? []) {
      const doc = cpostDoc(d.repo, p, n);
      if (doc) out.push(doc);
    }
    for (const w of d.channel?.worklog ?? []) {
      if (isHiddenWorklog(d.repo, w.key)) continue;
      out.push(wlogDoc(d.repo, w, n));
    }
    for (const note of d.lab?.notes ?? []) {
      if (!note.id) continue;
      out.push(noteDoc(d.repo, note, n));
    }
  }
  return out;
}

export function noteDoc(topic: string, note: { id?: string; at: string; text: string; textEn?: string; tool?: string; image?: string }, n: { ko: string; en?: string }): SearchDoc {
  return compact({
    k: "note",
    id: lnoteId(topic, note.id),
    u: `/lab/${topic}?tab=notes&open=${encodeURIComponent(note.id ?? "")}`,
    d: kst(note.at),
    t: plainText(note.text, 120) ?? "",
    te: note.textEn && plainText(note.textEn, 160),
    b: plainText(note.text, 600),
    be: plainText(note.textEn, 900),
    src: note.tool ? `${n.ko} · ${note.tool}` : n.ko,
    srcE: note.tool ? `${n.en ?? n.ko} · ${note.tool}` : n.en,
    img: note.image,
  });
}

/** 방문자 색인 — 공개된 것만. all이면 숨긴 프로젝트·채널·주제·글까지(관리자 색인이 공개 색인과 비교해 쓴다) */
export function buildSearchIndex(opts: { all?: boolean } = {}): SearchDoc[] {
  const o = opts.all ? { all: true } : {};
  const posts = getDevlogs(undefined, o);
  const channels = getChannelCards(o);
  const topics = getLabCards(o);
  const chName = new Map(channels.map((c) => [c.slug, { ko: c.name, en: c.nameEn }]));
  const names: Names = {
    src: (d) =>
      d.channel
        ? (chName.get(d.repo) ?? { ko: d.repo })
        : d.lab
          ? { ko: labTopicOf(d.repo)?.name ?? d.repo, en: labTopicOf(d.repo)?.nameEn }
          : { ko: projectName(d.repo) },
  };
  const docs: SearchDoc[] = [
    ...getProjects(o).map((p) =>
      compact({ k: "project", u: `/projects/${p.slug}`, d: p.lastActivity?.slice(0, 10), t: p.name, te: diff(p.name, p.nameEn), s: p.about ?? p.description, se: p.aboutEn ?? p.descriptionEn }),
    ),
    ...channels.map((c) => compact({ k: "channel", u: `/channels/${c.slug}`, d: c.lastPost, t: c.name, te: diff(c.name, c.nameEn), s: c.about, se: c.aboutEn })),
    ...topics.map((t) => compact({ k: "topic", u: `/lab/${t.slug}`, d: t.lastNote, t: t.name, te: diff(t.name, t.nameEn), s: t.about, se: t.aboutEn })),
    ...postDocs(posts, names, postPath),
  ];
  for (const t of topics) {
    const n = { ko: t.name, en: t.nameEn };
    if (!opts.all) for (const note of forcedPublicNotes(t.slug)) docs.push(noteDoc(t.slug, note, n));
    if (opts.all) continue;
    const full = new Map(loadResearch(t.slug).map((r) => [r.id, r]));
    for (const r of publicResearch(t.slug)) {
      const body = full.get(r.id);
      docs.push(
        compact({
          k: "research",
          u: r.href,
          d: kst(r.at),
          t: termsOnly(r.title),
          te: r.titleEn && termsOnly(r.titleEn),
          s: plainText(r.summary, 300),
          se: plainText(r.summaryEn, 400),
          b: plainText(body?.body),
          be: plainText(body?.bodyEn),
          src: r.tool ? `${t.name} · ${r.tool}` : t.name,
          srcE: r.tool ? `${t.nameEn ?? t.name} · ${r.tool}` : t.nameEn,
        }),
      );
    }
  }
  // 같은 게시물·메모가 두 글에 들어갔으면 하나만
  const seen = new Set<string>();
  return docs.filter((d) => {
    const key = `${d.k}:${d.id ?? d.u}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 글이 되기 전 게시물·작업 기록을 브라우저가 더 받아 올 공개 채널 */
export function liveChannels(): LiveChannel[] {
  return getChannelCards()
    .filter((c) => !c.slug.startsWith("test-"))
    .map((c) => ({ s: c.slug, n: c.name, ...(c.nameEn && c.nameEn !== c.name ? { ne: c.nameEn } : {}), ...(channelOf(worklogSlug(c.slug)) ? { w: 1 as const } : {}) }));
}
