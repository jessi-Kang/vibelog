/**
 * 영어 화면에서 공유한 주소의 미리보기 카드 (12/13). 글·프로젝트·채널·주제·리서치 페이지는 미리 만들어 두는
 * 페이지라 링크 미리보기(og 태그·카드 그림)가 한국어 하나로 굳는다. 영어로 공유하면 /s/en<원래 주소>로 보내
 * 여기서 영어 제목·설명·카드를 띄우고, 사람은 원래 주소에 lang=en을 붙여 옮긴다 (app/s/en, 카드 그림은 app/s/og).
 * 원래 페이지가 보여 주지 않는 것(숨긴 프로젝트·채널·주제, 공개 전 리서치)은 여기서도 없는 주소다.
 */
import { getDevlogs, getProject } from "./content";
import { findByPostId } from "./post-id";
import { projectBlurb, projectName } from "./project-name";
import { channelOf } from "./channels";
import { labTopicOf } from "./lab";
import { loadResearch } from "./lab-research";
import { isPublicResearch } from "./lab-sources";
import { isHiddenChannel, isHiddenLabTopic } from "./visibility";

export interface EnCard {
  /** 원래 페이지 주소 (lang=en은 붙이는 쪽이 단다) */
  path: string;
  title: string;
  description?: string;
  card: { eyebrow: string; title: string; sub?: string; meta: string };
}

const SITE_EN = "Build logs of the things I make and run with vibe coding. Every night, the day's records become new logs automatically.";
const SLUG = /^[\w.-]{1,100}$/;

export function enCard(segs: string[]): EnCard | null {
  if (segs.some((s) => !SLUG.test(s))) return null;
  const [a, b, c, d] = segs;
  if (segs.length === 0) {
    return { path: "/", title: "vibelog", description: SITE_EN, card: { eyebrow: "auto-published devlog", title: "A record of what I'm building", sub: SITE_EN, meta: "vibelog.space" } };
  }
  if (a === "p" && b && segs.length === 2) {
    const post = findByPostId(getDevlogs(), b);
    if (!post) return null;
    const title = post.titleEn || post.title;
    const description = post.summaryEn || post.summary;
    const kind = post.channel ? "channel log" : post.lab ? "lab log" : "devlog";
    return { path: `/p/${b}`, title, description, card: { eyebrow: kind, title, sub: description, meta: `${projectName(post.repo, true)} · ${post.date}` } };
  }
  if (a === "projects" && b && segs.length === 2) {
    const p = getProject(b);
    if (!p) return null;
    const name = projectName(p.slug, true);
    const description = projectBlurb(p, true);
    return { path: `/projects/${b}`, title: name, description, card: { eyebrow: p.status ?? "project", title: name, sub: description, meta: `${getDevlogs(b).length} devlogs` } };
  }
  if (a === "channels" && b && segs.length === 2) {
    const ch = channelOf(b);
    if (!ch || isHiddenChannel(b)) return null;
    const name = ch.nameEn || ch.name;
    const description = ch.aboutEn || `${name} channel log`;
    return { path: `/channels/${b}`, title: name, description, card: { eyebrow: "channel", title: name, sub: description, meta: `${getDevlogs(b).filter((x) => x.channel).length} channel logs` } };
  }
  if (a === "lab" && b && (segs.length === 2 || (segs.length === 4 && c === "r" && d))) {
    const t = labTopicOf(b);
    if (!t || isHiddenLabTopic(b)) return null;
    const name = t.nameEn || t.name;
    if (segs.length === 2) {
      const description = t.aboutEn || `${name} lab log`;
      return { path: `/lab/${b}`, title: name, description, card: { eyebrow: "lab", title: name, sub: description, meta: `${getDevlogs(b).filter((x) => x.lab).length} lab logs` } };
    }
    if (!isPublicResearch(b, d!)) return null;
    const r = loadResearch(b).find((x) => x.id === d);
    if (!r) return null;
    const title = r.titleEn || r.title;
    const description = r.summaryEn || r.summary;
    return { path: `/lab/${b}/r/${d}`, title, description, card: { eyebrow: "research", title, sub: description, meta: name } };
  }
  return null;
}
