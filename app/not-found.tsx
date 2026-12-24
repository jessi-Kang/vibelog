import Link from "@/components/intent-link";
import { PageContainer } from "@/components/page-container";
import { Arrow, EmptyState } from "@/components/ui";
import { T } from "@/components/lang";
import { ev } from "@/lib/track";

const BTN =
  "hit flex h-8 items-center rounded-sm border border-line bg-panel2 px-3 ink-center text-sm font-bold text-ink transition-opacity duration-150 hover:opacity-85 active:scale-[.98]";

/**
 * 잘못된 주소도 이 사이트의 세계관(다크·존댓말·EmptyState 문법) 안에서 받는다.
 * 영어로 보던 사람도 같은 언어로 받는다 — 한국어로만 적혀 있었다 (12/15).
 * 글이 아니라 프로젝트·채널 주소가 틀린 경우도 있어 "글"이라고 단정하지 않는다
 */
export default function NotFound() {
  return (
    <PageContainer reading>
      <EmptyState
        titleAs="h1"
        title={<T ko="이 주소에는 페이지가 없습니다" en="Nothing lives at this address" />}
        body={<T ko="주소가 바뀌었을 수 있습니다. 전체 로그에서 찾아보세요." en="The address may have changed. Try the full log." />}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/log" {...ev("not-found", "/log", false)} className={BTN}>
              <T ko="전체 로그" en="Full log" />
              <Arrow />
            </Link>
            <Link href="/" {...ev("not-found", "/", false)} className={BTN}>
              <T ko="홈" en="Home" />
            </Link>
          </div>
        }
      />
    </PageContainer>
  );
}
