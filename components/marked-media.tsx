"use client";
/**
 * 글에 끼운 사진·영상 위에 글이 가리키는 자리를 테두리로 표시한다 (랩로그, 12/12).
 * 자리는 메모를 받을 때 사람이 보는 캡처에서 정한 것만 쓴다(lib/post-video.ts `marks`) — 밤 실행의
 * 모델이 짐작해 얹지 않는다. 엉뚱한 곳을 가리키면 그 잘못이 그림 한가운데에 강조되어 나가기 때문이다
 * (쇼츠 녹화에 표시를 얹지 않기로 한 것과 같은 이유). 영상은 from–to초 사이에만 보인다.
 */
import Image from "next/image";
import { useState } from "react";
import type { PostVideo } from "@/lib/post-video";
import { MediaLightbox } from "./lightbox";
import { MarkBoxes } from "./mark-boxes";
import { NO_DOWNLOAD } from "./media-guard";
import { useLang } from "./lang";

export function MarkedMedia({ video, label }: { video: PostVideo; label: string }) {
  const [t, setT] = useState(0);
  const [open, setOpen] = useState(false);
  const { lang } = useLang();
  const marks = video.marks ?? [];
  const shown = marks.filter((m) => video.kind === "image" || ((m.from ?? 0) <= t && t <= (m.to ?? Infinity)));
  // 가는 선은 캡처의 끝을 알린다 — 사이트 화면을 찍은 캡처는 바탕이 회색 판과 거의 같아 어디까지가 그림인지 보이지 않았다 (12/31)
  const cls = "block h-auto max-h-[70vh] w-auto max-w-full rounded-md bg-bg ring-1 ring-line-strong";
  // 사진 칸의 폭 — 칸을 다 채우되 원본보다 키우지 않고, 세로로 긴 사진은 화면 높이의 70%까지만. 그림에 w-auto를 주면
  // 브라우저가 받은 사본의 배율로 폭을 정해 1280에서 634px 칸에 567px로 작게 그려졌다 (12/22)
  const fit = { width: `min(100%, ${video.width}px, calc(70vh * ${(video.width / video.height).toFixed(4)}))` };
  const style = { aspectRatio: `${video.width} / ${video.height}` };
  return (
    <div className="relative max-w-full" style={video.kind === "image" ? fit : undefined}>
      {video.kind === "image" ? (
        // 이 사이트 안 파일만 (lib/post-video.ts) — 크기를 알고 있어 자리가 먼저 잡힌다.
        // 누르면 크게 본다 — 캡처는 글 칸 폭으로 줄어 작은 글자를 읽기 어려웠다 (12/12)
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={lang === "en" ? `View larger: ${label}` : `크게 보기: ${label}`}
          className="block w-full cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {/* 캡처 원본(가로 2천 px 안팎)을 폰에도 그대로 보내던 것을 칸 폭에 맞춰 줄여 받는다 (12/15). 크게 보기는 원본 */}
          <Image src={video.src} width={video.width} height={video.height} alt="" sizes="(min-width: 768px) 680px, 100vw" className="block h-auto w-full rounded-md bg-bg ring-1 ring-line-strong" style={style} />
        </button>
      ) : (
        <video
          src={video.src}
          poster={video.poster}
          width={video.width}
          height={video.height}
          controls
          {...NO_DOWNLOAD}
          playsInline
          preload="none"
          aria-label={label}
          onTimeUpdate={marks.length ? (e) => setT(e.currentTarget.currentTime) : undefined}
          className={cls}
          style={style}
        />
      )}
      <MarkBoxes marks={shown} />
      {open && video.kind === "image" && (
        <MediaLightbox
          media={{ kind: "image", src: video.src, label, fit: "screen", marks, width: video.width, height: video.height }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
