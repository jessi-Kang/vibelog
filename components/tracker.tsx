"use client";
/**
 * 방문 행동 기록 (12/19) — 페이지 열기·떠나기·읽은 깊이·카드 노출과 클릭·바깥 링크를 적는다.
 * 보내기와 규칙은 lib/track.ts. 화면 코드는 카드에 `data-ev`·`data-ev-id`만 달면 된다.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { firstInSession, flush, track } from "@/lib/track";

const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const DEPTHS = [25, 50, 75, 100];

function device(w: number): string {
  return w < 768 ? "phone" : w < 1024 ? "tablet" : "desktop";
}

function refHost(): string {
  try {
    if (!document.referrer) return "";
    const u = new URL(document.referrer);
    return u.origin === location.origin ? "" : u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// LangProvider가 언어를 정하는 효과보다 먼저 돌 수 있어 같은 순서(주소의 ?lang=, 저장값)로 직접 읽는다
function currentLang(params: URLSearchParams): string {
  const q = params.get("lang");
  if (q === "en" || q === "ko") return q;
  try {
    return localStorage.getItem("vibelog-lang") === "en" ? "en" : "ko";
  } catch {
    return "ko";
  }
}

function scrollPct(): number {
  const el = document.documentElement;
  const max = el.scrollHeight - window.innerHeight;
  if (max <= 8) return 100;
  return Math.min(100, Math.round((window.scrollY / max) * 100));
}

function evTarget(el: Element | null): { at: string; id: string; imp: boolean } | null {
  const box = el?.closest<HTMLElement>("[data-ev]");
  if (!box) return null;
  return { at: box.dataset.ev ?? "", id: box.dataset.evId ?? "", imp: box.dataset.evImp !== "0" };
}

export function Tracker() {
  const path = usePathname() ?? "";
  const prev = useRef<string>("");

  // 페이지 하나 = 열기 + 깊이 + 노출 + 떠나기
  useEffect(() => {
    if (!path || path.startsWith("/private")) return;
    const params = new URLSearchParams(location.search);
    if (firstInSession()) {
      const w = window.innerWidth;
      const props: Record<string, string | number> = {
        ref: refHost(),
        land: path,
        lang: currentLang(params),
        device: device(w),
        w,
      };
      for (const k of UTM) {
        const v = params.get(k);
        if (v) props[k] = v;
      }
      track("session", props);
    }
    const view: Record<string, string> = {};
    if (prev.current && prev.current !== path) view.from = prev.current;
    const open = params.get("open");
    if (open) view.open = open;
    const utm = params.get("utm_source");
    if (utm) view.utm_source = utm;
    track("view", view);
    prev.current = path;

    // 화면을 보고 있던 시간만 센다 — 다른 탭에 가 있던 시간은 빼고
    let visibleSince = document.visibilityState === "visible" ? Date.now() : 0;
    let activeMs = 0;
    let deepest = 0;
    const passed = new Set<number>();
    const onScroll = () => {
      const pct = scrollPct();
      if (pct > deepest) deepest = pct;
      for (const d of DEPTHS) {
        if (pct >= d && !passed.has(d)) {
          passed.add(d);
          track("depth", { pct: d }, path);
        }
      }
    };
    // 짧은 페이지는 열자마자 끝까지 보인다 — 그림이 다 실리고 한 번 잰다
    const firstMeasure = setTimeout(onScroll, 1500);
    window.addEventListener("scroll", onScroll, { passive: true });

    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      if (visibleSince) activeMs += Date.now() - visibleSince;
      track("leave", { sec: Math.round(activeMs / 1000), depth: deepest }, path);
      flush();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        if (visibleSince) activeMs += Date.now() - visibleSince;
        visibleSince = 0;
        flush();
      } else visibleSince = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", leave);

    // 노출: 절반 넘게 1초 보인 카드를 페이지마다 한 번씩
    const seen = new Set<string>();
    const pending = new Map<Element, ReturnType<typeof setTimeout>>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          const t = evTarget(en.target);
          if (!t) continue;
          const key = `${t.at}|${t.id}`;
          if (en.isIntersecting && !seen.has(key) && !pending.has(en.target)) {
            pending.set(
              en.target,
              setTimeout(() => {
                pending.delete(en.target);
                if (seen.has(key)) return;
                seen.add(key);
                track("imp", { at: t.at, id: t.id });
              }, 1000),
            );
          } else if (!en.isIntersecting && pending.has(en.target)) {
            clearTimeout(pending.get(en.target));
            pending.delete(en.target);
          }
        }
      },
      { threshold: 0.5 },
    );
    const watched = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll<HTMLElement>("[data-ev]").forEach((el) => {
        if (el.dataset.evImp === "0" || watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    scan();
    // 목록은 더 보기·탭 바꾸기·브라우저에서 받은 게시물로 늘어난다
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    const mo = new MutationObserver(() => {
      scanTimer ??= setTimeout(() => {
        scanTimer = null;
        scan();
      }, 300);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      leave();
      clearTimeout(firstMeasure);
      if (scanTimer) clearTimeout(scanTimer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
      io.disconnect();
      mo.disconnect();
      pending.forEach((t) => clearTimeout(t));
    };
  }, [path]);

  // 클릭: 자리가 달린 카드, 다른 사이트로 나가는 링크
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      const hit = el?.closest("a,button,[role=button]");
      if (!hit) return;
      const t = evTarget(hit);
      const a = hit.closest("a");
      let to = "";
      let outHost = "";
      if (a?.href) {
        try {
          const u = new URL(a.href);
          if (u.origin === location.origin) to = u.pathname;
          else if (u.protocol.startsWith("http")) outHost = u.hostname.replace(/^www\./, "");
        } catch {}
      }
      if (t) track("click", { at: t.at, id: t.id, ...(to ? { to } : {}) });
      if (outHost) track("out", { host: outHost, ...(t ? { at: t.at } : {}) });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
