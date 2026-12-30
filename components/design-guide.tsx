"use client";
/**
 * 채널 "디자인 가이드" 탭 (12/20) — 콘텐츠를 만드는 레포의 디자인 원칙·디자인 시스템 문서를 고치지 않고 통째로 그린다
 * (lib/design-docs.ts). 문서는 탭 주소(/channels/<채널>/design)에서는 서버가 미리 넣어 주고, 다른 탭에서 넘어오면
 * 이 칸이 처음 보일 때 /api/design-docs/<채널>에서 받는다 — 문서가 130KB라 채널 페이지마다 실으면 무겁다.
 * 표가 칸 폭에 들어가지 않으면(좁은 칸에서는 3열 넘는 표도) 줄마다 묶음 하나로 풀어 칸 이름(헤더)을 값 왼쪽에
 * 붙인다 (12/21). 칸을 3.75em까지 좁혀 욱여넣던 때는 단어가 글자마다 끊겨 읽을 수 없었다.
 */
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MediaLightbox, type LightboxMedia } from "@/components/lightbox";
import { T, useLang } from "@/components/lang";
import { AlertNote, ChevronDown, SEG_WRAP, SubBar, segBtn } from "@/components/ui";
import type { DesignDoc, DocImage } from "@/lib/design-docs";
import { FIGURE_WIDTHS } from "@/lib/design-figure-widths";

const REMARK = [[remarkGfm, { singleTilde: false }]] as never;

type HNode = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: HNode[] };
const hText = (n: HNode): string => (n.type === "text" ? n.value ?? "" : (n.children ?? []).map(hText).join(""));
const kids = (n: HNode, tag: string) => (n.children ?? []).filter((c) => c.type === "element" && c.tagName === tag);

/** 칸 속 긴 값(rgba(…), 파일 경로)이 / _ , 뒤에서 줄을 바꿀 수 있게 <wbr>을 넣는다 — 띄어쓰기 없는 값 하나가
 *  열 폭을 붙잡아 1280에서도 표가 옆으로 밀렸다. 글자 사이 아무 데서나 끊지 않고, 복사한 값에도 글자가 더해지지 않는다 */
function addBreaks(n: HNode) {
  if (!n.children) return;
  n.children = n.children.flatMap((c) => {
    if (c.type !== "text" || !/[/_,]\S/.test(c.value ?? "")) {
      addBreaks(c);
      return [c];
    }
    return (c.value ?? "").split(/(?<=[/_,])(?=\S)/).flatMap((part, i) => (i ? [{ type: "element", tagName: "wbr", properties: {}, children: [] }, { type: "text", value: part }] : [{ type: "text", value: part }]));
  });
}

/** 표 칸마다 그 열의 헤더를 data-label로 단다 — 폰에서 줄을 묶음으로 풀 때 칸 이름으로 쓴다 */
function rehypeCellLabels() {
  const walk = (n: HNode) => {
    if (n.type === "element" && n.tagName === "table") {
      const head = kids(n, "thead")[0];
      const labels = head ? kids(kids(head, "tr")[0] ?? { type: "x" }, "th").map((th) => hText(th).trim()) : [];
      for (const body of kids(n, "tbody"))
        for (const tr of kids(body, "tr"))
          kids(tr, "td").forEach((td, i) => {
            td.properties = { ...td.properties, dataLabel: labels[i] ?? "" };
            addBreaks(td);
          });
      return;
    }
    (n.children ?? []).forEach(walk);
  };
  return (tree: HNode) => walk(tree);
}
const REHYPE = [rehypeCellLabels] as never;

const imgSrc = (im: DocImage) => `/api/design-docs/img?p=${encodeURIComponent(im.path)}${im.v !== "local" ? `&v=${im.v}` : ""}`;

// 그림을 누르면 새 창이 아니라 이 페이지 위 레이어(components/lightbox.tsx)로 원본을 연다 (12/21) — 새 창으로 열던 때는 원본을 보고 돌아오려면 탭을 닫아야 했다
const OpenImage = createContext<(im: DocImage, label: string) => void>(() => {});
const figSrcSet = (im: DocImage) => FIGURE_WIDTHS.map((w) => `${imgSrc(im)}&w=${w} ${w}w`).join(", ");

