"use client";

// 사이트의 모든 내부 링크. next/link는 화면에 보이는 링크의 다음 페이지를 전부 미리 받아서,
// 홈 한 번 열 때 누르지 않을 페이지 10개 남짓(약 450KB)을 받았다 (12/15).
// 손을 올리거나 닿거나 키보드 초점이 왔을 때만 그 한 페이지를 미리 받는다.
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { forwardRef, useRef, type ComponentProps } from "react";

type Props = ComponentProps<typeof NextLink>;

const IntentLink = forwardRef<HTMLAnchorElement, Props>(function IntentLink(
  { prefetch, onMouseEnter, onTouchStart, onFocus, href, ...rest },
  ref,
) {
  const router = useRouter();
  const done = useRef(false);
  // prefetch를 직접 넘긴 자리는 그 값을 따른다
  const own = prefetch !== undefined && prefetch !== null;
  const warm = () => {
    if (own || done.current) return;
    const url = typeof href === "string" ? href : href.pathname ? `${href.pathname}${href.search ?? ""}` : null;
    if (!url || !url.startsWith("/")) return;
    done.current = true;
    router.prefetch(url);
  };
  return (
    <NextLink
      ref={ref}
      href={href}
      prefetch={own ? prefetch : false}
      onMouseEnter={(e) => {
        warm();
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      {...rest}
    />
  );
});

export default IntentLink;
