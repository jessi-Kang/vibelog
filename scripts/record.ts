/**
 * record.ts — 배포 사이트를 폰 뷰포트로 열어 데모 영상(webm)과 스크린샷을 찍는다.
 *
 * 여기서 찍는 webm은 "소재"다. 최종 영상은 Remotion이 프레임 단위로
 * 결정론적으로 합성한다 (docs/03-shorts-spec.md "렌더 방식") — 이 녹화 자체가
 * 최종 영상이 되는 일은 없으므로 실시간 녹화의 싱크 문제가 결과물에 전염되지 않는다.
 *
 * demo.steps 미니 DSL: "goto <path>" | "scroll <px>" | "click <selector>" | "wait <ms>"
 * steps가 비어 있으면 기본 투어: 홈 → 천천히 스크롤 → 상위 내부 링크 1~2개 클릭.
 *
 * 사용: npx tsx scripts/record.ts <repo> <date> [durationSec]
 */
import { hideHosts, resolveHomepage } from "./homepage";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";
import {
  segmentsJsonPath,
  stopKey,
  shortsDir,
  shortsJsonPath,
  type DemoSegment,
  type ShortsScript,
} from "./shorts-types";

const VIEWPORT = { width: 390, height: 844 };
const SCALE = 3;

/**
 * 녹화 프레임 크기 (12/11). recordVideo로 찍던 때는 화면 배율 3과 상관없이 390×844, 낮은 화질(VP8)로만
 * 남아서, 1080×1920 영상의 폰 화면에 키워 넣고 focus 샷에서 한 번 더 키우면 글자가 흐려졌다.
 * Playwright Screencast(1.59부터)는 화질과 크기를 정해 프레임을 받는다(화면 배율은 launch의 --force-device-scale-factor가 있어야
 * 프레임에 반영된다). 가로 1080으로 받아
 * 프레임마다 JPEG로 적어 두고, 끝나면 ffmpeg로 같은 시각표대로 묶는다.
 */
const CAST_SIZE = { width: 1080, height: Math.round((1080 * VIEWPORT.height) / VIEWPORT.width) };
const CAST_QUALITY = 92;
const CAST_FPS = 30;

/**
 * 화면 녹화 — 프레임이 도착한 시각(브라우저가 화면에 낸 시각)을 지키며 30fps 영상으로 묶는다.
 * 화면이 바뀔 때만 프레임이 오므로, 한 프레임은 다음 프레임이 올 때까지 화면에 머문다.
 * 영상의 0초는 start를 부른 시각이다 — recordVideo가 페이지를 만들 때부터 찍던 것과 같다.
 */
export async function startCast(page: Page, dir: string): Promise<{ stop: (out: string) => Promise<void> }> {
  const framesDir = fs.mkdtempSync(path.join(dir, ".frames-"));
  const frames: { file: string; ts: number }[] = [];
  const t0 = Date.now();
  await page.screencast.start({
    size: CAST_SIZE,
    quality: CAST_QUALITY,
    onFrame: ({ data, timestamp }) => {
      const file = path.join(framesDir, `${String(frames.length).padStart(6, "0")}.jpg`);
      fs.writeFileSync(file, data);
      frames.push({ file, ts: timestamp });
    },
  });
  return {
    async stop(out: string) {
      await page.screencast.stop();
      const tEnd = Date.now();
      try {
        if (frames.length === 0) throw new Error("녹화 프레임이 하나도 오지 않았습니다");
        // 프레임 i는 자기 시각부터 다음 프레임 시각까지 보인다. 첫 프레임은 0초부터
        const list: string[] = [];
        frames.forEach((f, i) => {
          const from = i === 0 ? t0 : Math.max(t0, f.ts);
          const to = Math.max(from, frames[i + 1] ? frames[i + 1].ts : tEnd);
          list.push(`file '${f.file}'`, `duration ${((to - from) / 1000).toFixed(4)}`);
        });
        // concat은 마지막 줄의 duration을 버리므로 마지막 프레임을 한 번 더 적는다
        list.push(`file '${frames[frames.length - 1].file}'`);
        const listFile = path.join(framesDir, "list.txt");
        fs.writeFileSync(listFile, list.join("\n") + "\n");
        execFileSync("ffmpeg", [
          "-y", "-loglevel", "error",
          "-f", "concat", "-safe", "0", "-i", listFile,
          // 크기가 홀수로 오는 프레임이 있어도 인코더가 받게 짝수로 맞춘다
          "-vf", `fps=${CAST_FPS},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`,
          "-c:v", "libvpx-vp9", "-crf", "20", "-b:v", "0",
          "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1",
          "-an", out,
        ]);
      } finally {
        fs.rmSync(framesDir, { recursive: true, force: true });
      }
    },
  };
}

async function shot(page: Page, dir: string, n: number): Promise<number> {
  await page.screenshot({
    path: path.join(dir, `${String(n).padStart(2, "0")}.png`),
  });
  return n + 1;
}

/**
 * 언어 전환 완료 대기 — SSR은 항상 ko로 그려지고 마운트 후 저장값으로
 * 전환된다(components/lang.tsx). en 녹화에서 이 전환을 기다리지 않으면
 * 한국어 화면이 소재에 섞인다. lang.tsx가 <html lang>을
 * 갱신하므로 그걸 신호로 쓴다.
 *
 * 신호는 vibelog 사이트 것이다 — 다른 프로젝트 사이트(apart 등)는 이 신호가
 * 없으므로, 첫 타임아웃 후에는 그 사이트가 신호를 안 낸다고 보고 이후
 * 대기를 건너뛴다. 안 그러면 페이지 이동마다 8초씩 헛기다린다.
 */
let langSignalAbsent = false;
async function waitForLang(page: Page, lang: "ko" | "en"): Promise<void> {
  if (langSignalAbsent) return;
  await page
    .waitForFunction((l) => document.documentElement.lang === l, lang, {
      timeout: 8000,
    })
    .catch(() => {
      langSignalAbsent = true;
      console.warn(
        `<html lang="${lang}"> 신호 없음 — 이 사이트엔 언어 신호가 없다고 보고 이후 대기 생략`,
      );
    });
}

