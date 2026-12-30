/**
 * 숨긴 프로젝트의 내용 — 로그인한 관리자에게만 (topic vibelog-hidden, lib/hidden-projects.ts).
 * 공개 전 채널(lib/channels.ts PUBLIC_CHANNELS 밖)의 채널로그 글과 홈 "채널" 칸도 여기로만 내려간다.
 *
 * 방문자 화면은 미리 만들어 둔 그대로 보내고, 관리자로 확인된 브라우저만 여기서 숨긴 프로젝트·
 * 글·쇼츠·가리지 않은 지난 실행을 받아 끼워 넣는다 (components/private-data.tsx). 숨긴 내용이
 * 방문자 페이지 소스에 남지 않게 하려는 것이다. 관리자가 아니면 내용 없이 404 — 숨긴 것이
 * 있는지조차 알리지 않는다.
 */
import { type ChannelPostRef, type LabNoteInfo, fmtShort, inReview, getChannelCards, getDevlogs, getLabCards, getProjects, getRunLog, getShorts } from "@/lib/content";
import { isHiddenChannel, isHiddenChannelPost, isHiddenLabNote, isHiddenLabTopic, isHiddenPost, isHiddenShort, overrideOf } from "@/lib/visibility";
import { shortcode } from "@/lib/channel-insights";
import { pendingChannelPosts, readPendingPosts } from "@/lib/channel-pending";
import { kept, wantsFresh } from "@/lib/kept";
import { readPending, readReviewLogs } from "@/lib/lab-blob";
import { hasBlob } from "@/lib/channel-store";
import { allChannels } from "@/lib/channels";
import { allLabTopics } from "@/lib/lab";
import { pendingSources, reviewLogs } from "@/lib/lab-sources";
import { hasDb } from "@/lib/db";
import { isHiddenProject } from "@/lib/hidden-projects";
import { aliasesFor } from "@/lib/hidden-aliases";
import { postPath } from "@/lib/post-id";
import { sourceCount } from "@/lib/source-count";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";

// 저장소 읽기 셋 — 앞서 읽어 둔 값을 먼저 주고 지난 값이면 브라우저가 `?fresh=1`로 한 번 더 받는다 (lib/kept.ts, 12/31)
const keptReviews = kept("lab-review", 20, () => readReviewLogs());
const keptSources = kept("lab-pending", 20, (topic: string) => readPending(topic));
const keptPosts = kept("private-posts", 60, readPendingPosts);

