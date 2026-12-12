/**
 * 숨긴 프로젝트의 내용 — 로그인한 관리자에게만 (topic vibelog-hidden, lib/hidden-projects.ts).
 * 공개 전 채널(lib/channels.ts PUBLIC_CHANNELS 밖)의 채널로그 글과 홈 "채널" 칸도 여기로만 내려간다.
 *
 * 방문자 화면은 미리 만들어 둔 그대로 보내고, 관리자로 확인된 브라우저만 여기서 숨긴 프로젝트·
 * 글·쇼츠·가리지 않은 지난 실행을 받아 끼워 넣는다 (components/private-data.tsx). 숨긴 내용이
 * 방문자 페이지 소스에 남지 않게 하려는 것이다. 관리자가 아니면 내용 없이 404 — 숨긴 것이
 * 있는지조차 알리지 않는다.
 */
import { fmtShort, getChannelCards, getDevlogs, getProjects, getRunLog, getShorts } from "@/lib/content";
import { isHiddenChannel, isHiddenPost } from "@/lib/visibility";
import { hasDb } from "@/lib/db";
import { isHiddenProject } from "@/lib/hidden-projects";
import { postPath } from "@/lib/post-id";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

  const all = { all: true };
  const projects = getProjects(all)
    .filter((p) => isHiddenProject(p.slug))
    .map((p) => ({ ...p, href: `/private/projects/${p.slug}` }));
  // 프로젝트·채널째 숨긴 글과, 관리자가 글 하나만 숨긴 것 (lib/visibility.ts)
  // 무엇 때문에 안 보이나 — 칩이 "숨긴 글"·"숨긴 채널"·"숨긴 프로젝트"로 대상을 말한다
  const hiddenBy = (d: { repo: string; date: string; channel?: unknown }) =>
    d.channel && isHiddenChannel(d.repo)
      ? ("channel" as const)
      : !d.channel && isHiddenProject(d.repo)
        ? ("project" as const)
        : isHiddenPost(d.repo, d.date)
          ? ("post" as const)
          : null;
  const hiddenPost = (d: { repo: string; date: string; channel?: unknown }) => hiddenBy(d) !== null;
  const devlogs = getDevlogs(undefined, all)
    .filter(hiddenPost)
    .map((d) => ({
      repo: d.repo,
      date: d.date,
      dateShort: fmtShort(d.date),
      title: d.title,
      ...(d.titleEn ? { titleEn: d.titleEn } : {}),
      ...(d.summary ? { summary: d.summary } : {}),
      ...(d.summaryEn ? { summaryEn: d.summaryEn } : {}),
      ...(d.commits != null ? { commits: d.commits } : {}),
      ...(d.prs ? { prs: d.prs } : {}),
      ...(d.intro ? { intro: true } : {}),
      ...(d.hasFail ? { hasFail: true } : {}),
      ...(d.short ? { short: true } : {}),
      href: `/private${postPath(d)}`,
      hiddenBy: hiddenBy(d)!,
      ...(d.channel ? { channelPosts: d.channel.posts } : {}),
    }));
  const titles = new Map(getDevlogs(undefined, all).map((d) => [`${d.repo}/${d.date}`, d] as const));
  const shorts = getShorts(all)
    .filter((s) => isHiddenProject(s.repo) || isHiddenPost(s.repo, s.date))
    .map((s) => {
      const d = titles.get(`${s.repo}/${s.date}`);
      return {
        ...s,
        title: d?.title ?? s.hook,
        ...(d?.titleEn ? { titleEn: d.titleEn } : {}),
        ...(d ? { href: `/private${postPath(d)}` } : {}),
        hiddenBy: isHiddenProject(s.repo) ? ("project" as const) : ("post" as const),
      };
    });
  // 홈·채널 목록의 채널 칸 — 숨긴 채널과, 글을 숨겨 방문자 칸 수가 달라진 공개 채널 (하나뿐인 글을
  // 숨기면 공개 칸에서 통째로 빠진다). 공개 채널은 hiddenChannel 없이 보내 공개 주소로 잇는다
  const publicCards = new Map(getChannelCards().map((c) => [c.slug, c] as const));
  const channels = getChannelCards(all)
    .filter((c) => isHiddenChannel(c.slug) || publicCards.get(c.slug)?.logs !== c.logs)
    .map((c) => {
      // 최근 채널로그가 방문자에게 안 보이는 글이면(채널째 숨김, 또는 그 글만 숨김) 관리자 주소로 잇는다
      const pub = publicCards.get(c.slug)?.latest;
      const latest = c.latest && pub?.href !== c.latest.href ? { ...c.latest, href: `/private${c.latest.href}` } : c.latest;
      return {
        ...c,
        ...(latest ? { latest } : {}),
        ...(isHiddenChannel(c.slug) ? { hiddenChannel: true } : {}),
        visibleLogs: publicCards.get(c.slug)?.logs ?? 0,
      };
    });
  return Response.json(
    { projects, devlogs, shorts, channels, run: getRunLog(all) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