async function slowScroll(page: Page, px: number): Promise<void> {
  const step = 8;
  for (let y = 0; y < px; y += step) {
    await page.mouse.wheel(0, step);
    await page.waitForTimeout(16);
  }
}

/**
 * 대본이 말한 것을 **사이트에서 찾는다.**
 *
 * 전에는 대본이 경로(screen)를 맞히고 녹화기는 거기로만 갔다. 대본은 사이트를
 * 본 적이 없으니 엉뚱한 화면을 고르거나(공유 글 이야기에 게임 모드 화면),
 * 글자 없는 그림은 아예 가리킬 수 없었다 (apart의 도장은 홈 배경의 SVG다).
 * 그래서 뒤집는다 — 대본은 문장이 말하는 것을 적고, **찾는 일은 녹화기가**
 * 한다.
 *
 * 찾는 순서는 웹 표준과 크기뿐이다 — 사이트별 사전을 만들지 않는다.
 *   1) 눈에 보이는 **글자**가 그 말을 담고 있는 요소
 *   2) **접근 이름**(aria-label·alt·title)이 그 말을 담고 있는 요소 —
 *      그림에 이름을 붙이는 웹의 표준 방식이다
 *   3) 그래도 없으면 그 화면에서 **가장 큰 그림**(svg·img·canvas) —
 *      글자로 설명되지 않는 것을 말하는 문장은 대개 그림을 말한다
 */
