/**
 * 검색엔진·AI 답변 엔진이 읽는 구조화 데이터(schema.org JSON-LD)의 한 곳.
 *
 * 사이트·만든 사람에 `@id`를 달아 두면 글마다 같은 사람·같은 사이트를 가리킨다는 것을
 * 기계가 묶어 읽는다 — 글마다 이름만 적던 때는 "Jessi"가 글 수만큼 따로 있는 사람이었다 (12/14).
 * 넣는 쪽은 반드시 `ldJson()`을 거친다 (lib/ld-json.ts — 모델이 쓴 제목이 들어간다).
 * 숨긴 글·프로젝트는 여기를 부르지 않는다 — 부르는 쪽이 공개 목록만 넘긴다.
 */
import type { DevlogEntry } from "./content";
import { postPath } from "./post-id";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./site";
import { plainTerms } from "./term-marker";

export const WEBSITE_ID = `${SITE_URL}/#website`;
export const PERSON_ID = `${SITE_URL}/#person`;

export const PERSON = {
  "@type": "Person",
  "@id": PERSON_ID,
  name: "Jessi",
  url: `${SITE_URL}/about`,
  sameAs: ["https://github.com/jessi-Kang"],
};

export const WEBSITE = {
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  inLanguage: ["ko", "en"],
  author: { "@id": PERSON_ID },
  publisher: { "@id": PERSON_ID },
};

/** 처음 발행 시각 — frontmatter `publishedAt`, 없으면 새벽 4시 KST 실행 근사 */
export function publishedTime(d: Pick<DevlogEntry, "date" | "publishedAt">): string {
  return d.publishedAt ?? `${d.date}T19:00:00Z`;
}

/** 글이 속한 곳 — 빵부스러기 둘째 칸 */
function parentOf(d: DevlogEntry, parentName: string): { name: string; url: string } {
  if (d.channel) return { name: parentName, url: `${SITE_URL}/channels/${d.repo}` };
  if (d.lab) return { name: parentName, url: `${SITE_URL}/lab/${d.repo}` };
  return { name: parentName, url: `${SITE_URL}/projects/${d.repo}` };
}

export function breadcrumb(items: { name: string; url: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
  };
}

/** 글 페이지 — 글 + 빵부스러기 + 사이트·사람을 한 묶음(@graph)으로 */
export function postGraph(d: DevlogEntry, parentName: string) {
  const url = `${SITE_URL}${postPath(d)}`;
  const parent = parentOf(d, parentName);
  const section = d.channel ? "채널로그" : d.lab ? "랩로그" : "데브로그";
  const summary = d.summary ? plainTerms(d.summary) : undefined;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#article`,
        url,
        mainEntityOfPage: url,
        headline: d.title,
        ...(d.titleEn ? { alternativeHeadline: d.titleEn } : {}),
        ...(summary ? { description: summary } : {}),
        datePublished: publishedTime(d),
        inLanguage: "ko",
        articleSection: section,
        about: { "@type": "Thing", name: parentName, url: parent.url },
        image: `${url}/opengraph-image`,
        author: { "@id": PERSON_ID },
        publisher: { "@id": PERSON_ID },
        isPartOf: { "@id": WEBSITE_ID },
      },
      breadcrumb([{ name: SITE_NAME, url: SITE_URL }, parent, { name: d.title, url }]),
      WEBSITE,
      PERSON,
    ],
  };
}