export async function GET(req: Request) {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

  const all = { all: true };
  const fresh = wantsFresh(req);
  let stale = false;
  const take = async <T,>(p: Promise<{ value: T; stale: boolean }>): Promise<T> => {
    const k = await p;
    stale ||= k.stale;
    return k.value;
  };
  // Blob을 읽는 셋은 서로 기다리지 않게 먼저 띄운다 — 차례로 읽던 때는 관리자 화면이 몇 초씩 늦게 채워졌다 (12/14)
  const reviewsP = reviewLogs(() => take(keptReviews([], fresh)));
  // 주제마다 Blob 소스 읽기는 검수 중인 글을 기다리지 않고 바로 시작한다
  const labPendingP = Promise.all(
    allLabTopics().map(async (t) => [t.slug, await pendingSources(t.slug, reviewsP, (topic) => take(keptSources([topic], fresh))).catch(() => ({ notes: [], research: [] }))] as const),
  ).then((x) => Object.fromEntries(x));
  const pendingPostsP = hasBlob()
    ? Promise.all(
        allChannels()
          .filter((c) => !isHiddenChannel(c.slug) && !c.slug.startsWith("test-"))
          .map((c) =>
            take(keptPosts([c.slug], fresh))
              .then((records) => pendingChannelPosts(c.slug, "only", records))
              .then((ps) => ps.map((p) => ({ ...p, repo: c.slug })), () => []),
          ),
      ).then((x) => x.flat())
    : Promise.resolve([]);
  const projects = getProjects(all)
    .filter((p) => isHiddenProject(p.slug))
    .map((p) => ({ ...p, href: `/private/projects/${p.slug}` }));
  // 프로젝트·채널째 숨긴 글과, 관리자가 글 하나만 숨긴 것 (lib/visibility.ts)
  // 무엇 때문에 안 보이나 — 칩이 "숨긴 글"·"숨긴 채널"·"숨긴 프로젝트"로 대상을 말한다
  const hiddenBy = (d: { repo: string; date: string; channel?: unknown; lab?: LabNoteInfo }) =>
    d.channel && isHiddenChannel(d.repo)
      ? ("channel" as const)
      : d.lab && isHiddenLabTopic(d.repo)
        ? ("lab" as const)
      : !d.channel && !d.lab && isHiddenProject(d.repo)
        ? ("project" as const)
        : isHiddenPost(d.repo, d.date) || inReview(d)
          ? ("post" as const)
          : null;
  const hiddenPost = (d: { repo: string; date: string; channel?: unknown; lab?: LabNoteInfo }) => hiddenBy(d) !== null;
  // 검수 중인 랩로그는 Blob에 있다 — 숨긴 글처럼 끼우고, 칩 옆에 공개 시각을 붙인다 (lib/lab-sources.ts)
  const reviews = await reviewsP;
  const devlogs = [...getDevlogs(undefined, all).filter((d) => hiddenPost(d) && !inReview(d)), ...reviews]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((d) => ({
      repo: d.repo,
      date: d.date,
      dateShort: fmtShort(d.date),
      title: d.title,
      ...(d.titleEn ? { titleEn: d.titleEn } : {}),
      ...(d.summary ? { summary: d.summary } : {}),
      ...(d.summaryEn ? { summaryEn: d.summaryEn } : {}),
      ...(d.commits != null ? { commits: d.commits } : {}),
      sources: sourceCount(d),
      ...(d.intro ? { intro: true } : {}),
      ...(d.hasFail ? { hasFail: true } : {}),
      ...(d.publishedAt ? { publishedAt: d.publishedAt } : {}),
      ...(d.short ? { short: true } : {}),
      href: `/private${postPath(d)}`,
      hiddenBy: hiddenBy(d) ?? ("post" as const),
      ...(d.lab?.reviewUntil && !overrideOf("post", `${d.repo}/${d.date}`) ? { until: d.lab.reviewUntil } : {}),
      ...(d.channel ? { channelPosts: d.channel.posts } : {}),
    }));
  const titles = new Map(getDevlogs(undefined, all).map((d) => [`${d.repo}/${d.date}`, d] as const));
  const shorts = getShorts(all)
    .filter((s) => isHiddenProject(s.repo) || isHiddenPost(s.repo, s.date) || isHiddenShort(s.repo, s.date))
    .map((s) => {
      const d = titles.get(`${s.repo}/${s.date}`);
      return {
        ...s,
        title: d?.title ?? s.hook,
        ...(d?.titleEn ? { titleEn: d.titleEn } : {}),
        ...(d ? { href: `/private${postPath(d)}` } : {}),
        hiddenBy: isHiddenProject(s.repo) ? ("project" as const) : isHiddenPost(s.repo, s.date) ? ("post" as const) : ("short" as const),
      };
    });
  // 홈·채널 목록의 채널 칸 — 숨긴 채널과, 글을 숨겨 방문자 칸 수가 달라진 공개 채널 (하나뿐인 글을
  // 숨기면 공개 칸에서 통째로 빠진다). 공개 채널은 hiddenChannel 없이 보내 공개 주소로 잇는다
  // 별칭 글자 — 방문자 칸의 "미공개 A" 카드를 이 글자로 찾아 원래 카드로 바꾼다
  const channelAlias = aliasesFor("channel");
  const labAlias = aliasesFor("lab");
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
        ...(isHiddenChannel(c.slug) ? { hiddenChannel: true, alias: channelAlias[c.slug] } : {}),
        visibleLogs: publicCards.get(c.slug)?.logs ?? 0,
      };
    });
  // 홈·실험실 목록의 실험실 칸 — 채널 칸과 같다: 숨긴 주제와, 글을 숨겨 방문자 칸 수가 달라진 공개 주제
  const publicLab = new Map(getLabCards().map((t) => [t.slug, t] as const));
  const lab = getLabCards(all)
    .filter((t) => isHiddenLabTopic(t.slug) || publicLab.get(t.slug)?.logs !== t.logs)
    .map((t) => {
      const pub = publicLab.get(t.slug)?.latest;
      const latest = t.latest && pub?.href !== t.latest.href ? { ...t.latest, href: `/private${t.latest.href}` } : t.latest;
      return {
        ...t,
        ...(latest ? { latest } : {}),
        ...(isHiddenLabTopic(t.slug) ? { hiddenTopic: true, alias: labAlias[t.slug] } : {}),
        visibleLogs: publicLab.get(t.slug)?.logs ?? 0,
      };
    });
  // 하나씩 숨긴 채널 게시물 — 공개한 글에 든 것과 아직 글이 안 된 것. 숨긴 글·채널의 것은 위 devlogs가 이미 준다
  const hiddenChannelPosts: (ChannelPostRef & { repo: string; logHref?: string })[] = getDevlogs(undefined, all)
    .filter((d) => d.channel && !hiddenPost(d))
    .flatMap((d) =>
      (d.channel?.posts ?? []).filter((p) => isHiddenChannelPost(d.repo, shortcode(p.permalink))).map((p) => ({ ...p, repo: d.repo, logHref: postPath(d) })),
    );
  hiddenChannelPosts.push(...(await pendingPostsP));
  // 하나씩 숨긴 실험실 메모 — 공개한 주제의 공개한 글에 든 것
  const hiddenLabNotes = getDevlogs(undefined, all)
    .filter((d) => d.lab && !isHiddenLabTopic(d.repo) && !isHiddenPost(d.repo, d.date) && !inReview(d))
    .flatMap((d) => (d.lab?.notes ?? []).filter((n) => isHiddenLabNote(d.repo, n.id)).map((n) => ({ ...n, repo: d.repo, logHref: postPath(d) })));
  // 아직 공개된 랩로그에 들어가지 않은 실험실 소스 — 채팅에서 받아 Blob에 적은 즉시 관리자에게만 보인다 (12/13)
  const labPending = await labPendingP;
  return Response.json(
    { projects, devlogs, shorts, channels, lab, hiddenChannelPosts, hiddenLabNotes, labPending, run: getRunLog(all), stale },
    { headers: { "cache-control": "private, no-store" } },
  );
}
