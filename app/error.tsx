"use client";

import { PageContainer } from "@/components/page-container";
import { EmptyState } from "@/components/ui";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <PageContainer reading>
      <EmptyState
        title="화면을 그리다 문제가 생겼습니다"
        body="잠깐 난 오류일 수 있습니다. 다시 시도해 주세요."
        action={
          <button
            type="button"
            onClick={() => reset()}
            className="h-8 cursor-pointer rounded-sm border border-line bg-panel2 px-3 ink-center text-sm font-bold text-ink transition-opacity duration-150 hover:opacity-85 active:scale-[.98]"
          >
            다시 시도
          </button>
        }
      />
    </PageContainer>
  );
}
