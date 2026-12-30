"use client";
/**
 * 아직 채널로그 글에 들어가지 않은 새 게시물 — 채널 페이지가 미리 만들어진 뒤에 받은 것을 브라우저가 받아 온다
 * (app/api/channel-posts/[slug]). 게시물 탭·탭 숫자·소개 카드의 게시물 수와 마지막 게시물 날짜가 같이 쓴다.
 * 한 페이지의 여러 칸이 같은 요청 하나를 나눠 쓴다 (components/private-data.tsx와 같은 방식).
 */
import { useEffect, useState } from "react";
import type { ChannelPostRef } from "@/lib/content";
import { freshAfter } from "@/lib/fresh-fetch";
import { sharedFetch } from "@/lib/shared-fetch";
import { useChannelSnapshot } from "./channel-snapshot";

/** 서버가 CDN에 1분 두므로 그만큼 지나면 페이지를 옮길 때 다시 받는다 */
const share = sharedFetch<LivePosts | null>(60_000);

type LivePosts = { posts: ChannelPostRef[]; stale: boolean };

/** 못 받으면 null — 페이지에 그려 둔 게시물을 지우지 않게 빈 목록과 구분한다 */
function loadLiveChannelPosts(slug: string, fresh: boolean): Promise<LivePosts | null> {
  const path = `${encodeURIComponent(slug)}${fresh ? "?fresh=1" : ""}`;
  return share(path, () =>
    fetch(`/api/channel-posts/${path}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ posts?: ChannelPostRef[]; stale?: boolean }>) : null))
      .then((d) => (Array.isArray(d?.posts) ? { posts: d.posts, stale: Boolean(d.stale) } : null))
      .catch(() => null),
  );
}

/** 같은 게시물인가 — 주소가 있으면 주소로, 없으면 올린 시각으로 (lib/channel-pending.ts postId와 같다) */
export const livePostId = (p: Pick<ChannelPostRef, "permalink" | "postedAt">) => p.permalink ?? p.postedAt;

/** slug 채널의 새 게시물 — 받기 전에는 페이지를 그릴 때 읽어 둔 것(lib/channel-snapshot.ts)을 쓴다. known에 이미 있는 게시물(글에 들어간 것)은 뺀다 */
export function useLiveChannelPosts(slug: string | undefined, known: Pick<ChannelPostRef, "permalink" | "postedAt">[] = []): ChannelPostRef[] {
  const snap = useChannelSnapshot();
  const [live, setLive] = useState<ChannelPostRef[] | null>(null);
  useEffect(() => {
    if (!slug) return;
    let dead = false;
    void freshAfter((fresh) => loadLiveChannelPosts(slug, fresh), (d) => {
      if (!dead) setLive(d.posts);
    });
    return () => {
      dead = true;
    };
  }, [slug]);
  const posts = live ?? (slug ? snap?.posts : undefined) ?? [];
  const seen = new Set(known.map(livePostId));
  return posts.filter((p) => !seen.has(livePostId(p)));
}
