import { PageContainer } from "@/components/page-container";

/** 공개 전 리서치는 볼 때마다 로그인을 확인하고 Blob에서 읽는다 — 누른 즉시 자리를 띄워 멈춘 것처럼 보이지 않게 한다 (12/15) */
export default function Loading() {
  return (
    <PageContainer reading>
      <div className="flex flex-col gap-4 py-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">불러오는 중</span>
        <span className="h-4 w-40 rounded-sm bg-panel2 motion-safe:animate-pulse" />
        <span className="h-8 w-full rounded-sm bg-panel2 motion-safe:animate-pulse" />
        <span className="h-8 w-3/4 rounded-sm bg-panel2 motion-safe:animate-pulse" />
        <span className="mt-4 h-24 w-full rounded-sm bg-panel motion-safe:animate-pulse" />
      </div>
    </PageContainer>
  );
}
