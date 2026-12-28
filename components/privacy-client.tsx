"use client";
/**
 * 개인정보처리방침 (12/15) — 유튜브 성과를 읽는 Google OAuth 앱을 프로덕션으로 게시하려면 동의 화면에 이 주소가 있어야 한다.
 * 실제로 받는 것만 적는다: 댓글 로그인(lib/comments.ts·auth.ts), 방문 통계(components/analytics.tsx), 방문 행동 기록(lib/track.ts),
 * 채널 성과(scripts/channel-insights*.ts)·구글 검색 성과(scripts/channel-search.ts), 유튜브 플레이어(youtube-nocookie). 받는 것이 바뀌면 여기도 고친다
 */
import { useLang } from "@/components/lang";
import { HighlightText } from "@/components/highlight-text";
import { PageContainer } from "@/components/page-container";
import { Arrow, SectionHeader } from "@/components/ui";
import { DocLayout } from "@/components/doc-layout";
import Link from "@/components/intent-link";
import { ev } from "@/lib/track";

type L = { ko: string; en: string };

const SECTIONS: { id: string; title: L; body: L[]; links?: { href: string; label: L }[] }[] = [
  {
    id: "visitors",
    title: { ko: "방문자", en: "Visitors" },
    body: [
      {
        ko: "글을 읽는 데는 로그인이 필요하지 않습니다. 방문 수는 Cloudflare Web Analytics로 셉니다. 쿠키를 남기지 않고, 어느 페이지를 몇 번 열었는지만 모아서 보여 줍니다.",
        en: "Reading needs no sign-in. Visits are counted with Cloudflare Web Analytics, which sets no cookies and only reports how often each page was opened.",
      },
      {
        ko: "방문 중에 한 일도 이 사이트에 따로 적습니다. 어느 페이지를 열고 얼마나 읽었는지, 어떤 카드와 탭을 눌렀는지, 영상을 어디까지 봤는지, 어느 사이트에서 들어왔는지입니다. ==방문을 구분하는 값은 탭을 닫으면 지워지는 무작위 번호 하나뿐입니다.== 쿠키와 IP 주소, 브라우저 정보, 검색어는 저장하지 않고, 13개월이 지나면 지웁니다.",
        en: "This site also keeps its own record of what happens during a visit: which pages were opened and how far they were read, which cards and tabs were pressed, how much of a video was watched, and which site the visit came from. ==A visit is told apart only by a random number that is deleted when the tab closes.== No cookies, IP addresses, browser details or search words are stored, and records are deleted after 13 months.",
      },
      {
        ko: "채널 게시물의 유튜브 영상은 쿠키를 남기지 않는 유튜브 플레이어(youtube-nocookie.com)로 띄웁니다. 재생을 누르면 영상은 유튜브에서 받아 옵니다.",
        en: "YouTube videos in channel posts play in YouTube's privacy-enhanced player (youtube-nocookie.com). When you press play, the video is loaded from YouTube.",
      },
    ],
  },
  {
    id: "comments",
    title: { ko: "댓글", en: "Comments" },
    body: [
      {
        ko: "댓글을 쓰려면 Google로 로그인합니다. 그때 받은 이름과 메일 주소, 쓴 댓글을 저장합니다. ==메일 주소는 관리자인지 확인하고 내 댓글에 답글이 달렸을 때 알림 메일을 보내는 데만 씁니다.== 화면에는 보이지 않고, 로그인하지 않은 방문자에게는 쓴 사람의 이름도 보이지 않습니다.",
        en: "Writing a comment requires signing in with Google. I store the name and email address from that sign-in, plus the comments you write. ==The email is used only to check whether you are the admin and to email you when someone replies to your comment.== It is never shown, and visitors who are not signed in don't see commenters' names.",
      },
      {
        ko: "댓글을 지우거나 저장된 정보를 지우고 싶으면 아무 글에나 댓글로 알려 주세요.",
        en: "To delete a comment or your stored information, leave a comment on any post.",
      },
    ],
  },
  {
    id: "channels",
    title: { ko: "연결한 채널 계정", en: "Connected channel accounts" },
    body: [
      {
        ko: "채널 페이지의 성과 탭은 제가 운영하는 인스타그램과 유튜브 채널의 숫자를 보여 줍니다. 그 채널에 제가 직접 권한을 준 토큰으로 Instagram Graph API, YouTube Data API, YouTube Analytics API에서 조회, 재생, 시청 시간, 구독처럼 채널과 게시물 단위로 합친 숫자만 읽습니다. 시청자 한 사람 한 사람의 정보는 받지 않습니다. 채널 프로필이 구글 검색에 나온 횟수와 눌린 횟수, 검색어는 Search Console API에서 같은 방식으로 합친 숫자만 읽습니다.",
        en: "The Performance tab on a channel page shows numbers from the Instagram and YouTube channels I run. Using tokens I granted for my own channels, it reads only totals per channel and per post, such as views, plays, watch time and subscribers, from the Instagram Graph API, YouTube Data API and YouTube Analytics API. No data about individual viewers is collected. How often a channel profile appeared and was clicked in Google Search, and the search terms, are read the same way as totals from the Search Console API.",
      },
      {
        ko: "==읽은 숫자는 그 채널의 성과 화면과 채널로그 글을 쓰는 데만 쓰고, 팔거나 다른 곳에 넘기지 않습니다.== 토큰은 공개되지 않는 곳에 비밀값으로 두고, 권한은 Google 계정의 보안 설정에서 언제든 거둘 수 있습니다.",
        en: "==These numbers are used only for that channel's Performance tab and its channel logs, and are never sold or passed to anyone else.== Tokens are kept as private secrets, and access can be revoked at any time from the Google account's security settings.",
      },
      {
        ko: "유튜브 값을 읽는 것은 YouTube API 서비스를 쓰는 것이라 YouTube 서비스 약관과 Google 개인정보처리방침을 따릅니다.",
        en: "Reading YouTube data uses the YouTube API Services, so the YouTube Terms of Service and the Google Privacy Policy apply.",
      },
    ],
    links: [
      { href: "https://www.youtube.com/t/terms", label: { ko: "YouTube 서비스 약관", en: "YouTube Terms of Service" } },
      { href: "https://policies.google.com/privacy", label: { ko: "Google 개인정보처리방침", en: "Google Privacy Policy" } },
      { href: "https://myaccount.google.com/permissions", label: { ko: "Google 계정에 연결된 앱", en: "Apps connected to a Google account" } },
    ],
  },
];

