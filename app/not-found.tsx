import Link from "next/link";
import { PageContainer } from "@/components/page-container";
import { Arrow, EmptyState } from "@/components/ui";

/** 잘못된 주소도 이 사이트의 세계관(다크·존댓말·EmptyState 문법) 안에서 받는다 */
export default function NotFound() {
  return (
    <PageContainer reading>
      <EmptyState
        titleAs="h1"
        title="이 주소에는 글이 없습니다"
        body="주소가 바뀌었을 수 있습니다. 전체 로그에서 찾아보세요."
        action={
          <Link
            href="/log"
            className="hit flex h-8 items-center rounded-sm border border-line bg-panel2 px-3 text-sm font-bold text-ink transition-opacity duration-150 hover:opacity-85 active:scale-[.98]"
          >
            전체 로그<Arrow />
          </Link>
        }
      />
    </PageContainer>
  );
}
