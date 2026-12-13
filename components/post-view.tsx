/**
 * 글 페이지 본문 — 공개 주소(/p/<id>)와 관리자 전용 주소(/private/p/<id>)가 같이 쓴다.
 * 숨긴 프로젝트의 글(hidden)은 검색엔진용 정보를 넣지 않고, 이어 읽기 목록과 댓글을 두지 않는다.
 */
import { ldJson } from "@/lib/ld-json";
import { PostClient } from "@/components/post-client";
import { fmtDate, fmtShort, getProject, type DevlogEntry } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { projectIconOf, projectName } from "@/lib/project-name";
import { isHiddenProject } from "@/lib/hidden-projects";
import { isHiddenChannel, isHiddenLabTopic, isHiddenPost, overrideOf } from "@/lib/visibility";
import { labTopicOf } from "@/lib/lab";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { HiddenChip, PublishAt } from "@/components/private-data";

export function PostView({ d, all, hidden = false }: { d: DevlogEntry; all: DevlogEntry[]; hidden?: boolean }) {
  const project = getProject(d.repo, { all: hidden });
  const href = (x: DevlogEntry) => (hidden ? `/private${postPath(x)}` : postPath(x));
  // 글 끝 "최근 데브로그" — 홈과 같은 순서에서 이 글의 바로 앞 1편·바로 뒤 1편.
  // 맨 앞·맨 뒤 글이면 있는 쪽 한 편만 보인다
  const at = all.indexOf(d);
  const nearby = hidden
    ? []
    : [all[at - 1], all[at + 1]]
        .filter((x): x is DevlogEntry => Boolean(x))
        .map((x) => ({
          href: postPath(x),
          date: fmtShort(x.date),
          repo: x.repo,
          title: x.title,
          titleEn: x.titleEn,
          commits: x.commits,
          intro: x.intro,
          hasFail: x.hasFail,
          ...(x.channel ? { channelPosts: x.channel.posts.length } : {}),
          ...(x.lab ? { labNotes: x.lab.notes.length } : {}),
        }));
  // 같은 프로젝트의 가까운 날 3편 — 쇼츠가 없는 글의 오른쪽 칸 (이 글 바로 뒤 2편 + 바로 앞 1편, 모자라면 있는 쪽으로)
  const mine = all.filter((x) => x.repo === d.repo && !x.intro);
  const mi = mine.indexOf(d);
  const near = mi < 0 ? [] : [mine[mi - 1], mine[mi + 1], mine[mi + 2], mine[mi - 2], mine[mi - 3]].filter((x): x is DevlogEntry => Boolean(x));
  const sameProject = near
    .slice(0, 3)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ href: href(x), date: fmtDate(x.date), title: x.title, titleEn: x.titleEn }));
  // 소개 글 — 이 글 제목 아래 프로젝트 설명이 여기로 간다. 소개 글 자신에는 붙이지 않는다
  const intro = d.intro ? undefined : all.find((x) => x.repo === d.repo && x.intro);

  // 글 하나의 숨김·공개 — 프로젝트·채널째 숨겨져 있으면 그쪽 페이지에서 바꾼다 (글만 공개해도 안 보이므로)
  const parentHidden = d.channel ? isHiddenChannel(d.repo) : d.lab ? isHiddenLabTopic(d.repo) : isHiddenProject(d.repo);
  // 검수 중인 랩로그 — 관리자가 따로 숨기거나 먼저 공개하지 않았으면 예약 시각을 숨김 표시 옆에 둔다
  const inReviewNow = Boolean(d.lab?.reviewUntil);
  const override = overrideOf("post", `${d.repo}/${d.date}`);
  const reviewAt = inReviewNow && !override ? d.lab?.reviewUntil : undefined;

  return (
    <>
      {!hidden && (
        <script
          type="application/ld+json"
          // 검색엔진용 글 정보 — 발행일·작성 주체를 구조화해 노출
          dangerouslySetInnerHTML={{
            __html: ldJson({
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: d.title,
              datePublished: `${d.date}T14:00:00Z`,
              inLanguage: "ko",
              author: { "@type": "Person", name: "Jessi" },
              ...(d.summary ? { description: d.summary } : {}),
            }),
          }}
        />
      )}
      <PostClient
        nearby={nearby}
        sameProject={sameProject}
        hidden={hidden}
        titleAside={
          // 채널·프로젝트째 숨긴 글은 여기서 바꿀 수 없어 눈 아이콘 대신 무엇이 숨겨졌는지만 적는다
          parentHidden ? (
            <span className="mt-1.5 md:mt-2.5">
              <HiddenChip by={d.channel ? "channel" : "project"} />
            </span>
          ) : (
            <span className="flex items-center gap-2">
              {/* 검수 중인 랩로그는 공개 예약이 걸린 숨김이다 — "공개하기"를 누르면 예약을 기다리지 않고 공개된다 (scripts/lab-release.ts) */}
              {reviewAt && <PublishAt at={reviewAt} />}
              {/* 앱으로 설치하면 주소창이 없어 글 주소를 꺼낼 길이 이것뿐이다. 숨긴 글(관리자 화면)에는 두지 않는다 */}
              {!hidden && <ShareButton path={postPath(d)} className="mt-0.5 md:mt-1" />}
              <VisibilityToggle kind="post" id={`${d.repo}/${d.date}`} hidden={isHiddenPost(d.repo, d.date) || (inReviewNow && override !== "public")} name={{ ko: d.title, en: d.titleEn }} className="mt-0.5 md:mt-1" />
            </span>
          )
        }
        post={{
          repo: d.repo,
          date: d.date,
          dateLabel: fmtDate(d.date),
          title: d.title,
          titleEn: d.titleEn,
          day: d.day,
          commits: d.commits,
          shas: d.shas,
          shasEn: d.shasEn,
          ...(d.pulls?.length ? { pulls: d.pulls } : {}),
          sections: d.sections,
          sectionsEn: d.sectionsEn,
          ...(d.headings ? { headings: d.headings } : {}),
          ...(d.headingsEn ? { headingsEn: d.headingsEn } : {}),
          hasEn: Boolean(d.bodyEn),
          body: d.body,
          figures: d.figures,
          videos: d.videos,
          intro: d.intro,
          ...(d.channel ? { channel: d.channel } : {}),
          ...(d.lab ? { lab: d.lab } : {}),
          project: {
            name: project?.name ?? projectName(d.repo),
            nameEn: project?.nameEn ?? (project ? undefined : projectName(d.repo, true)),
            about: project?.about ?? (d.lab ? labTopicOf(d.repo)?.about : undefined),
            aboutEn: project?.aboutEn ?? (d.lab ? labTopicOf(d.repo)?.aboutEn : undefined),
            introHref: intro ? href(intro) : undefined,
            icon: project?.icon ?? projectIconOf(d.repo),
          },
          short: d.short
            ? {
                template: d.short.template,
                duration: d.short.duration,
                media: d.short.media,
                hook: d.short.hook,
                hookKeywords: d.short.hookKeywords,
              }
            : undefined,
        }}
      />
    </>
  );
}
