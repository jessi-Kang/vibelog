/**
 * 관리자 검색 색인 (12/16) — 방문자 색인(/search-index.json)에 없는 것만 h:1을 달아 준다: 숨긴 프로젝트·채널·주제와
 * 그 글, 하나씩 숨긴 글·쇼츠·게시물·메모·작업 기록, 검수 중인 랩로그, 글이 되기 전 메모·리서치.
 * 관리자가 아니면 내용 없이 404 — app/api/private와 같다. 숨긴 것이 방문자 색인 파일에 들어가지 않게 따로 둔다.
 */
import { getLabCards } from "@/lib/content";
import { hasDb } from "@/lib/db";
import { isHiddenProject } from "@/lib/hidden-projects";
import { allLabTopics } from "@/lib/lab";
import { pendingSources, reviewLogs } from "@/lib/lab-sources";
import { postPath } from "@/lib/post-id";
import { compact, kst, type SearchDoc } from "@/lib/search-docs";
import { buildSearchIndex, noteDoc, plainText } from "@/lib/search-index";
import { viewer } from "@/lib/session";
import { termsOnly } from "@/lib/term-marker";
import { isHiddenChannel, isHiddenLabTopic } from "@/lib/visibility";

export const dynamic = "force-dynamic";

const NONE = { status: 404, headers: { "cache-control": "private, no-store" } };
const keyOf = (d: SearchDoc) => `${d.k}:${d.id ?? d.u}`;

/** 숨긴 것이 든 곳이 통째로 숨었으면 관리자 주소(/private…)로 — 하나만 숨긴 것은 공개 페이지에서 관리자에게 보인다 */
function privateHref(u: string, publicPosts: Set<string>): string {
  const [path] = u.split("?");
  const [, seg, slug] = path.split("/");
  const hidden =
    seg === "p"
      ? !publicPosts.has(path)
      : seg === "projects"
        ? isHiddenProject(slug)
        : seg === "channels"
          ? isHiddenChannel(slug)
          : seg === "lab"
            ? isHiddenLabTopic(slug)
            : false;
  return hidden ? `/private${u}` : u;
}

export async function GET() {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) return new Response(null, NONE);

  const reviewsP = reviewLogs();
  const pendingP = Promise.all(allLabTopics().map(async (t) => [t, await pendingSources(t.slug, reviewsP).catch(() => ({ notes: [], research: [] }))] as const));
  const pub = buildSearchIndex();
  const seen = new Set(pub.map(keyOf));
  const publicPosts = new Set(pub.filter((d) => d.k === "devlog" || d.k === "channellog" || d.k === "lablog").map((d) => d.u));
  const docs: SearchDoc[] = [];
  const add = (d: SearchDoc) => {
    const key = keyOf(d);
    if (seen.has(key)) return;
    seen.add(key);
    docs.push({ ...d, u: privateHref(d.u, publicPosts), h: 1 });
  };
  for (const d of buildSearchIndex({ all: true })) add(d);
  // 검수 중인 랩로그 — Blob에만 있다
  const topicName = new Map(getLabCards({ all: true }).map((t) => [t.slug, { ko: t.name, en: t.nameEn }]));
  for (const d of await reviewsP) {
    const n: { ko: string; en?: string } = topicName.get(d.repo) ?? { ko: d.repo };
    add(
      compact({
        k: "lablog",
        u: `/private${postPath(d)}`,
        d: d.date,
        t: termsOnly(d.title),
        te: d.titleEn && termsOnly(d.titleEn),
        s: plainText(d.summary, 300),
        se: plainText(d.summaryEn, 400),
        b: plainText(d.body),
        be: plainText(d.bodyEn),
        src: n.ko,
        srcE: n.en,
      }),
    );
  }
  for (const [t, src] of await pendingP) {
    const n = { ko: t.name, en: t.nameEn };
    for (const note of src.notes) add(noteDoc(t.slug, note, n));
    for (const r of src.research)
      add(
        compact({
          k: "research",
          u: r.href,
          d: kst(r.at),
          t: termsOnly(r.title),
          te: r.titleEn && termsOnly(r.titleEn),
          s: plainText(r.summary, 300),
          se: plainText(r.summaryEn, 400),
          src: r.tool ? `${t.name} · ${r.tool}` : t.name,
          srcE: r.tool ? `${t.nameEn ?? t.name} · ${r.tool}` : t.nameEn,
        }),
      );
  }
  return Response.json({ docs }, { headers: { "cache-control": "private, no-store" } });
}
