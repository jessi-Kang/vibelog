"use client";
/**
 * 펼친 작업 기록의 캡처 (12/30, 시안 /channel-log/worklog-shots-mock C안) — 큰 그림 한 장과 그 아래 작은 그림 줄.
 *
 * 캡처를 원래 비율로 늘어놓던 때는 가로 캡처가 폰에서 한 줄에 하나씩 쌓여, 10장인 기록 하나가 1,620px이었다.
 * 큰 그림 칸은 높이가 정해져 있어 장수나 비율이 달라도 기록 길이가 같다. 큰 그림은 옆으로 밀거나 양옆 버튼,
 * 작은 그림을 눌러 바꾸고, 누르면 그 장부터 팝업으로 크게 본다. 한 장뿐이면 빈 띠 없이 원래 비율로 둔다.
 */
import Image from "next/image";
import { useRef, useState } from "react";
import { ChevronRight } from "./ui";

export function CaptureViewer({
  images,
  en,
  onOpen,
}: {
  images: string[];
  en: boolean;
  onOpen: (index: number) => void;
}) {
  const [cur, setCur] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const total = images.length;
  const openLabel = (i: number) =>
    en ? `View capture ${i + 1}` : `캡처 ${i + 1} 크게 보기`;

  if (total === 1) {
    return (
      <button
        type="button"
        onClick={() => onOpen(0)}
        aria-label={openLabel(0)}
        className="block max-w-full cursor-zoom-in self-start overflow-hidden rounded-sm border border-line bg-panel2 p-0 transition-colors duration-150 hover:border-line-strong"
      >
        <Image
          src={images[0]}
          alt=""
          width={0}
          height={0}
          sizes="(min-width: 768px) 640px, 90vw"
          className="block h-auto max-h-60 w-auto max-w-full md:max-h-[340px]"
        />
      </button>
    );
  }

  const show = (i: number) => {
    setCur(i);
    // 작은 그림 줄만 옆으로 옮긴다 — scrollIntoView는 페이지까지 움직인다
    const row = strip.current;
    const thumb = row?.children[i] as HTMLElement | undefined;
    if (row && thumb)
      row.scrollLeft =
        thumb.offsetLeft - (row.clientWidth - thumb.offsetWidth) / 2;
  };

  const go = (i: number, smooth: boolean) => {
    const el = stage.current;
    if (!el) return;
    el.scrollTo({
      left: i * el.clientWidth,
      behavior:
        smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "auto",
    });
  };
  // 끝 장에서는 그쪽 버튼을 감춘다 — 팝업의 화살표와 같다 (components/lightbox.tsx)
  const nav = (d: -1 | 1) =>
    (d < 0 ? cur > 0 : cur < total - 1) && (
      // .hit이 position을 relative로 정해서, 자리는 감싼 칸이 잡는다
      <span
        className={`absolute top-1/2 -translate-y-1/2 ${d < 0 ? "left-2" : "right-2"}`}
      >
        <button
          type="button"
          aria-label={
            d < 0
              ? en
                ? "Previous capture"
                : "이전 캡처"
              : en
                ? "Next capture"
                : "다음 캡처"
          }
          onClick={() => go(cur + d, true)}
          className="hit relative grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-line bg-panel/95 text-ink-soft transition-colors duration-150 hover:bg-panel2 hover:text-ink"
        >
          <ChevronRight size={18} className={d < 0 ? "rotate-180" : ""} />
        </button>
      </span>
    );

  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-sm border border-line bg-panel">
        <div
          ref={stage}
          onScroll={(e) => {
            const el = e.currentTarget;
            const i = Math.round(el.scrollLeft / (el.clientWidth || 1));
            if (i !== cur && i >= 0 && i < total) show(i);
          }}
          className="flex aspect-[16/10] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] md:aspect-auto md:h-[340px] [&::-webkit-scrollbar]:hidden"
        >
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              // 화면 밖 장에는 탭 키로 들어가지 않는다 — 장은 작은 그림으로 고른다
              tabIndex={i === cur ? 0 : -1}
              aria-hidden={i !== cur}
              onClick={() => onOpen(i)}
              aria-label={openLabel(i)}
              className="relative block h-full w-full flex-none cursor-zoom-in snap-center snap-always p-0 focus-visible:outline-offset-[-2px]"
            >
              <Image
                src={src}
                alt=""
                fill
                sizes="(min-width: 768px) 800px, 90vw"
                className="object-contain"
              />
            </button>
          ))}
        </div>
        {nav(-1)}
        {nav(1)}
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-2 right-2 rounded-sm bg-bg-deep/85 px-2 py-0.5 font-mono text-xs tabular-nums text-ink"
        >
          {cur + 1} / {total}
        </span>
        <span className="sr-only" aria-live="polite">
          {en
            ? `Capture ${cur + 1} of ${total}`
            : `캡처 ${total}장 중 ${cur + 1}번째`}
        </span>
      </div>
      {/* 줄을 펼친 줄의 끝까지 밀어, 남은 그림이 오른쪽 끝에 걸쳐 보이게 한다 */}
      <div
        ref={strip}
        className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:-mx-5 md:px-5 [&::-webkit-scrollbar]:hidden"
      >
        {images.map((src, i) => (
          <button
            key={src}
            type="button"
            aria-pressed={i === cur}
            aria-label={en ? `Show capture ${i + 1}` : `캡처 ${i + 1} 보기`}
            onClick={() => {
              show(i);
              go(i, false);
            }}
            className={`relative block h-12 w-16 flex-none cursor-pointer overflow-hidden rounded-sm border-2 bg-panel p-0 transition-opacity duration-150 focus-visible:outline-offset-[-2px] md:w-[72px] ${
              i === cur
                ? "border-accent"
                : "border-transparent opacity-60 hover:opacity-100"
            }`}
          >
            <Image
              src={src}
              alt=""
              fill
              sizes="96px"
              className="object-cover"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
