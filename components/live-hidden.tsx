"use client";
/**
 * 바로 반영하는 숨김 목록 — 관리자가 숨긴 쇼츠·채널 게시물·실험실 메모 하나 (app/api/visibility-live, 12/13).
 * 미리 만든 페이지는 배포가 끝나야 바뀌므로, 그 사이에는 브라우저가 이 목록을 받아 그 자리에서 뺀다.
 * 관리자에게는 빼지 않고 "숨긴 쇼츠"·"숨긴 게시물"·"숨긴 메모" 칩을 붙인다.
 *
 * 한 페이지의 여러 칸이 같은 요청 하나를 나눠 쓴다. 이 브라우저에서 방금 누른 것은 CDN을 기다리지 않고
 * 바로 목록에 더한다 (setLiveHidden).
 */
import { useEffect, useState } from "react";
import type { ItemKind } from "@/lib/item-id";
import { sharedFetch } from "@/lib/shared-fetch";

type Sets = Record<ItemKind, Set<string>>;

const empty = (): Sets => ({ short: new Set(), cpost: new Set(), lnote: new Set(), wlog: new Set() });
let loaded: Sets | null = null;
/** 서버 목록이 CDN에 10초 머무니, 그보다 조금 길게 두고 페이지를 옮길 때 다시 받는다 */
const share = sharedFetch<Sets>(20_000);
/** 이 브라우저에서 누른 것 — 받아 온 목록보다 앞선다 */
const local = new Map<string, boolean>();
const listeners = new Set<() => void>();

function load(): Promise<Sets> {
  return share("live", () => fetch("/api/visibility-live")
    .then((r): Promise<Partial<Record<ItemKind, unknown>>> | Partial<Record<ItemKind, unknown>> => (r.ok ? r.json() : {}))
    .then((d) => {
      const s = empty();
      for (const k of ["short", "cpost", "lnote", "wlog"] as const) {
        const ids = d[k];
        if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") s[k].add(id);
      }
      return s;
    })
    .catch(() => empty())
    .then((s) => (loaded = s)));
}

function current(): Sets {
  const s = empty();
  for (const k of ["short", "cpost", "lnote", "wlog"] as const) for (const id of loaded?.[k] ?? []) s[k].add(id);
  for (const [key, hidden] of local) {
    const [k, ...rest] = key.split(":");
    const id = rest.join(":");
    const set = s[k as ItemKind];
    if (!set) continue;
    if (hidden) set.add(id);
    else set.delete(id);
  }
  return s;
}

export function setLiveHidden(kind: ItemKind, id: string, hidden: boolean): void {
  local.set(`${kind}:${id}`, hidden);
  for (const l of listeners) l();
}

/** 지금 숨긴 것 — 받기 전에는 빈 목록 */
export function useLiveHidden(): Sets {
  const [sets, setSets] = useState<Sets>(() => (loaded ? current() : empty()));
  useEffect(() => {
    let dead = false;
    const update = () => {
      if (!dead) setSets(current());
    };
    listeners.add(update);
    void load().then(update);
    return () => {
      dead = true;
      listeners.delete(update);
    };
  }, []);
  return sets;
}