export async function locateOnPage(
  page: Page,
  find: string,
  /**
   * 글자로도 이름으로도 못 찾았을 때 "가장 큰 그림"으로 떨어질지.
   *
   * **화면들을 훑는 동안은 반드시 false다.** 켜 두면 글자를 못 찾아도 큰 그림이
   * 있는 첫 화면에서 "찾았다"가 되어 탐색이 거기서 멈춘다 — 실제로 그 때문에
   * `/o`의 제목("이름만 보고")을 찾으러 갔는데 홈의 엉뚱한 요소에 테두리가
   * 그려졌다. 그림 폴백은 모든 화면에서
   * 글자·이름을 찾는 데 실패한 **뒤에만** 쓴다.
   */
  allowGraphic = false,
): Promise<{
  kind: "text" | "name" | "graphic";
  /** 같은 말이 화면에 여러 곳 있다 — 화면은 맞지만 **가리킬 수는 없다** */
  ambiguous?: boolean;
} | null> {
  const all = page.getByText(find, { exact: false }).filter({ visible: true });
  const text = all.first();
  const n = await all
    .count()
    .then((c) => c)
    .catch(() => 0);
  if (n > 0) {
    if (await text.isVisible().catch(() => false))
      // 여러 곳에 있으면 아무 하나(첫 번째)에 테두리를 얹게 되고, 그건 문장이
      // 말한 그것일 이유가 없다. 대본 후보 목록에서 걸러 두지만(script.ts의
      // seesOf) 대본이 목록 밖의 말을 적을 수도 있어 여기서도 막는다.
      return n > 1 ? { kind: "text", ambiguous: true } : { kind: "text" };
  }
  const esc = find.replace(/"/g, '\\"');
  const named = page
    .locator(`[aria-label*="${esc}"], [alt*="${esc}"], [title*="${esc}"]`)
    .filter({ visible: true })
    .first();
  if (
    await named
      .count()
      .then((n) => n > 0)
      .catch(() => false)
  ) {
    if (await named.isVisible().catch(() => false)) return { kind: "name" };
  }
  if (!allowGraphic) return null;
  const big = await page
    .evaluate(() => {
      let best: { area: number } | null = null;
      for (const el of document.querySelectorAll("svg, img, canvas, picture")) {
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        if (r.width < 120 || r.height < 120) continue;
        if (!best || area > best.area) best = { area };
      }
      return best !== null;
    })
    .catch(() => false);
  return big ? { kind: "graphic" } : null;
}

/**
 * 그 화면에서 대본이 말한 것을 **화면 가운데로 올린다.** 돌려주는 값은 그
 * 요소의 세로 위치(0~1)이고, 렌더가 그걸 크롭 기준으로 쓴다(focusY).
 *
 * **표시(민트 테두리)는 얹지 않는다.** 전에는 찾은 요소에 테두리와 어두운
 * 막을 그려 넣었다 — 제대로 찾았을 때는 좋지만, 엉뚱한 것을 가리키면 그
 * 잘못이 화면 한가운데에 강조되어 나간다. 이 사이트는 사람이 보기 전에
 * 발행되므로 그걸 잡을 사람이 없다. 틀렸을 때 조용한 쪽이 낫다 — 화면은 여전히 그 자리를 보여 주고,
 * 다만 틀린 곳에 동그라미를 치지 않는다.
 */
export async function focusOn(
  page: Page,
  find: string,
  kind: string,
): Promise<{ y: number; link?: boolean } | undefined> {
  const esc = find.replace(/"/g, '\\"');
  const target =
    kind === "text"
      ? page.getByText(find, { exact: false }).filter({ visible: true }).first()
      : kind === "name"
        ? page
            .locator(
              `[aria-label*="${esc}"], [alt*="${esc}"], [title*="${esc}"]`,
            )
            .filter({ visible: true })
            .first()
        : page.locator("svg, img, canvas, picture").first();
  if (kind === "graphic") {
    // 가장 큰 그림을 브라우저 쪽에서 직접 고른다 (locator로는 크기를 못 고른다)
    const biggest = await page.evaluate(() => {
      let best: Element | null = null;
      let area = 0;
      for (const el of document.querySelectorAll("svg, img, canvas, picture")) {
        const r = el.getBoundingClientRect();
        if (r.width < 120 || r.height < 120) continue;
        if (r.width * r.height > area) {
          area = r.width * r.height;
          best = el;
        }
      }
      if (!best) return undefined;
      best.scrollIntoView({ block: "center", behavior: "instant" });
      // 넘친 부분을 숨긴 상자(손으로는 못 미는 상자)가 옆으로 밀렸으면 되돌린다 — 화면 밖으로
      // 삐져나온 도장 그림을 가운데로 끌어오느라 글이 왼쪽으로 잘렸다 (apart 10/11)
      for (let a = best.parentElement; a; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if ((ox === "hidden" || ox === "clip") && a.scrollLeft) a.scrollLeft = 0;
      }
      const box = best.getBoundingClientRect();
      return (box.top + box.bottom) / 2 / window.innerHeight;
    });
    return biggest == null ? undefined : { y: biggest };
  }
  await target.scrollIntoViewIfNeeded({ timeout: 4000 });
  return target
    .evaluate((el) => {
      // 화면 가운데에 둔다. 렌더가 이 지점을 크롭의 가운데로 잡으므로(focusY),
      // 여기서 위아래로 밀 필요가 없다 — 밀면 크롭 경계에 걸려 잘린다
      el.scrollIntoView({ block: "center", behavior: "instant" });
      // 넘친 부분을 숨긴 상자가 옆으로 밀렸으면 되돌린다 (위 그림 분기와 같은 이유)
      for (let a = el.parentElement; a; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if ((ox === "hidden" || ox === "clip") && a.scrollLeft) a.scrollLeft = 0;
      }
      const box = el.getBoundingClientRect();
      return {
        y: (box.top + box.bottom) / 2 / window.innerHeight,
        link: !!el.closest("a, button, nav, footer, [role=button], [role=link], [role=tab]"),
      };
    })
    .catch(() => undefined);
}

/** 사이트의 화면 후보 — 내부 링크를 훑는다 (대본이 말한 것을 여기서 찾는다) */
/** 녹화가 서버에 무엇을 쓰지 못하게 막는다 — 버튼을 누른 뒤부터 켜진다 (tapLink) */
let blockWrites = false;
let blockedWrites = 0;
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** 버튼을 눌렀는데 그 결과가 서버 쓰기를 거쳐야 했다 — 막았으므로 누른 뒤 화면은 쓸 수 없다 */
class BlockedWriteError extends Error {
  constructor(public at: number) {
    super("누른 뒤 서버 쓰기 요청이 있어 막았습니다");
  }
}

// 이름만 봐도 상태를 바꾸는 버튼 — 쓰기를 막아 두더라도 누르지 않는다
const RISKY_BUTTON =
  /로그인|로그아웃|가입|탈퇴|삭제|지우|보내|전송|제출|결제|구매|신고|log ?in|log ?out|sign ?(in|up|out)|delete|remove|send|submit|pay|buy|report/i;

/**
 * 보이는 글자로 링크나 버튼을 찾아 누른다 (대본 tap, 12/12).
 *
 * **링크는 같은 사이트 안의 `<a href>`만**, 새 창·내려받기 링크는 뺀다. **버튼은 폼 밖의 것만** 누르고
 * 이름이 로그인·삭제·보내기·결제 같은 것은 누르지 않는다. 녹화는 사람이 보기 전에 밤마다 돌므로, 버튼을
 * 누르는 순간부터 그 녹화가 끝날 때까지 GET이 아닌 요청을 모두 막는다 — 게임 고르기 같은 버튼이
 * 서버에 기록을 남기지 못하게. 누른 결과가 그 막힌 요청을 거쳐야 했으면 `BlockedWriteError`를 던져
 * 부른 쪽이 누르기 전까지만 쓰게 한다. 못 찾으면 던지고, 부른 쪽은 그 화면에 머문다.
 *
 * 누르기 전 화면을 1.4초 붙잡는다 — 렌더가 그동안 누를 곳으로 다가가고 손가락을 띄운다.
 */
async function tapLink(
  page: Page,
  texts: (string | undefined)[],
  base: string,
  lang: "ko" | "en",
  since: () => number,
): Promise<NonNullable<DemoSegment["tap"]>> {
  const origin = new URL(base).origin;
  const TARGETS = "a[href], button, [role=button]";
  let link = null;
  let isButton = false;
  for (const text of texts) {
    if (!text) continue;
    // 글자가 든 대상이 여럿이면 글자를 가장 꼭 맞게 감싼 것을 고른다 — 채널 이름을 누르려는데
    // 그 이름이 요약에 든 글 카드가 먼저 걸려 글로 갔다 (12/12 시험 녹화)
    const pick = await page.locator(TARGETS).evaluateAll(
      (els, [want, origin, risky]) => {
        const riskyRe = new RegExp(risky, "i");
        let best = -1;
        let bestScore = Infinity;
        let bestButton = false;
        els.forEach((node, i) => {
          const el = node as HTMLElement;
          // 카드 전체를 덮는 링크는 글자 없이 aria-label만 가진다 (홈 채널 카드) — 접근 이름도 본다
          const text = (el.innerText || "").replace(/\s+/g, " ").trim();
          const label = (el.getAttribute("aria-label") || "").trim();
          const hit = text.includes(want) ? text : label.includes(want) ? label : "";
          if (!hit) return;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          const button = el.tagName !== "A";
          if (button) {
            if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
            if (el.closest("form") || el.closest("a[href]")) return;
            if (riskyRe.test(hit)) return;
          } else {
            const a = el as HTMLAnchorElement;
            if (a.hasAttribute("download")) return;
            if (a.target && a.target !== "_self") return;
            try {
              const u = new URL(a.href);
              if (u.origin !== origin || u.href.split("#")[0] === location.href.split("#")[0]) return;
            } catch {
              return;
            }
          }
          const score = hit === want ? 0 : hit.length;
          if (score < bestScore) {
            bestScore = score;
            best = i;
            bestButton = button;
          }
        });
        return [best, bestButton] as const;
      },
      [text, origin, RISKY_BUTTON.source] as const,
    );
    if (pick[0] >= 0) {
      link = page.locator(TARGETS).nth(pick[0]);
      isButton = pick[1];
      break;
    }
  }
  if (!link) throw new Error("누를 링크나 버튼을 못 찾았습니다");
  // 화면 밖이면 가운데로 — 이미 보이면 화면을 움직이지 않는다 (find로 맞춘 자리를 지킨다)
  await link.evaluate((a) => {
    const r = a.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight - 60) a.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(300);
  // 손가락은 글자 위에 놓는다 — 카드를 덮는 링크면 카드 가운데가 아니라 그 안의 글자 자리
  const want = texts.find(Boolean) ?? "";
  const box = await link.evaluate((a, want) => {
    const r = a.getBoundingClientRect();
    let t = r;
    const scope = a.parentElement ?? a;
    let bestArea = Infinity;
    for (const el of scope.querySelectorAll("*")) {
      if (!(el.textContent || "").includes(want)) continue;
      const b = el.getBoundingClientRect();
      const area = b.width * b.height;
      if (area === 0 || area >= bestArea) continue;
      if (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1) continue;
      bestArea = area;
      t = b;
    }
    return { x: (t.left + t.right) / 2 / window.innerWidth, y: (t.top + t.bottom) / 2 / window.innerHeight };
  }, want);
  await page.waitForTimeout(1400);
  const from = page.url();
  const at = since();
  const blockedBefore = blockedWrites;
  if (isButton) blockWrites = true;
  await link.click();
  if (isButton) {
    // 버튼은 주소가 그대로일 수 있다 — 화면이 0.4초 동안 바뀌지 않을 때를 다 바뀐 것으로 본다 (최대 4초)
    await page
      .evaluate(
        () => {
          // 이름 붙은 함수를 두지 않는다 — tsx가 이름을 달아 주는 도우미(__name)가 브라우저에는 없다
          const st = { t: 0 as unknown as ReturnType<typeof setTimeout>, obs: null as MutationObserver | null };
          return new Promise<void>((done) => {
            st.obs = new MutationObserver(() => {
              clearTimeout(st.t);
              st.t = setTimeout(done, 400);
            });
            st.t = setTimeout(done, 400);
            setTimeout(done, 4000);
            st.obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
          }).then(() => {
            st.obs?.disconnect();
            clearTimeout(st.t);
          });
        },
      )
      .catch(() => {});
    if (page.url() !== from) await page.waitForLoadState("domcontentloaded");
    if (blockedWrites > blockedBefore) throw new BlockedWriteError(at);
  } else {
    await page.waitForURL((u) => u.href !== from, { timeout: 10000 });
    await page.waitForLoadState("domcontentloaded");
  }
  await waitForLang(page, lang);
  // 그림까지 뜬 뒤를 "준비됨"으로 본다 — 썸네일이 늦게 뜨며 번쩍이는 것을 렌더가 건너뛰게
  await page
    .waitForFunction(() => [...document.images].every((i) => i.complete), undefined, { timeout: 4000 })
    .catch(() => {});
  await page.waitForTimeout(500);
  const u = new URL(page.url());
  return {
    x: Number(box.x.toFixed(3)),
    y: Number(box.y.toFixed(3)),
    at: Number(at.toFixed(2)),
    after: Number(since().toFixed(2)),
    to: u.pathname + u.search,
  };
}

async function siteLinks(page: Page): Promise<string[]> {
  return (
    await page
      .locator("a[href^='/']")
      .evaluateAll((as) =>
        [
          ...new Set(
            as
              .map((a) => a.getAttribute("href"))
              .filter((h): h is string => !!h)
              .map((h) => h.replace(/[?#].*$/, "").replace(/\/$/, "") || "/"),
          ),
        ].filter((h) => !h.includes(".")),
      )
      .catch(() => [] as string[])
  ).slice(0, 6);
}

/** 투어가 방문할 내부 링크 (defaultTour와 같은 규칙) */
async function tourLinks(page: Page): Promise<string[]> {
  return (
    await page
      .locator("a[href^='/']")
      .evaluateAll((as) =>
        [...new Set(as.map((a) => a.getAttribute("href")))].filter(
          (h): h is string => !!h && h !== "/",
        ),
      )
  ).slice(0, 2);
}

async function defaultTour(
  page: Page,
  shotsDir: string,
  lang: "ko" | "en",
): Promise<void> {
  let n = 0;
  await page.waitForTimeout(1200);
  n = await shot(page, shotsDir, n);
  await slowScroll(page, 900);
  await page.waitForTimeout(600);
  n = await shot(page, shotsDir, n);

  // 상위 내부 링크 1~2개 방문 — 링크를 "클릭"해서 클라이언트 네비게이션으로
  // 이동한다. page.goto(풀 리로드)는 페이지마다 SSR 한국어가 다시 그려져
  // en 녹화 중간에 한국어가 번쩍인다. 클릭이면 React 상태가
  // 유지되어 언어가 흔들리지 않는다.
  const links = await page
    .locator("a[href^='/']")
    .evaluateAll((as) =>
      [...new Set(as.map((a) => a.getAttribute("href")))].filter(
        (h): h is string => !!h && h !== "/",
      ),
    );
  for (const href of links.slice(0, 2)) {
    try {
      await page.locator(`a[href="${href}"]`).first().click({ timeout: 3000 });
    } catch {
      // 클릭 실패(화면 밖·가림)만 풀 리로드로 폴백 — 이때는 전환을 기다린다
      await page.goto(new URL(href, page.url()).toString(), {
        waitUntil: "domcontentloaded",
      });
      await waitForLang(page, lang);
    }
    await page.waitForTimeout(1000);
    n = await shot(page, shotsDir, n);
    await slowScroll(page, 700);
    await page.waitForTimeout(500);
  }
}

async function runSteps(
  page: Page,
  steps: string[],
  baseUrl: string,
  shotsDir: string,
  lang: "ko" | "en",
): Promise<void> {
  let n = 0;
  for (const step of steps) {
    const [cmd, ...rest] = step.split(" ");
    const arg = rest.join(" ");
    try {
      if (cmd === "goto") {
        await page.goto(new URL(arg, baseUrl).toString(), {
          waitUntil: "domcontentloaded",
        });
        // 풀 리로드는 SSR ko부터 다시 그린다 — 전환이 끝난 뒤 진행
        await waitForLang(page, lang);
        n = await shot(page, shotsDir, n);
      } else if (cmd === "scroll") {
        await slowScroll(page, Number(arg) || 600);
      } else if (cmd === "click") {
        await page.locator(arg).first().click();
        await page.waitForTimeout(1200);
        n = await shot(page, shotsDir, n);
      } else if (cmd === "wait") {
        await page.waitForTimeout(Number(arg) || 500);
      }
    } catch (err) {
      // 한 스텝 실패가 녹화 전체를 죽이지 않게. Playwright 오류에는 열던 주소가 통째로
      // 들어 있다 — live 전 주소가 공개 로그에 남지 않게 호스트를 지운다
      console.warn(
        `스텝 실패("${step}"): ${hideHosts((err as Error)?.message ?? err).slice(0, 300)}`,
      );
    }
  }
}

export async function record(
  repo: string,
  date: string,
  durationSec = 20,
  lang: "ko" | "en" = "ko",
): Promise<string> {
  const script: ShortsScript = JSON.parse(
    fs.readFileSync(
      path.join(process.cwd(), shortsJsonPath(repo, date)),
      "utf8",
    ),
  );
  // live 전 사이트는 대본 JSON에 주소를 남기지 않는다 (scripts/homepage.ts).
  // 녹화하는 동안만 메모리에 채운다 — 파일에는 다시 쓰지 않는다
  if (!script.demo.url) script.demo.url = await resolveHomepage(repo);
  if (!script.demo.url) {
    throw new Error(
      `demo.url이 없습니다 — 레포 homepage를 채워주세요 (${repo})`,
    );
  }
  // 녹화 대상 사이트가 바뀔 수 있다(한 실행이 여러 레포를 돈다) — 판정 리셋
  langSignalAbsent = false;

  const outDir = path.join(process.cwd(), shortsDir(repo));
  const shotsDir = path.join(outDir, `${date}.shots`);
  fs.mkdirSync(shotsDir, { recursive: true });
  // en 데모는 사이트를 영어 모드로 켜고 따로 찍는다 — 영어 영상에 한국어
  // 화면이 나오지 않게. ko는 기존 파일명 유지.
  const webm = path.join(
    outDir,
    lang === "ko" ? `${date}.webm` : `${date}.en.webm`,
  );

  // 설치된 브라우저 빌드가 playwright 기대 버전과 다른 환경(샌드박스 등)용 오버라이드
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    // 이 값이 없으면 headless Chromium은 화면 배율을 3으로 줘도 녹화 프레임을 390×844로만 낸다 (12/11 실측).
    // 배치(CSS 폭 390)는 그대로고 그리는 화소만 3배가 된다
    args: [`--force-device-scale-factor=${SCALE}`],
  });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: process.env.RECORD_IGNORE_HTTPS === "1", // TLS 인터셉트 환경(샌드박스)용
    // 녹화는 recordVideo가 아니라 Screencast로 한다 (startCast — 화면 배율대로 받는다)
  });
  if (process.env.RECORD_IGNORE_HTTPS === "1") {
    // 브라우저의 외부 호스트 접근이 막힌 환경에서는 폰트 CDN 요청이 타임아웃까지
    // 매달려 페이지 로드를 지연시킨다. 소재 녹화에는 폴백 폰트로 충분.
    await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  }
  // 버튼을 누른 뒤에는 서버 쓰기 요청을 막는다 (tapLink) — 녹화가 남의 게임 기록·통계를 바꾸지 않게.
  // 나중에 건 경로가 먼저 불리므로 위의 글꼴 막기는 fallback으로 그대로 탄다
  blockWrites = false;
  blockedWrites = 0;
  await context.route("**/*", (r) => {
    const req = r.request();
    if (blockWrites && !READ_METHODS.has(req.method())) {
      // 방문 통계처럼 화면과 상관없는 전송은 막기만 하고 세지 않는다 — 세면 누른 뒤 화면을 늘 버리게 된다
      const counts =
        ["fetch", "xhr", "document"].includes(req.resourceType()) && !/\/_vercel\//.test(req.url());
      if (counts) blockedWrites++;
      return r.abort();
    }
    return r.fallback();
  });
  if (lang === "en") {
    // 사이트의 전역 언어 설정(components/lang.tsx)과 같은 키
    await context.addInitScript(() => {
      try {
        localStorage.setItem("vibelog-lang", "en");
      } catch {}
    });
  }
  // 워밍업: 서버 콜드스타트·캐시를 미리 데워 녹화 초반의 흰 화면을 줄인다
  const warm = await browser.newContext({
    viewport: VIEWPORT,
    ignoreHTTPSErrors: process.env.RECORD_IGNORE_HTTPS === "1",
  });
  const warmPage = await warm.newPage();
  await warmPage
    .goto(script.demo.url, { waitUntil: "domcontentloaded" })
    .catch(() => {});
  await warm.close();

  const page = await context.newPage();
  const cast = await startCast(page, shotsDir);

  // networkidle은 서드파티 요청(폰트 등)이 하나만 막혀도 수십 초를 기다린다.
  // load + 짧은 안정화 대기가 소재 녹화에는 충분하다.
  const started = Date.now();
  await page.goto(script.demo.url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);

  // 프리워밍: 투어가 방문할 페이지를 미리 한 바퀴 돌아 이미지·라우트 캐시를
  // 데운다 — 쇼츠 페이지 썸네일(원격 Blob 이미지)이 투어 중 카메라 앞에서
  // 뒤늦게 하나씩 뜨는 번쩍임 방지. readyAt 이전 구간이라
  // 최종 영상에서는 통째로 잘려 나간다.
  // 대본이 문장마다 지정한 화면 목록 (내레이션 등장 순서, 중복 제거) —
  // 있으면 투어가 이 순서대로 돌고 구간 시각을 남긴다 (내용↔화면 매칭)
  // 대본이 문장마다 지정한 **정류장**(화면 + 가리킬 글자), 내레이션 순서대로.
  // 화면만 모으면 "같은 페이지의 다른 곳"을 구분할 수 없어, 격자 이야기에
  // 엉뚱한 스크롤 위치가 붙었다
  // 정류장 = 대본이 말한 것(find) + 화면 힌트(screen, 없을 수 있다).
  // find가 주다 — 어느 화면에 있는지는 아래 투어가 찾아낸다.
  //
  // `point`는 **그 한 곳에 붙잡을지**다. 문장이 화면 전체를 말하면
  // (shot "whole") find는 화면을 찾는 힌트로만 쓰고, 요소에 멈추지 않고
  // 화면을 훑는다 — 문장은 화면 전체를 말하는데 화면이 버튼 하나에 멈춰
  // 있으면 어긋난다.
  // (표시를 얹던 시절의 이름이다. 이제 테두리는 그리지 않는다 — focusOn 주석)
  // alt: 영어 영상이 영어 문구(findEn)로 못 찾을 때 다시 찾아볼 한국어 문구. 한국어만 있는 사이트
  // (apart 등)에서 영어 문구로 찾다 못 찾고 큰 그림으로 떨어졌다 (10/11). text: 실제로 찾은 문구 —
  // find는 렌더가 대본 문장과 구간을 맞추는 열쇠라 바꾸지 않는다
  // tap: 그 화면에서 누를 링크 글자 (대본 tap — 링크만 누른다). tapAlt는 alt와 같은 뜻의 한국어 글자
  const stops: {
    path?: string;
    find?: string;
    alt?: string;
    text?: string;
    point?: boolean;
    tap?: string;
    tapAlt?: string;
  }[] = [];
  for (const l of script.lines) {
    const find = (lang === "en" ? l.findEn || l.find : l.find) || undefined;
    const tap = (l.screen && (lang === "en" ? l.tapEn || l.tap : l.tap)) || undefined;
    if (!l.screen && !find) continue;
    const key = `${l.screen ?? ""}\u0000${find ?? ""}\u0000${tap ?? ""}`;
    if (!stops.some((st) => `${st.path ?? ""}\u0000${st.find ?? ""}\u0000${st.tap ?? ""}` === key)) {
      stops.push({
        ...(l.screen ? { path: l.screen } : {}),
        ...(find ? { find } : {}),
        ...(lang === "en" && l.find && l.find !== find ? { alt: l.find } : {}),
        ...(find && l.shot !== "whole" ? { point: true } : {}),
        ...(tap ? { tap } : {}),
        ...(tap && lang === "en" && l.tap && l.tap !== tap ? { tapAlt: l.tap } : {}),
      });
    }
  }
  /** 정류장의 문구로 찾고, 못 찾으면 한국어 문구(alt)로 한 번 더 — 글자·이름으로만 */
  const locateStop = async (stop: (typeof stops)[number]) => {
    for (const text of [stop.find, stop.alt]) {
      if (!text) continue;
      const hit = await locateOnPage(page, text);
      if (hit) {
        stop.text = text;
        return hit;
      }
    }
    return null;
  };
  // **정류장이 한 화면뿐이면 다른 화면을 하나 더 녹화한다.** 렌더가 duo(두 폰)
  // 샷을 쓸 때 재료가 하나뿐이면 똑같은 화면이 두 번 겹쳐 나온다.
  const hintPaths = new Set(stops.map((st) => st.path).filter(Boolean));
  if (hintPaths.size <= 1) {
    const only = [...hintPaths][0];
    if (only && only !== "/") {
      stops.push({ path: "/" });
    } else {
      const extra = (await tourLinks(page)).find((h) => h !== "/");
      if (extra) stops.push({ path: extra });
    }
  }
  const screenList = [
    ...new Set(stops.map((st) => st.path).filter((p): p is string => !!p)),
  ];
  const prewarmTargets = script.demo.steps.length
    ? script.demo.steps
        .filter((s) => s.startsWith("goto "))
        .map((s) => s.slice(5))
    : screenList.length
      ? screenList
      : await tourLinks(page);
  for (const href of prewarmTargets.slice(0, 3)) {
    try {
      await page.goto(new URL(href, script.demo.url).toString(), {
        waitUntil: "domcontentloaded",
      });
      // 이미지가 다 내려올 때까지 (썸네일 캐시가 목적이므로)
      await page.waitForFunction(
        () => [...document.images].every((i) => i.complete),
        undefined,
        { timeout: 6000 },
      );
    } catch {
      // 프리워밍 실패는 치명적이지 않다 — 그 페이지만 덜 데워질 뿐
    }
  }
  await page.goto(script.demo.url, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);

  // en이면 언어 전환(SSR ko → 저장값 en)이 끝날 때까지 기다린 뒤에야
  // "준비됨"이다 — 안 기다리면 한국어 화면이 readyAt 뒤에 남는다
  await waitForLang(page, lang);
  await page.waitForTimeout(300);
  // 녹화 시작~페이지 준비까지의 구간은 로딩 화면이다. Remotion이 이 지점부터
  // 재생하도록 메타로 남긴다 (프레임 단위 합성이라 여기서 정확히 잘린다).
  const readyAt = (Date.now() - started) / 1000;
  fs.writeFileSync(
    `${webm}.meta.json`,
    JSON.stringify({ readyAt: Number(readyAt.toFixed(2)) }) + "\n",
  );
  const ready = Date.now();
  if (script.demo.steps.length > 0) {
    // vibelog.json의 명시 스텝이 언제나 우선
    await runSteps(page, script.demo.steps, script.demo.url, shotsDir, lang);
  } else if (stops.length > 0) {
    // 대본 지정 정류장 투어 — 구간 시각을 남겨 렌더가 문장과 매칭한다
    const perMs = Math.max(
      6000,
      Math.floor((durationSec * 1000) / stops.length),
    );
    const segs: DemoSegment[] = [];
    const candidates = [
      "/",
      ...(await siteLinks(page)).filter((h) => h !== "/"),
    ];
    let n = 0;
    let at = ""; // 지금 열려 있는 경로
    const go = async (p: string): Promise<boolean> => {
      if (p === at) return true;
      try {
        await page.goto(new URL(p, script.demo.url).toString(), {
          waitUntil: "domcontentloaded",
        });
        await waitForLang(page, lang);
        await page.waitForTimeout(400);
        at = p;
        return true;
      } catch {
        return false;
      }
    };

    for (const stop of stops) {
      // **대본이 화면을 지정했으면 그 화면이 이긴다.** 사이트를 돌며 찾는 것은
      // 대본이 경로를 고르지 못했을 때의 일이다 — 지정한 화면에서 글자를 못
      // 찾았다고 다른 페이지로 사냥을 가면 대본의 선택이 조용히 버려진다.
      // 실제로 링크 미리보기 카드(`/opengraph-image`)를 고른 문장 둘이 홈과
      // `/me`로 끌려갔다: 카드는 PNG라 글자가 DOM에 없는데 그 말이 홈에는
      // 있었던 것이다. 네 정류장 중 둘이 홈이 되어 **같은 화면이 비율만 달리**
      // 두 번 나왔다.
      //
      // 지정 화면에서 못 찾으면 그 화면에 머물고 가리키기만 포기한다.
      let path = stop.path ?? "/";
      let kind: string | null = null;
      // 이 화면을 문장의 화면으로 믿을 수 없는 이유 — 렌더가 이 화면 대신 그림을 띄운다 (DemoSegment.missed)
      let missed: string | undefined;
      if (stop.find && stop.path) {
        // 지정된 화면에서만 찾는다 (글자·이름 → 그림)
        if (await go(stop.path)) {
          const hit =
            (await locateStop(stop)) ?? (await locateOnPage(page, stop.find, true));
          if (hit) {
            kind = hit.kind;
            if (hit.ambiguous) {
              stop.point = false;
              missed = "여러 곳";
            }
          }
        }
      } else if (stop.find) {
        // 경로를 안 고른 문장 — 사이트를 돌며 찾는다.
        // 1차: **글자·이름으로만.** 큰 그림까지 한 바퀴에 허용하면 그림이 있는
        // 첫 화면에서 순회가 멈춰 엉뚱한 요소에 테두리가 간다.
        for (const cand of candidates) {
          if (!(await go(cand))) continue;
          const hit = await locateStop(stop);
          if (hit) {
            path = cand;
            kind = hit.kind;
            if (hit.ambiguous) {
              stop.point = false;
              missed = "여러 곳";
            }
            break;
          }
        }
        // 2차: 어디에도 글자가 없다 — 그때만 홈의 가장 큰 그림으로 떨어진다.
        if (!kind && (await go("/"))) {
          const hit = await locateOnPage(page, stop.find, true);
          if (hit) {
            path = "/";
            kind = hit.kind;
            if (hit.ambiguous) {
              stop.point = false;
              missed = "여러 곳";
            }
          }
        }
      } else {
        await go(path);
      }

      if (kind === "graphic") missed = "그림으로 짐작";

      // **그림 한 장짜리 화면인가.** 링크 미리보기 카드(og:image) 같은 것은
      // 앱 화면이 아니라 가로로 긴 그림이다. 폰 프레임에 cover로 넣으면 억지로
      // 늘어나고 잘린다 — 실제로 공유 카드가 그렇게 나갔다.
      //
      // 판정은 웹 표준 하나로 한다: 브라우저가 이미지 주소를 열면
      // `document.contentType`이 `image/*`다. 경로 이름을 보고 맞히지 않으므로
      // 사이트가 달라도 그대로 먹는다.
      //
      // 찾으면 그림을 화면 **폭에 맞춰** 가운데 띄우고, 그 띠의 세로 위치와
      // 그림의 가로세로비를 남긴다. 렌더는 그 비율의 카드로 잘라 보여 준다.
      let aspect: number | undefined;
      let focusY: number | undefined;
      // 브라우저는 큰 그림 주소를 열면 그림 전체가 보이게 화면을 축소해 둔다(그림 문서의 viewport가
      // minimum-scale=0.1) — 1200px 그림이면 화면이 1200 폭으로 보인다. 그 상태로 100vw(=390)에 맞추자
      // 그림이 화면의 3분의 1 크기로 왼쪽에 작게 찍혀 흐리게 나갔다 (apart 10/11 도전장 카드).
      // 축소를 풀고(배율 1로 고정) 화면이 다시 잡힐 때까지 기다린 뒤 폭을 맞춘다
      const isPicture = await page
        .evaluate(() => {
          if (!document.contentType?.startsWith("image/")) return false;
          document
            .querySelector('meta[name="viewport"]')
            ?.setAttribute("content", "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1");
          return true;
        })
        .catch(() => false);
      if (isPicture) await page.waitForTimeout(300);
      const picture = !isPicture ? null : await page
        .evaluate(() => {
          if (!document.contentType?.startsWith("image/")) return null;
          const img = document.images[0];
          if (!img || !img.naturalWidth || !img.naturalHeight) return null;
          document.documentElement.style.background = "#0A0E14";
          document.body.style.margin = "0";
          Object.assign(img.style, {
            width: "100vw",
            height: "auto",
            display: "block",
            position: "fixed",
            top: "50%",
            left: "0",
            transform: "translateY(-50%)",
          });
          const r = img.getBoundingClientRect();
          return {
            aspect: img.naturalWidth / img.naturalHeight,
            focusY: (r.top + r.bottom) / 2 / window.innerHeight,
          };
        })
        .catch(() => null);
      if (picture) {
        missed = undefined;
        aspect = Number(picture.aspect.toFixed(4));
        focusY = Number(picture.focusY.toFixed(3));
        kind = null; // 가리킬 것도, 훑을 것도 없다 — 아래에서 멈춰 있게 한다
        stop.point = false;
        await page.waitForTimeout(200);
      } else if (kind && stop.find && !stop.point) {
        // 화면은 find로 찾았지만 문장이 말하는 건 화면 전체다 — 맨 위에서
        // 시작해 아래 루프가 훑는다 (kind를 지워 아래 분기를 그쪽으로 보낸다)
        kind = null;
        await page.evaluate(() => window.scrollTo({ top: 0 }));
        await page.waitForTimeout(200);
      } else if (kind && stop.find) {
        const at = await focusOn(page, stop.text ?? stop.find, kind).catch(() => {
          kind = null;
          return undefined;
        });
        focusY = at?.y;
        // 찾은 글자가 링크·버튼·메뉴 안이면 그 말을 하는 화면이 아니라 그 화면으로 가는 길이다 — 누르지
        // 않는 한 쓰지 않는다. 화면 가운데로 올리지 못하고 끝에 붙어 있어도(페이지 맨 아래 바닥글 등) 같다.
        // 12/10 apart 편은 바닥글 "버그 제보" 링크를 찾아(0.96) 문장과 관계없는 게임 목록이 나갔다
        if (at?.link && !stop.tap) missed ??= "링크 글자";
        else if (at && (at.y < 0.12 || at.y > 0.88)) missed ??= "화면 끝";
        await page.waitForTimeout(300);
      } else {
        await page.evaluate(() => window.scrollTo({ top: 0 }));
        await page.waitForTimeout(200);
      }
      console.log(
        `[record] 정류장 ${path}${picture ? ` (그림 한 장, 비율 ${aspect})` : stop.find ? ` [${stop.find}] ${kind ?? "못 찾음"}` : ""}`,
      );

      // 구간 시작은 스크린샷을 찍은 "뒤"다 (캡처 동안 화면이 정지한다)
      n = await shot(page, shotsDir, n);
      const start = (Date.now() - started) / 1000 - readyAt;
      let until = Date.now() + perMs;
      // **링크를 누른다** (대본 tap). 누르기 전 화면을 잠깐 붙잡고, 눌러서 다음 화면이 다 뜨면 그 시각을
      // 적는다 — 렌더는 누르는 순간 그 시각으로 건너뛰어 페이지를 여는 중인 화면을 보여 주지 않는다
      let tapped: DemoSegment["tap"];
      let cutAt: number | undefined;
      if (stop.tap && !picture) {
        const since = () => (Date.now() - started) / 1000 - readyAt - start;
        tapped = await tapLink(page, [stop.tap, stop.tapAlt], script.demo.url, lang, since).catch(
          (e) => {
            // 눌렀는데 결과가 막힌 쓰기를 거쳐야 했다 — 누른 뒤 화면은 오류일 수 있어 그 앞에서 자른다
            if (e instanceof BlockedWriteError) cutAt = start + e.at;
            console.log(`[record] 누르지 못했습니다 [${stop.tap}] — ${String(e?.message ?? e).slice(0, 80)}`);
            return undefined;
          },
        );
        if (tapped) {
          at = tapped.to;
          // 다음 화면을 볼 틈 — 정류장 시간이 짧아도 누른 뒤 3초는 남긴다
          until = Math.max(until, Date.now() + 3000);
          console.log(`[record] 누름 [${stop.tap}] → ${tapped.to} (${tapped.at}s, 준비 ${tapped.after}s)`);
        }
      }
      if (cutAt != null) {
        // 잘라 쓸 구간이라 더 붙잡을 것이 없다
      } else if (kind || picture || tapped) {
        // 가리킨 것을 붙잡고, 또는 그림 한 장을 띄운 채 **완전히 멈춘다.** 계속 스크롤하면 문장이 말하는
        // 동안 화면이 그 요소를 지나쳐 흘러간다.
        // 프레임이 죽어 보이지 않게 6px씩 흔들어 봤는데 그게 머뭇거리며
        // 움직이는 것처럼 보였다 — 움직임은 렌더가 주는
        // 느린 줌으로 충분하다. 여기서는 아무것도 하지 않는다.
        while (Date.now() < until) await page.waitForTimeout(500);
      } else {
        while (Date.now() < until) {
          await slowScroll(page, 240);
          await page.waitForTimeout(400);
        }
      }
      if (stop.find && !kind && !picture && !tapped) missed ??= "못 찾음";
      if (tapped) missed = undefined;
      if (missed) console.log(`[record] 이 화면은 쓰지 않습니다 [${stop.find}] — ${missed}`);
      segs.push({
        path,
        checked: true,
        ...(missed ? { missed } : {}),
        ...(stop.find ? { find: stop.find } : {}),
        ...(focusY != null ? { focusY: Number(focusY.toFixed(3)) } : {}),
        ...(aspect != null ? { aspect } : {}),
        ...(tapped ? { tap: tapped } : {}),
        start: Number(start.toFixed(2)),
        end: Number((cutAt ?? (Date.now() - started) / 1000 - readyAt).toFixed(2)),
      });
    }
    fs.writeFileSync(
      path.join(process.cwd(), segmentsJsonPath(repo, date, lang)),
      JSON.stringify({ screens: segs }, null, 2) + "\n",
    );
    console.log(
      `[record] 화면 투어: ${segs
        .map(
          (s) =>
            `${s.path}${s.find ? `[${s.find}]` : ""}(${s.start}~${s.end}s)`,
        )
        .join(" → ")}`,
    );
    // 같은 화면이 되풀이되면 로그에 남긴다. 판정은 checkDemoScreens가
    // 한다 (실행 기록에도 같은 기준으로 올라간다)
    const dupOf = new Map<string, number>();
    for (const sg of segs) {
      const k = `${sg.path.split("?")[0]}\u0000${sg.find ?? ""}`;
      dupOf.set(k, (dupOf.get(k) ?? 0) + 1);
    }
    const whole = segs
      .filter((sg) => !sg.find)
      .map((sg) => sg.path.split("?")[0]);
    const repeat = [...dupOf]
      .filter(([, c]) => c > 1)
      .map(([k]) => k.split("\u0000")[0]);
    const overlap = segs
      .filter((sg) => sg.find && whole.includes(sg.path.split("?")[0]))
      .map((sg) => sg.path.split("?")[0]);
    const bad = [...new Set([...repeat, ...overlap])];
    if (bad.length > 0) {
      console.log(
        `[record] warn 같은 화면을 두 번 보여줍니다: ${bad.join(", ")} — 화면 전체와 그 안의 한 곳을 같이 쓰면 비율만 다른 같은 컷이 됩니다`,
      );
    }
  } else {
    await defaultTour(page, shotsDir, lang);
  }
  // 데모 구간 길이는 준비 시점(readyAt) 이후 기준으로 채운다
  const remain = durationSec * 1000 - (Date.now() - ready);
  if (remain > 0) await page.waitForTimeout(remain);

  await cast.stop(webm);
  await context.close();
  await browser.close();
  console.log(`녹화 완료: ${webm} (${durationSec}s), 스크린샷 ${shotsDir}/`);
  return webm;
}

if (process.argv[1]?.endsWith("record.ts")) {
  const [repo, date, dur, langArg] = process.argv.slice(2);
  if (!repo || !date) {
    console.error(
      "사용: npx tsx scripts/record.ts <repo> <date> [durationSec] [ko|en]",
    );
    process.exit(1);
  }
  record(
    repo,
    date,
    dur ? Number(dur) : undefined,
    langArg === "en" ? "en" : "ko",
  ).catch((err) => {
    console.error(hideHosts(err));
    process.exit(1);
  });
}