export function PrivacyClient() {
  const { lang } = useLang();
  const t = (l: L) => l[lang];
  return (
    <PageContainer>
      <DocLayout
        tocLabel={lang === "ko" ? "이 페이지" : "On this page"}
        toc={SECTIONS.map((s) => ({ id: s.id, label: t(s.title) }))}
        aside={
          <Link href="/about" {...ev("doc-link", "/about", false)} className="hit self-start px-1 font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85">
            <Arrow dir="left" />{lang === "ko" ? "소개로" : "Back to About"}
          </Link>
        }
      >
        <div className="flex flex-col gap-3.5">
          <SectionHeader level={1} title={lang === "ko" ? "개인정보처리방침" : "Privacy policy"} />
          <p className="m-0 text-md leading-relaxed text-ink-soft">
            {lang === "ko"
              ? "vibelog가 무엇을 받고 어디에 쓰는지 적었습니다. 2026년 12월 15일에 처음 썼습니다."
              : "What vibelog collects and what it is used for. First written on December 15, 2026."}
          </p>
        </div>
        {SECTIONS.map((s) => (
          <div key={s.id} id={s.id} className="flex scroll-mt-24 flex-col gap-4 border-t border-line pt-6">
            <h2 className="m-0 text-lg font-bold text-ink">{t(s.title)}</h2>
            {s.body.map((p, i) => (
              <p key={i} className="m-0 text-md leading-relaxed text-ink-soft"><HighlightText text={t(p)} /></p>
            ))}
            {s.links && (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {s.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className="hit inline-flex items-center font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85">
                      {t(l.label)}<Arrow dir="out" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </DocLayout>
    </PageContainer>
  );
}