function ImageButton({ im, label, className, children }: { im: DocImage; label: string; className: string; children: ReactNode }) {
  const open = useContext(OpenImage);
  const { lang } = useLang();
  return (
    <button
      type="button"
      onClick={() => open(im, label)}
      aria-label={lang === "en" ? `View ${label} larger` : `${label} 크게 보기`}
      className={`cursor-zoom-in border-0 bg-transparent p-0 text-left ${className}`}
    >
      {children}
    </button>
  );
}

function textOf(n: ReactNode): string {
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join("");
  if (n && typeof n === "object" && "props" in n) return textOf((n as { props: { children?: ReactNode } }).props.children);
  return "";
}

function Strip({ images, kind }: { images: DocImage[]; kind: "crop" | "wide" | "catalog" }) {
  const label = (im: DocImage) => im.name.replace(/\.(png|jpe?g)$/i, "");
  if (kind === "wide")
    // 가로 영상 장면(16:9) — 칸 폭에 맞춰 줄을 바꾸는 격자. 한 줄로 두고 옆으로 밀던 때는 26장 중 두 장만 보이고 나머지는 가로 스크롤 뒤에 있었다
    return (
      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3" role="list">
        {images.map((im) => (
          <div key={im.path} role="listitem" className="min-w-0">
            <ImageButton im={im} label={label(im)} className="flex w-full min-w-0 flex-col gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${imgSrc(im)}&w=${FIGURE_WIDTHS[0]}`} alt={label(im)} loading="lazy" decoding="async" className="aspect-video w-full rounded-md border border-line bg-panel2 object-cover" />
              <span className="text-xs text-muted">{label(im)}</span>
            </ImageButton>
          </div>
        ))}
      </div>
    );
  // 릴스 부품 그림 — 부품마다 잘라 낸 그림이라 크기가 제각각이다. 늘리지 않고 원래 비율 그대로 판에 담는다
  return (
    <div className="mt-4 flex flex-wrap items-start gap-3" role="list">
      {images.map((im) => (
        <div key={im.path} role="listitem" className="max-w-full">
        <ImageButton
          im={im}
          label={label(im)}
          className={`flex max-w-full flex-col gap-2 rounded-lg border border-line bg-panel p-3 ${kind === "catalog" ? "w-[260px]" : ""}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgSrc(im)}
            alt={label(im)}
            loading="lazy"
            decoding="async"
            className={kind === "catalog" ? "h-[360px] w-full rounded object-cover object-top" : "h-auto max-h-[64px] w-auto max-w-full rounded md:max-h-[84px]"}
          />
          <span className="font-mono text-xs text-muted">{label(im)}</span>
        </ImageButton>
        </div>
      ))}
    </div>
  );
}

/**
 * 문서 출처 줄 빼기 — 원문은 그대로 두고 이 화면에서만 뺀다. 제목과 첫 섹션 사이에 다른 파일·문서가 어디 있는지
 * 가리키는 줄(파일 경로 목록, "원문:" 줄)이 있는데, 이 사이트에서는 그 파일을 열 수 없어 읽을거리가 되지 않았다.
 * 목록 줄은 가리키는 줄만, 문단은 짧은 것만 뺀다 — 긴 문단은 경로 말고도 내용이 있다.
 */
const POINTER = /`[^`]*\.(md|json|jpg|png|js|ya?ml)`|\.md\b|Claude Doc|드라이브|^원문:/;
function dropPointers(md: string): string {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => /^#\s/.test(l));
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (start < 0) return md;
  if (end < 0) end = lines.length;
  const lead = lines.slice(start + 1, end);
  const kept: string[] = [];
  for (let i = 0; i < lead.length; ) {
    if (!lead[i].trim()) {
      kept.push(lead[i++]);
      continue;
    }
    let j = i;
    while (j < lead.length && lead[j].trim()) j++;
    const block = lead.slice(i, j);
    if (/^\s*[-*]\s/.test(block[0])) kept.push(...block.filter((l) => !POINTER.test(l)));
    else if (!(POINTER.test(block.join(" ")) && block.join(" ").length < 140)) kept.push(...block);
    i = j;
  }
  return [...lines.slice(0, start + 1), ...kept, ...lines.slice(end)].join("\n");
}

/**
 * 문서 제목 아래 목차 — 접어 두고 누르면 그 문서의 섹션이 번호 열과 함께 펼쳐진다(12/20 시안 B·번호 줄).
 * 섹션은 그린 뒤 같은 문서의 h2에서 읽어 주소 조각이 제목과 어긋나지 않는다.
 */
function PartToc() {
  const ref = useRef<HTMLDetailsElement>(null);
  const [items, setItems] = useState<{ id: string; n: string; t: string }[]>([]);
  useEffect(() => {
    const part = ref.current?.closest("[data-part]");
    if (!part) return;
    setItems(
      [...part.querySelectorAll<HTMLElement>("h2[data-sec]")].map((h) => {
        const text = (h.textContent ?? "").trim();
        const m = text.match(/^(\d+)\.\s*(.*)$/);
        return { id: h.id, n: m ? m[1] : "", t: m ? m[2] : text };
      }),
    );
  }, []);
  return (
    <details ref={ref} data-jump-skip className="group/toc mt-4 rounded-xl border border-line bg-panel">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-sm font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <T ko="목차" en="Contents" />
        <span className="flex items-center gap-2 text-xs font-normal text-muted">
          {items.length > 0 && <T ko={`섹션 ${items.length}개`} en={`${items.length} sections`} />}
          <ChevronDown size={16} className="-mr-[3.33px] transition-transform duration-150 group-open/toc:rotate-180" />
        </span>
      </summary>
      {/* 넓은 화면은 두 열 — 열마다 위에서 아래로 읽는다. 줄마다 위 선만 긋고 첫 줄 위 선은 목차 머리 선 밑으로 1px 올려 숨겨, 몇 열·몇 줄이든 판 테두리와 선이 겹치지 않는다 */}
      <ol
        className="m-0 grid list-none overflow-hidden border-t border-line px-4 pb-1 pt-0 text-sm lg:grid-flow-col lg:grid-cols-2 lg:gap-x-8 lg:[grid-template-rows:repeat(var(--rows),auto)]"
        style={{ "--rows": Math.ceil(items.length / 2) } as CSSProperties}
      >
        {items.map((it) => (
          <li
            key={it.id}
            className="-mt-px border-t border-line"
          >
            <a href={`#${it.id}`} className="flex min-h-11 items-center gap-3 py-1 text-ink-soft no-underline hover:text-ink">
              <span className="w-5 flex-none text-right font-mono text-muted">{it.n || "·"}</span>
              <span className="min-w-0">{it.t}</span>
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** 그림 자리 표시를 넣은 md — 표시는 그 절 끝(카탈로그는 절 첫 문단 뒤)에 들어간다 */
function withMarkers(md: string, images: Record<string, DocImage[]>): { md: string; strips: DocImage[][] } {
  const lines = md.split("\n");
  const strips: DocImage[][] = [];
  const inserts: { at: number; idx: number }[] = [];
  lines.forEach((l, i) => {
    const imgs = images[l];
    if (!imgs) return;
    const level = l.match(/^#+/)![0].length;
    const idx = strips.push(imgs) - 1;
    if (imgs.length === 1 && /catalog/.test(imgs[0].name)) {
      // 첫 문단 뒤
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      while (j < lines.length && lines[j].trim() && !/^#/.test(lines[j])) j++;
      inserts.push({ at: j, idx });
      return;
    }
    let j = i + 1;
    while (j < lines.length && !(/^#+\s/.test(lines[j]) && lines[j].match(/^#+/)![0].length <= level)) j++;
    inserts.push({ at: j, idx });
  });
  for (const { at, idx } of inserts.sort((a, b) => b.at - a.at)) lines.splice(at, 0, "", `%%GAL${idx}%%`, "");
  return { md: lines.join("\n"), strips };
}

// 제목 글자로 주소 조각을 만든다 — 그릴 때마다 세는 번호는 서버와 브라우저가 달라 어긋났다
const slug = (prefix: string, c: ReactNode) => `${prefix}-${textOf(c).trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60)}`;

/**
 * 표 — 넓은 표는 칸 안에서 가로로만 민다. 첫 칸(번호·묶음)은 왼쪽에 붙고(sticky), 헤더는 표를 내려 읽는 동안
 * 사이트 헤더 바로 아래에 같은 헤더 사본을 띄워 붙여 둔다. 가로로 미는 칸 안에서는 sticky top이 페이지 스크롤을
 * 따라가지 못해서, 표 높이를 묶고 표 안에서 세로로 밀게 했더니 페이지 안에 스크롤이 또 생겼다.
 * 사본은 원래 헤더를 복제하고 칸 폭을 원래 칸에 맞추며, 가로 위치는 원래 표의 가로 스크롤을 따른다.
 */
function DocTable({ children }: { children?: ReactNode }) {
  const [view, setView] = useState<"pending" | "table" | "tight" | "rows">("pending");
  const wrapRef = useRef<HTMLDivElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = wrapRef.current;
    const float = floatRef.current;
    const table = wrap?.querySelector("table");
    const head = table?.querySelector("thead");
    if (!wrap || !float || !table || !head) return;
    // 표가 칸 폭에 들어가는지 잰다. 칸이 좁으면(600px 미만 — 폰, 옆 칸이 있는 태블릿) 3열 이하이고 단어를 끊지 않고
    // 들어갈 때만 표로 두고, 넓으면 칸 안에서 줄을 바꿔 들어가면 표로 둔다. 나머지는 줄마다 묶음으로 푼다
    const measure = () => {
      const prev = wrap.dataset.view ?? "pending";
      const narrow = wrap.clientWidth < 600;
      wrap.dataset.view = narrow ? "measure" : "table";
      const fits = table.scrollWidth <= wrap.clientWidth + 1;
      wrap.dataset.view = prev;
      setView(!fits || (narrow && head.querySelectorAll("th").length > 3) ? "rows" : narrow ? "tight" : "table");
    };
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    const copy = document.createElement("table");
    copy.className = table.className;
    const headCopy = head.cloneNode(true) as HTMLElement;
    copy.appendChild(headCopy);
    float.firstElementChild?.replaceChildren(copy);
    const siteHeader = () => document.querySelector<HTMLElement>("body header.sticky")?.offsetHeight ?? 0;
    const size = () => {
      copy.style.width = `${table.offsetWidth}px`;
      copy.style.minWidth = `${table.offsetWidth}px`;
      const src = head.querySelectorAll("th");
      headCopy.querySelectorAll("th").forEach((th, i) => {
        const w = src[i]?.getBoundingClientRect().width ?? 0;
        th.style.width = th.style.minWidth = th.style.maxWidth = `${w}px`;
      });
    };
    const place = () => {
      const top = siteHeader();
      const t = table.getBoundingClientRect();
      const h = head.getBoundingClientRect().height;
      const on = head.offsetParent !== null && table.offsetParent !== null && t.top < top && t.bottom > top + h;
      float.style.display = on ? "block" : "none";
      if (!on) return;
      const r = wrap.getBoundingClientRect();
      float.style.top = `${top}px`;
      float.style.left = `${r.left + wrap.clientLeft}px`;
      float.style.width = `${wrap.clientWidth}px`;
      (float.firstElementChild as HTMLElement).scrollLeft = wrap.scrollLeft;
    };
    const sync = () => {
      size();
      place();
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(table);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", sync);
    wrap.addEventListener("scroll", place, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", sync);
      window.removeEventListener("resize", measure);
      wrap.removeEventListener("scroll", place);
    };
  }, []);
  return (
    <>
      <div ref={wrapRef} data-view={view} className="doc-table mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="w-full border-separate border-spacing-0 text-sm leading-[1.6]">{children}</table>
      </div>
      <div ref={floatRef} aria-hidden className="fixed z-20 hidden shadow-[0_6px_12px_rgba(5,8,12,0.5)]">
        <div className="overflow-hidden" />
      </div>
    </>
  );
}

/** md 그림 주소를 figures 열쇠로 — 화면의 src는 한글이 퍼센트 인코딩되어 온다 */
function figureKey(src: string): string {
  let p = src.replace(/^\.\//, "");
  try {
    p = decodeURIComponent(p);
  } catch {
    /* 그대로 */
  }
  return p;
}

function mdComponents(strips: DocImage[][], figures: Record<string, DocImage>, prefix: string, first: boolean): Components {
  const hid = (c: ReactNode) => slug(prefix, c);
  return {
    h1: ({ children }) => (
      <>
        <h2 data-rail-group id={hid(children)} className={`m-0 scroll-mt-24 text-xl font-bold text-ink lg:text-2xl ${first ? "" : "mt-10 border-t border-line pt-8"}`}>{children}</h2>
        <PartToc />
      </>
    ),
    h2: ({ children }) => <h2 data-sec id={hid(children)} className="m-0 mt-8 scroll-mt-24 text-lg font-bold text-ink">{children}</h2>,
    h3: ({ children }) => <h3 className="m-0 mt-6 text-md font-bold text-ink">{children}</h3>,
    h4: ({ children }) => <h4 className="m-0 mt-4 text-sm font-bold text-ink">{children}</h4>,
    p: ({ children }) => {
      const m = textOf(children).match(/^%%GAL(\d+)%%$/);
      if (m) {
        const imgs = strips[Number(m[1])] ?? [];
        const kind = imgs.some((x) => /catalog/.test(x.name)) ? "catalog" : imgs.some((x) => x.path.startsWith("longform/")) ? "wide" : "crop";
        return <Strip images={imgs} kind={kind} />;
      }
      return <p className="m-0 mt-3 text-md leading-[1.75] text-ink-soft">{children}</p>;
    },
    ul: ({ children, className }) => <ul className={`m-0 mt-3 flex list-disc flex-col gap-1.5 pl-5 text-md leading-[1.7] text-ink-soft marker:text-muted ${className ?? ""}`}>{children}</ul>,
    ol: ({ children }) => <ol className="m-0 mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-md leading-[1.7] text-ink-soft marker:text-muted">{children}</ol>,
    strong: ({ children }) => <strong className="font-bold text-ink">{children}</strong>,
    a: ({ href, children }) =>
      href && /^https:\/\//.test(href) ? (
        <a href={href} target="_blank" rel="noopener nofollow" className="text-accent underline decoration-line-strong underline-offset-2 [overflow-wrap:anywhere]">
          {children}
        </a>
      ) : (
        <span>{children}</span>
      ),
    // 본문 그림 (12/21) — 원문이 문단 사이에 넣은 그림. 레포에 있는 것만 그림 라우트로 받아 칸 폭에 맞춘 줄인 사본을 그리고, 누르면 원본을 연다
    img: ({ src, alt }) => {
      const im = typeof src === "string" ? figures[figureKey(src)] : undefined;
      if (!im) return null;
      return (
        <ImageButton im={im} label={alt || im.name} className="mt-1 block w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${imgSrc(im)}&w=${FIGURE_WIDTHS[1]}`}
            srcSet={figSrcSet(im)}
            sizes="(min-width: 1024px) 760px, 100vw"
            alt={alt ?? ""}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full rounded-lg border border-line bg-panel2"
          />
        </ImageButton>
      );
    },
    code: ({ children }) => <code className="rounded-sm bg-panel2 px-1 py-px font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]">{children}</code>,
    pre: ({ children }) => <pre className="m-0 mt-3 overflow-x-auto rounded-lg border border-line bg-bg p-3 text-sm">{children}</pre>,
    blockquote: ({ children }) => <blockquote className="m-0 mt-3 border-l-2 border-line-strong pl-4">{children}</blockquote>,
    hr: () => <hr className="my-6 border-line" />,
    table: ({ children }) => <DocTable>{children}</DocTable>,
    th: ({ children }) => <th className="border-b border-r border-line bg-panel2 px-2 py-2 [overflow-wrap:break-word] [word-break:normal] sm:px-3 text-center align-middle font-bold text-ink first:sticky first:left-0 first:z-[2] last:border-r-0">{children}</th>,
    td: ({ children, node }) => {
      const label = String((node?.properties as Record<string, unknown> | undefined)?.dataLabel ?? "");
      const empty = textOf(children).trim() === "";
      return (
        <td data-label={label} className="min-w-[3.75em] border-r border-t border-line px-2 py-2 [overflow-wrap:break-word] [word-break:normal] sm:px-3 align-top text-ink-soft first:sticky first:left-0 first:z-[1] first:bg-bg last:border-r-0 [tr:first-child>&]:border-t-0">
          {empty ? null : <span>{children}</span>}
        </td>
      );
    },
  } as Components;
}

/**
 * "바뀐 기록" 섹션 (12/21) — 문서마다 맨 끝에 날짜별 기록이 수십 건 이어져 본문보다 길었다. 원문은 그대로 두고
 * 화면에서만 섹션째 접어 두고, 펼치면 기록마다 한 줄(날짜·제목), 그 줄을 펼치면 세부 줄을 표로 보인다.
 * 세부 줄이 "증상: …"처럼 짧은 이름으로 시작하면 그 이름을 왼쪽 칸에 두고, 이름이 없는 줄은 두 칸을 합쳐 쓴다.
 */
type LogRow = { label: string; md: string };
type LogEntry = { date: string; title: string; lead: string; rows: LogRow[] };
const LOG_HEAD = /^##\s+바뀐 기록\s*$/;
// 이름은 띄어쓰기·꺾쇠·백틱 없는 6자까지 — "영상 자리를 16:" 같은 문장 속 쌍점은 이름으로 보지 않는다
const ROW_LABEL = /^([^\s:：`*()]{1,6})[:：]\s+/;
const ROW_NUM = /^\((\d{1,2})\)\s*/;
// 라벨 색은 작업 기록 탭(components/worklog-list.tsx)과 같다 — 증상 주황, 해결 민트, 나머지는 제목색
const LABEL_TONE: Record<string, string> = { 증상: "text-warn", 원인: "text-ink-soft", 해결: "text-accent" };

function splitLog(md: string): { body: string; log?: { head: string; intro: string; entries: LogEntry[] }; tail: string } {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => LOG_HEAD.test(l));
  if (start < 0) return { body: md, tail: "" };
  let end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  if (end < 0) end = lines.length;
  const intro: string[] = [];
  const entries: LogEntry[] = [];
  let row: LogRow | undefined;
  for (const l of lines.slice(start + 1, end)) {
    const top = l.match(/^[-*]\s+(.*)$/);
    const sub = l.match(/^\s{2,}[-*]\s+(.*)$/);
    if (top) {
      const m = top[1].match(/^\*\*(.+?)\*\*\s*[:：]?\s*(.*)$/);
      const title = m ? m[1] : top[1];
      const d = title.match(/^(\d{1,2}-\d{1,2})\s+(.*)$/);
      entries.push({ date: d ? d[1] : "", title: d ? d[2] : title, lead: m ? m[2] : "", rows: [] });
      row = undefined;
    } else if (sub && entries.length) {
      let text = sub[1];
      let label = "";
      const lm = text.match(ROW_LABEL);
      const nm = lm ? null : text.match(ROW_NUM);
      if (lm || nm) {
        label = lm ? lm[1] : `(${nm![1]})`;
        text = text.slice((lm ?? nm)![0].length);
      }
      row = { label, md: text };
      entries[entries.length - 1].rows.push(row);
    } else if (l.trim() && entries.length) {
      // 줄이 이어지는 자리 — 세부 줄이 있으면 그 줄에, 없으면 기록 첫 문장에 붙인다
      if (row) row.md += " " + l.trim();
      else entries[entries.length - 1].lead += " " + l.trim();
    } else if (l.trim()) intro.push(l.trim());
  }
  return { body: lines.slice(0, start).join("\n"), log: { head: lines[start], intro: intro.join(" "), entries }, tail: lines.slice(end).join("\n") };
}

const INLINE: Components = {
  p: ({ children }) => <>{children}</>,
  strong: ({ children }) => <strong className="font-bold text-ink">{children}</strong>,
  code: ({ children }) => <code className="rounded-sm bg-panel2 px-1 py-px font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]">{children}</code>,
  a: ({ children }) => <span>{children}</span>,
} as Components;
const Inline = ({ md }: { md: string }) => (
  <ReactMarkdown skipHtml remarkPlugins={REMARK} components={INLINE} allowedElements={["p", "strong", "em", "code", "a", "del"]} unwrapDisallowed>
    {md}
  </ReactMarkdown>
);

function LogTable({ entry }: { entry: LogEntry }) {
  const rows: LogRow[] = entry.lead ? [{ label: "", md: entry.lead }, ...entry.rows] : entry.rows;
  const labeled = rows.some((r) => r.label);
  return (
    <table className="w-full table-fixed border-collapse text-sm leading-[1.7]">
      {labeled && (
        <colgroup>
          <col className="w-[4.5em] sm:w-[5.5em]" />
          <col />
        </colgroup>
      )}
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-line first:border-t-0">
            {labeled && r.label ? (
              <>
                <th scope="row" className={`bg-panel2 px-2 py-2 text-left align-top font-bold [word-break:keep-all] sm:px-3 ${LABEL_TONE[r.label] ?? "text-ink"}`}>{r.label}</th>
                <td className="px-3 py-2 align-top text-ink-soft"><Inline md={r.md} /></td>
              </>
            ) : (
              <td colSpan={labeled ? 2 : 1} className="px-3 py-2 align-top text-ink-soft"><Inline md={r.md} /></td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ChangeLog({ intro, entries }: { intro: string; entries: LogEntry[] }) {
  return (
    <details data-jump-skip className="group/log mt-4 rounded-xl border border-line bg-panel">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-sm font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <T ko="기록 펼치기" en="Show history" />
        <span className="flex items-center gap-2 text-xs font-normal text-muted">
          <T ko={`${entries.length}건`} en={`${entries.length} entries`} />
          <ChevronDown size={16} className="-mr-[3.33px] transition-transform duration-150 group-open/log:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-line">
        {intro && <p className="m-0 px-4 pt-3 text-xs text-muted"><Inline md={intro} /></p>}
        <ul className="m-0 list-none px-4 pb-1 pt-2">
          {entries.map((e, i) => (
            <li key={i} className="-mt-px border-t border-line first:mt-0 first:border-t-0">
              <details className="group/entry">
                <summary
                  className="flex min-h-11 cursor-pointer list-none items-start gap-3 py-2.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
                >
                  <span className="w-11 flex-none pt-px font-mono text-xs leading-[1.7] text-muted">{e.date}</span>
                  <span className="min-w-0 flex-1 leading-[1.6] text-ink"><Inline md={e.title} /></span>
                  <ChevronDown size={16} className="-mr-[3.33px] mt-[3px] text-muted transition-transform duration-150 group-open/entry:rotate-180" />
                </summary>
                <div className="mb-3 overflow-hidden rounded-lg border border-line bg-bg">
                  <LogTable entry={e} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function Part({ md, images, figures, prefix, first }: { md: string; images: Record<string, DocImage[]>; figures: Record<string, DocImage>; prefix: string; first: boolean }) {
  const { marked, strips, log, tail } = useMemo(() => {
    const { body, log, tail } = splitLog(dropPointers(md));
    const w = withMarkers(body, images);
    return { marked: w.md, strips: w.strips, log, tail };
  }, [md, images]);
  const comps = mdComponents(strips, figures ?? {}, prefix, first);
  return (
    <div data-part className="contents">
      {/* 원문 속 HTML 주석(<!-- 값 표 시작 … -->)은 GitHub 화면처럼 그리지 않는다 — 원문에 다른 HTML 태그는 없다 */}
      <ReactMarkdown skipHtml remarkPlugins={REMARK} rehypePlugins={REHYPE} components={comps}>
        {marked}
      </ReactMarkdown>
      {log && (
        <>
          <ReactMarkdown skipHtml remarkPlugins={REMARK} components={comps}>{log.head}</ReactMarkdown>
          <ChangeLog intro={log.intro} entries={log.entries} />
        </>
      )}
      {tail.trim() && (
        <ReactMarkdown skipHtml remarkPlugins={REMARK} rehypePlugins={REHYPE} components={comps}>
          {tail}
        </ReactMarkdown>
      )}
    </div>
  );
}

function fmtDay(iso: string, en: boolean) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  return en ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${day}, ${y}` : `${y}년 ${m}월 ${day}일`;
}

export function DesignGuide({
  channel,
  initial,
  initialDoc,
  actions,
}: {
  channel: string;
  initial?: DesignDoc[];
  initialDoc?: string;
  actions?: ReactNode;
}) {
  const { lang } = useLang();
  const [docs, setDocs] = useState<DesignDoc[] | undefined>(initial);
  const [failed, setFailed] = useState(false);
  const [cur, setCur] = useState(initialDoc ?? initial?.[0]?.key ?? "principles");
  const ref = useRef<HTMLDivElement>(null);

  // 다른 탭에서 넘어와 이 칸이 처음 보일 때 받는다 (숨은 칸은 화면과 겹치지 않아 관찰자가 부르지 않는다)
  useEffect(() => {
    if (docs || !ref.current) return;
    const el = ref.current;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      fetch(`/api/design-docs/${encodeURIComponent(channel)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: DesignDoc[]) => setDocs(d))
        .catch(() => setFailed(true));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [docs, channel]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("doc");
    if (q) setCur(q);
  }, []);

  const pick = (k: string) => {
    setCur(k);
    const u = new URL(window.location.href);
    if (k === docs?.[0]?.key) u.searchParams.delete("doc");
    else u.searchParams.set("doc", k);
    window.history.replaceState(window.history.state, "", u);
  };

  const doc = docs?.find((d) => d.key === cur) ?? docs?.[0];
  const en = lang === "en";
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  // 레이어에는 원본을 띄우고, 원본을 받는 동안은 화면에 쓰던 큰 사본을 먼저 보인다
  const openImage = useMemo(
    () => (im: DocImage, label: string) => setMedia({ kind: "image", fit: "screen", src: imgSrc(im), preview: `${imgSrc(im)}&w=${FIGURE_WIDTHS[1]}`, label }),
    [],
  );

  return (
    // 문서 안의 무엇이든 칸 오른쪽 밖으로 나가 페이지를 옆으로 넓히지 않게 자른다 — 폰에서 위아래로 밀 때 화면이 좌우로 흔들렸다 (12/21).
    // clip은 스크롤 칸을 만들지 않아 안쪽 sticky·fixed(표 머리 복제본)는 그대로 움직인다
    <div ref={ref} className="flex min-h-[200px] flex-1 flex-col [overflow-x:clip]">
      {!docs && !failed && <p className="m-0 text-sm text-muted"><T ko="문서를 불러오는 중" en="Loading" /></p>}
      {failed && <AlertNote className="text-muted"><T ko="문서를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요." en="Couldn't load the documents. Try again shortly." /></AlertNote>}
      {docs && doc && (
        <>
          <SubBar
            control={
              <div role="tablist" aria-label={en ? "Document" : "문서"} className={SEG_WRAP}>
                {docs.map((d) => (
                  <button key={d.key} role="tab" aria-selected={d.key === doc.key} onClick={() => pick(d.key)} className={segBtn(d.key === doc.key)}>
                    <T ko={d.ko} en={d.en} />
                  </button>
                ))}
              </div>
            }
            info={
              <>
                <span className="font-mono">v{doc.version}</span>
                {doc.updatedAt && <> · <T ko={`${fmtDay(doc.updatedAt, false)} 갱신`} en={`Updated ${fmtDay(doc.updatedAt, true)}`} /></>}
              </>
            }
            actions={actions}
          />
          {en && <p className="m-0 mt-3 text-xs text-muted">This document is in Korean.</p>}
          <OpenImage.Provider value={openImage}>
            <article lang="ko" className="post-body mt-6 flex flex-col [overflow-wrap:anywhere]">
              {doc.parts.map((p, i) => (
                <Part key={p.file} md={p.md} images={p.images} figures={p.figures} prefix={`${doc.key}-${i}`} first={i === 0} />
              ))}
            </article>
          </OpenImage.Provider>
        </>
      )}
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
  );
}
