/**
 * 글 페이지 본문 — 공개 주소(/p/<id>)와 관리자 전용 주소(/private/p/<id>)가 같이 쓴다.
 * 숨긴 프로젝트의 글(hidden)은 검색엔진용 정보를 넣지 않고, 이어 읽기 목록과 댓글을 두지 않는다.
 */
import { ldJson } from "@/lib/ld-json";
import { postGraph } from "@/lib/structured-data";
import { PostClient } from "@/components/post-client";
import { fmtDate, fmtShort, getProject, type DevlogEntry } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { sourceCount } from "@/lib/source-count";
import { projectIconOf, projectName } from "@/lib/project-name";
import { isHiddenProject } from "@/lib/hidden-projects";
import { isHiddenChannel, isHiddenLabTopic, isHiddenPost, overrideOf } from "@/lib/visibility";
import { labTopicOf } from "@/lib/lab";
import { oneLineOf } from "@/lib/one-line";
import { channelOf } from "@/lib/channels";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { PublishAt } from "@/components/private-data";

export function PostView({ d, all, hidden = false }: { d: DevlogEntry; all: DevlogEntry[]; hidden?: boolean }) {
  const project = getProject(d.repo, { all: hidden });
  const about = project?.about ?? (d.lab ? labTopicOf(d.repo)?.about : d.channel ? channelOf(d.repo)?.about : undefined);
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
          hasShort: Boolean(x.short),
          hasFail: x.hasFail,
          sources: sourceCount(x),
        }));
  // 같은 프로젝트의 가까운 날 3편 — 쇼츠가 없는 글의 오른쪽 칸 (이 글 바로 뒤 2편 + 바로 앞 1편, 모자라면 있는 쪽으로)
  const mine = all.filter((x) => x.repo === d.repo && !x.intro);
  const mi = mine.indexOf(d);
  const near = mi < 0 ? [] : [mine[mi - 1], mine[mi + 1], mine[mi + 2], mine[mi - 2], mine[mi - 3]].filter((x): x is DevlogEntry => Boolean(x));
  const sameProject = near
    .slice(0, 3)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ href: href(x), date: fmtDate(x.date), dateEn: fmtDate(x.date, "en"), title: x.title, titleEn: x.titleEn }));
  // 소개 글 — 이 글 제목 아래 프로젝트 설명이 여기로 간다. 소개 글 자신에는 붙이지 않는다
  const intro = d.intro ? undefined : all.find((x) => x.repo === d.repo && x.intro);

  // 글 하나의 숨김·공개 — 프로젝트·채널째 숨겨져 있으면 그쪽 페이지에서 바꾼다 (글만 공개해도 안 보이므로)
  const parentName = { ko: project?.name ?? (d.lab ? labTopicOf(d.repo)?.name : undefined) ?? projectName(d.repo), en: project?.nameEn ?? (d.lab ? labTopicOf(d.repo)?.nameEn : undefined) };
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
          // 검색엔진·AI 답변 엔진용 글 정보 — 발행 시각·쓴 사람·속한 프로젝트와 빵부스러기 (lib/structured-data.ts)
          dangerouslySetInnerHTML={{
            __html: ldJson(postGraph(d, parentName.ko)),
          }}
        />
      )}
      <PostClient
        nearby={nearby}
        sameProject={sameProject}
        hidden={hidden}
        titleAside={
          // 채널·프로젝트·주제째 숨긴 글은 글 하나만 공개해도 안 보이므로 제목 옆에는 아무것도 두지 않고,
          // 메타 줄의 프로젝트(채널·주제) 이름 옆 눈 아이콘이 그쪽을 바꾼다 (projectAside, 12/13)
          parentHidden ? undefined : (
            <span className="flex items-center gap-2">
              {/* 검수 중인 랩로그는 공개 예약이 걸린 숨김이다 — "공개하기"를 누르면 예약을 기다리지 않고 공개된다 (scripts/lab-release.ts) */}
              {reviewAt && <PublishAt at={reviewAt} />}
              {/* 앱으로 설치하면 주소창이 없어 글 주소를 꺼낼 길이 이것뿐이다. 숨긴 글(관리자 화면)에는 두지 않는다 */}
              {/* 아이콘 사이는 다른 자리(소개 카드·리서치·메모·작업 기록)와 같이 버튼 칸 2px — 글리프 사이 16px (12/18) */}
              <span className="flex items-center gap-0.5 hit-pair [--pair-shift:7px]">
                {!hidden && <ShareButton path={postPath(d)} />}
                <VisibilityToggle kind="post" id={`${d.repo}/${d.date}`} hidden={isHiddenPost(d.repo, d.date) || (inReviewNow && override !== "public")} name={{ ko: d.title, en: d.titleEn }} />
              </span>
            </span>
          )
        }
        projectAside={
          // 칩으로 무엇이 숨겨졌는지만 적던 때는 풀려면 프로젝트 페이지로 가야 했다. 누르면 확인 창이 대상 이름을 보여 준다
          parentHidden ? (
            <VisibilityToggle kind={d.channel ? "channel" : d.lab ? "lab" : "project"} id={d.repo} hidden name={parentName} size="sm" />
          ) : undefined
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
          ...(d.newsShas ? { newsShas: d.newsShas } : {}),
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
          sources: sourceCount(d),
          ...(d.channel ? { channel: d.channel } : {}),
          ...(d.lab ? { lab: d.lab } : {}),
          project: {
            name: project?.name ?? projectName(d.repo),
            nameEn: project?.nameEn ?? (project ? undefined : projectName(d.repo, true)),
            about,
            line: oneLineOf(d.repo, about),
            aboutEn: project?.aboutEn ?? (d.lab ? labTopicOf(d.repo)?.aboutEn : d.channel ? channelOf(d.repo)?.aboutEn : undefined),
            introHref: intro ? href(intro) : undefined,
            icon: project?.icon ?? projectIconOf(d.repo),
            // 공개 레포의 커밋만 GitHub로 잇는다 — 비공개 레포·숨긴 프로젝트는 글자 그대로
            ...(!hidden && project && project.private === false && !isHiddenProject(d.repo) ? { commitBase: `${project.repoUrl}/commit/` } : {}),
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
