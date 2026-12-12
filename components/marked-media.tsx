"use client";
/**
 * 글에 끼운 사진·영상 위에 글이 가리키는 자리를 테두리로 표시한다 (랩로그, 12/12).
 * 자리는 메모를 받을 때 사람이 보는 캡처에서 정한 것만 쓴다(lib/post-video.ts `marks`) — 밤 실행의
 * 모델이 짐작해 얹지 않는다. 엉뚱한 곳을 가리키면 그 잘못이 그림 한가운데에 강조되어 나가기 때문이다
 * (쇼츠 녹화에 표시를 얹지 않기로 한 것과 같은 이유). 영상은 from–to초 사이에만 보인다.
 */
import { useState } from "react";
import type { PostVideo } from "@/lib/post-video";

export function MarkedMedia({ video, label }: { video: PostVideo; label: string }) {
  const [t, setT] = useState(0);
  const marks = video.marks ?? [];
  const shown = marks.filter((m) => video.kind === "image" || ((m.from ?? 0) <= t && t <= (m.to ?? Infinity)));
  const cls = "block h-auto max-h-[70vh] w-auto max-w-full rounded-md bg-bg";
  const style = { aspectRatio: `${video.width} / ${video.height}` };
  return (
    <div className="relative max-w-full">
      {video.kind === "image" ? (
        // 이 사이트 안 파일만 (lib/post-video.ts) — 크기를 알고 있어 자리가 먼저 잡힌다
        // eslint-disable-next-line @next/next/no-img-element
        <img src={video.src} width={video.width} height={video.height} alt={label} loading="lazy" className={cls} style={style} />
      ) : (
        <video
          src={video.src}
          poster={video.poster}
          width={video.width}
          height={video.height}
          controls
          playsInline
          preload="none"
          aria-label={label}
          onTimeUpdate={marks.length ? (e) => setT(e.currentTarget.currentTime) : undefined}
          className={cls}
          style={style}
        />
      )}
      {shown.map((m, i) => (
        <span
          key={i}
          aria-hidden
          className="pointer-events-none absolute rounded-md border-[3px] border-accent shadow-[0_0_0_3px_rgba(0,0,0,0.45)]"
          style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}
        />
      ))}
    </div>
  );
}
