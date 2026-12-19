import { SiteAnalytics } from "@/components/analytics";
import { Tracker } from "@/components/tracker";
import { ldJson } from "@/lib/ld-json";
import { PERSON, WEBSITE } from "@/lib/structured-data";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { JumpRail } from "@/components/jump-rail";
import { SiteHeader } from "@/components/shell";
import { InstallAppLink, InstallToast } from "@/components/install-app";
import { LangProvider, T } from "@/components/lang";
import { ShareLink } from "@/components/share";
import { ServiceWorker } from "@/components/service-worker";
import { MediaGuard } from "@/components/media-guard";
import { getChannelList, getLabList, getProjectCards } from "@/lib/content";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { Noto_Sans_KR } from "next/font/google";
import "./globals.css";

// 글꼴은 빌드 때 받아 이 사이트에서 직접 내보낸다 (12/15) — Google Fonts 스타일시트를 링크로 걸던 때는
// 페이지가 다른 서버 두 곳에 먼저 묻고 그 답을 기다린 뒤에야 글자를 그렸고, JetBrains Mono는 사이트에 둔
// 파일(globals.css)과 Google 파일을 둘 다 받았다. JetBrains Mono는 사이트에 둔 그 파일 하나만 쓴다.
// 한글 조각(unicode-range)은 그대로라 그 페이지에 쓰인 글자의 조각만 받는다
const notoSansKr = Noto_Sans_KR({
  // 굵기를 하나씩 받지 않고 가변 글꼴 하나로 — 굵기 6개 × 한글 조각 124개로 @font-face가 745개,
  // 렌더 전에 받는 스타일시트가 압축해서 145KB였다 (12/15)
  subsets: ["latin"],
  display: "swap",
  variable: "--font-noto-kr",
});


// 설치된 앱 창·모바일 상태바 색을 사이트 배경과 맞춘다.
// viewportFit cover — 하단 탭바가 iPhone 홈 인디케이터 영역(safe-area)을 읽으려면 필요
export const viewport: Viewport = {
  themeColor: "#0A0E14",
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_NAME,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": "/feed.xml" },
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    locale: "ko_KR",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  // 검색엔진 소유 확인 (Google Search Console·네이버 서치어드바이저) — 지우면 확인이 풀린다. 공개되는 값이라 비밀이 아니다
  verification: { google: "5XX8RxfxWvAD18ItJ59nBQ9DeIkNfCGlOhzGGGb06gI", other: { "naver-site-verification": "8cab251a4e8fb97048d8b6b47f648189c4a612d7" } },
};

/** 블로그가 시작한 해 — 푸터는 "시작한 해–올해"로 적는다 (같은 해면 한 번만) */
const FIRST_YEAR = 2026;
// 빌드할 때 정해진다. 밤마다 발행 커밋이 다시 배포하므로 해가 바뀌면 하루 안에 따라간다.
// 연도는 KST로 센다 — UTC로 세면 1월 1일 오전 9시 전 빌드가 전년도로 남는다
const THIS_YEAR = new Date(Date.now() + 9 * 3600_000).getUTCFullYear();
const COPYRIGHT_YEARS = THIS_YEAR > FIRST_YEAR ? `${FIRST_YEAR}–${THIS_YEAR}` : `${FIRST_YEAR}`;

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko" className={notoSansKr.variable}>

      {/* 모바일 하단 여백 = 고정 탭바 높이 + safe-area — 푸터가 탭바에 안 가리게 */}
      <body className="flex min-h-dvh flex-col bg-bg pb-[calc(60px+env(safe-area-inset-bottom))] font-sans text-ink md:pb-0">
        <LangProvider>
          <a
            href="#main"
            className="sr-only z-50 rounded-md bg-panel2 font-sans text-xs text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:px-3 focus:py-2"
          >
            <T ko="본문으로 건너뛰기" en="Skip to content" />
          </a>
          <SiteHeader
            counts={{
              projects: getProjectCards().length,
              channels: getChannelList().length,
              lab: getLabList().length,
            }}
          />
          {children}
          {/* 폰에서는 아래 탭바가 바로 밑에 붙어서, 푸터에도 위 선을 그으면 선 두 줄이 겹친 띠로 보였다 — 선은 넓은 화면에만 */}
          <footer className="md:border-t md:border-line">
            <div className="mx-auto flex max-w-[430px] justify-between gap-3 px-5 pb-3 pt-2 max-[359px]:px-4 font-mono text-xs text-muted md:max-w-[1120px] md:px-6 md:pb-7 md:pt-5 lg:px-8">
              <a
                href="mailto:jihyun.kang@me.com"
                className="hit text-muted transition-colors duration-150 hover:text-ink"
              >
                © {COPYRIGHT_YEARS} Jessi
              </a>
              <span className="flex items-center">
                <ShareLink />
                <InstallAppLink />
              </span>
            </div>
          </footer>
          <JumpRail />
          <InstallToast />
          <ServiceWorker />
        </LangProvider>
        <script
          type="application/ld+json"
          // 검색엔진용 사이트 요약 — 사람 눈에는 안 보인다
          dangerouslySetInnerHTML={{
            __html: ldJson({ "@context": "https://schema.org", "@graph": [WEBSITE, PERSON] }),
          }}
        />
        {/* 방문 통계 (Vercel Web Analytics) — 쿠키를 쓰지 않는다. 글 끝 "이 이야기의
            앞뒤"를 만들기 전에 사람들이 글 끝까지 와서 다른 글로 넘어가는지부터 본다 (10/9) */}
        <SiteAnalytics />
        <Tracker />
        <MediaGuard />
      </body>
    </html>
  );
}
