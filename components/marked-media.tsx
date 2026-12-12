"use client";
/**
 * 글에 끼운 사진·영상 위에 글이 가리키는 자리를 테두리로 표시한다 (랩로그, 12/12).
 * 자리는 메모를 받을 때 사람이 보는 캡처에서 정한 것만 쓴다(lib/post-video.ts `marks`) — 밤 실행의
 * 모델이 짐작해 얹지 않는다. 엉뚱한 곳을 가리키면 그 잘못이 그림 한가운데에 강조되어 나가기 때문이다
 * (쇼츠 녹화에 표시를 얹지 않기로 한 것과 같은 이유). 영상은 from–to초 사이에만 보인다.
 */
import { useState } from "react";
import type { PostVideo } from "@/lib/post-video";

/**
 * 자리는 가리킬 것의 실제 테두리로 적고, 그리는 테두리는 그보다 바깥에 둔다 — 자리에 딱 맞춰 그리면
 * 선이 가리킬 것의 가장자리와 바로 위 글자를 덮었다 (12/12). 바깥 여백을 그림 크기에 대한 비율로
 * 두어 폰에서 그림이 작아져도 선과 내용 사이가 같은 비율로 남는다. 위아래·양옆 여백은 눈으로 같게
 * 보이도록 그림 비율(대개 가로가 긴 캡처)에 맞춰 세로를 조금 더 준다.
 */
const PAD_X = 0.008;
const PAD_Y = 0.013;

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
          className="pointer-events-none absolute rounded-md border-2 border-accent md:border-[3px]"
          style={{
            left: `${(m.x - PAD_X) * 100}%`,
            top: `${(m.y - PAD_Y) * 100}%`,
            width: `${(m.w + 2 * PAD_X) * 100}%`,
            height: `${(m.h + 2 * PAD_Y) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
