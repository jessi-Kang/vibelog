"use client";
/** 채널 페이지를 그릴 때 읽어 둔 새 게시물과 작업 기록 수를 탭, 소개 카드, 게시물 칸에 나눠 준다 (lib/channel-snapshot.ts) */
import { createContext, useContext, type ReactNode } from "react";
import type { ChannelSnapshot } from "@/lib/channel-snapshot";

const Ctx = createContext<ChannelSnapshot | undefined>(undefined);

export function ChannelSnapshotProvider({ value, children }: { value?: ChannelSnapshot; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useChannelSnapshot = () => useContext(Ctx);
