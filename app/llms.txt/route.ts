/**
 * /llms.txt — AI가 사이트를 한 번에 읽는 요약 (llmstxt.org 형식: 제목, 인용 한 줄, 링크 목록).
 * 공개된 것만 싣는다 — getProjects·getDevlogs·getChannelCards·getLabCards가 숨긴 프로젝트·채널·주제·글과
 * 검수 중인 랩로그를 뺀다. 프로젝트 사이트 주소는 싣지 않는다 (live 전 주소를 공개하지 않는다, lib/public-homepage.ts)
 */
import { channelTabs, labTabs, projectTabs, type TabRoute } from "@/lib/view-tab-routes";
import { getChannelCards, getDevlogs, getLabCards, getProjects } from "@/lib/content";
import { labTopicOf } from "@/lib/lab";
import { publicResearch } from "@/lib/lab-sources";
import { postPath } from "@/lib/post-id";
import { projectName } from "@/lib/project-name";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { plainTerms } from "@/lib/term-marker";

export const dynamic = "force-static";

// 한 줄에 들어갈 값 — 줄바꿈·제어문자를 지운다 (모델이 쓴 제목·요약이 들어온다)
// eslint-disable-next-line no-control-regex
const line = (s: string) =>
  plainTerms(s)
    .replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// 대괄호를 지운다 — 모델이 쓴 제목·요약의 [글자](주소)가 이 파일에서 링크로 읽히지 않게 (lib/md-links.ts와 같은 까닭)
const bare = (s: string) => line(s).replace(/[[\]]/g, "");
const link = (name: string, url: string, note?: string) => `- [${bare(name)}](${url})${note ? `: ${bare(note)}` : ""}`;
/** 탭 주소 — 이름 줄 아래 들여 쓴 줄로 (lib/view-tab-routes.ts) */
const tabLinks = (name: string, base: string, tabs: TabRoute[]) => tabs.map((t) => `  ${link(`${name} ${t.ko}`, `${base}/${t.key}`)}`);

/** 최근 글 — 파일이 너무 커지지 않게 이만큼만. 전체 목록은 sitemap.xml */
const RECENT = 60;

export function GET() {
  const posts = getDevlogs();
  const channels = getChannelCards();
  const channelName = new Map(channels.map((c) => [c.slug, c.name]));
  // 채널로그·랩로그는 레포 자리에 채널·주제 slug가 들어 있다
  const sourceName = (d: (typeof posts)[number]) =>
    d.channel ? (channelName.get(d.repo) ?? d.repo) : d.lab ? (labTopicOf(d.repo)?.name ?? d.repo) : projectName(d.repo);
  const body = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "만든 사람 Jessi가 바이브 코딩으로 만드는 프로젝트의 작업 기록(커밋)과 운영하는 채널의 게시물, AI 도구를 쓰며 남긴 메모를 모아 글을 자동으로 발행합니다. 글은 한국어가 원본이고 영어판이 함께 있습니다(주소에 `?lang=en`을 붙이면 영어로 열립니다).",
    "",
    "- 데브로그: 프로젝트마다 하루 작업을 정리한 글",
    "- 채널로그: 채널 게시물이 모이면 쓰는 글",
    "- 랩로그: 실험실 주제의 메모로 쓰는 글",
    "",
    "## 둘러보기",
    "",
    link("소개", `${SITE_URL}/about`, "블로그가 어떻게 돌아가는지"),
    link("프로젝트 목록", `${SITE_URL}/projects`),
    link("채널 목록", `${SITE_URL}/channels`),
    link("실험실", `${SITE_URL}/lab`),
    link("전체 글", `${SITE_URL}/log`),
    link("RSS", `${SITE_URL}/feed.xml`),
    "",
    "## 프로젝트",
    "",
    ...getProjects().flatMap((p) => [
      link(p.name, `${SITE_URL}/projects/${p.slug}`, p.about ?? p.description),
      ...tabLinks(p.name, `${SITE_URL}/projects/${p.slug}`, projectTabs(p.slug)),
    ]),
    "",
    "## 채널",
    "",
    ...channels.flatMap((c) => [
      link(c.name, `${SITE_URL}/channels/${c.slug}`, c.about),
      ...tabLinks(c.name, `${SITE_URL}/channels/${c.slug}`, channelTabs(c.slug)),
    ]),
    "",
    "## 실험실",
    "",
    ...getLabCards().flatMap((t) => [link(t.name, `${SITE_URL}/lab/${t.slug}`, t.about), ...tabLinks(t.name, `${SITE_URL}/lab/${t.slug}`, labTabs(t.slug))]),
    "",
    // 리서치 — 메모에서 출발해 웹에서 찾아본 글. 방문자에게 보이는 것만(publicResearch), 주제째 숨긴 것은 getLabCards가 이미 뺀다
    ...(() => {
      const rs = getLabCards().flatMap((t) => publicResearch(t.slug).map((r) => ({ t, r })));
      if (!rs.length) return [];
      rs.sort((a, b) => b.r.at.localeCompare(a.r.at));
      return ["## 리서치", "", ...rs.map(({ t, r }) => link(`${r.at.slice(0, 10)} ${t.name} — ${r.title}`, `${SITE_URL}${r.href}`, r.summary)), ""];
    })(),
    "## 최근 글",
    "",
    ...posts.slice(0, RECENT).map((d) => link(`${d.date} ${sourceName(d)} — ${d.title}`, `${SITE_URL}${postPath(d)}`, d.summary)),
    "",
    "## Optional",
    "",
    link("사이트맵 (모든 글)", `${SITE_URL}/sitemap.xml`),
    link("커밋 규칙과 쇼츠 테마", `${SITE_URL}/about/rules`),
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
