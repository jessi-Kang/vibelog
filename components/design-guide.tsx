"use client";
/**
 * 채널 "디자인 가이드" 탭 (12/20) — 콘텐츠를 만드는 레포의 디자인 원칙·디자인 시스템 문서를 고치지 않고 통째로 그린다
 * (lib/design-docs.ts). 문서는 탭 주소(/channels/<채널>/design)에서는 서버가 미리 넣어 주고, 다른 탭에서 넘어오면
 * 이 칸이 처음 보일 때 /api/design-docs/<채널>에서 받는다 — 문서가 130KB라 채널 페이지마다 실으면 무겁다.
 * 표는 칸 폭을 줄이지 않고 좁은 화면에서는 표만 가로로 밀어 본다.
 */
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { T, useLang } from "@/components/lang";
import { InfoIcon } from "@/components/ui";
import type { DesignDoc, DocImage } from "@/lib/design-docs";

const REMARK = [[remarkGfm, { singleTilde: false }]] as never;

const imgSrc = (im: DocImage) => `/api/design-docs/img?p=${encodeURIComponent(im.path)}${im.v !== "local" ? `&v=${im.v}` : ""}`;

function textOf(n: ReactNode): string {
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join("");
  if (n && typeof n === "object" && "props" in n) return textOf((n as { props: { children?: ReactNode } }).props.children);
  return "";
}

function Strip({ images, kind }: { images: DocImage[]; kind: "crop" | "wide" | "catalog" }) {
  const label = (im: DocImage) => im.name.replace(/\.(png|jpe?g)$/i, "");
  if (kind === "wide")
    // 가로 영상 장면(16:9) — 한 줄로 두고 옆으로 밀어 본다
    return (
      <div className="-mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-2" role="list">
        {images.map((im) => (
          <a key={im.path} role="listitem" href={imgSrc(im)} target="_blank" rel="noopener" className="flex flex-none flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgSrc(im)} alt={label(im)} loading="lazy" decoding="async" className="aspect-video w-[260px] rounded-md border border-line bg-panel2 object-cover md:w-[320px]" />
            <span className="text-xs text-muted">{label(im)}</span>
          </a>
        ))}
      </div>
    );
  // 릴스 부품 그림 — 부품마다 잘라 낸 그림이라 크기가 제각각이다. 늘리지 않고 원래 비율 그대로 판에 담는다
  return (
    <div className="mt-4 flex flex-wrap items-start gap-3" role="list">
      {images.map((im) => (
        <a
          key={im.path}
          role="listitem"
          href={imgSrc(im)}
          target="_blank"
          rel="noopener"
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
        </a>
      ))}
    </div>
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
 * 표 — 넓은 표는 칸 안에서 가로로만 민다. 첫 칸(번호·묶음)은 왼쪽에 붙고(sticky), 머리글은 표를 내려 읽는 동안
 * 사이트 머리글 바로 아래에 같은 머리글 사본을 띄워 붙여 둔다. 가로로 미는 칸 안에서는 sticky top이 페이지 스크롤을
 * 따라가지 못해서, 표 높이를 묶고 표 안에서 세로로 밀게 했더니 페이지 안에 스크롤이 또 생겼다.
 * 사본은 원래 머리글을 복제하고 칸 폭을 원래 칸에 맞추며, 가로 위치는 원래 표의 가로 스크롤을 따른다.
 */
function DocTable({ children }: { children?: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = wrapRef.current;
    const float = floatRef.current;
    const table = wrap?.querySelector("table");
    const head = table?.querySelector("thead");
    if (!wrap || !float || !table || !head) return;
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
      const on = table.offsetParent !== null && t.top < top && t.bottom > top + h;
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
      wrap.removeEventListener("scroll", place);
    };
  }, []);
  return (
    <>
      <div ref={wrapRef} className="mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm leading-[1.6]">{children}</table>
      </div>
      <div ref={floatRef} aria-hidden className="fixed z-20 hidden shadow-[0_6px_12px_rgba(5,8,12,0.5)]">
        <div className="overflow-hidden" />
      </div>
    </>
  );
}

function mdComponents(strips: DocImage[][], prefix: string): Components {
  const hid = (c: ReactNode) => slug(prefix, c);
  return {
    h1: ({ children }) => <h2 id={hid(children)} className="m-0 mt-10 scroll-mt-24 border-t border-line pt-8 text-xl font-bold text-ink first:mt-0 first:border-0 first:pt-0 lg:text-2xl">{children}</h2>,
    h2: ({ children }) => <h2 id={hid(children)} className="m-0 mt-8 scroll-mt-24 text-lg font-bold text-ink">{children}</h2>,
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
    ul: ({ children }) => <ul className="m-0 mt-3 flex list-disc flex-col gap-1.5 pl-5 text-md leading-[1.7] text-ink-soft marker:text-muted">{children}</ul>,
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
    img: () => null,
    code: ({ children }) => <code className="rounded-sm bg-panel2 px-1 py-px font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]">{children}</code>,
    pre: ({ children }) => <pre className="m-0 mt-3 overflow-x-auto rounded-lg border border-line bg-bg p-3 text-sm">{children}</pre>,
    blockquote: ({ children }) => <blockquote className="m-0 mt-3 border-l-2 border-line-strong pl-4">{children}</blockquote>,
    hr: () => <hr className="my-6 border-line" />,
    table: ({ children }) => <DocTable>{children}</DocTable>,
    th: ({ children }) => <th className="border-b border-r border-line bg-panel2 px-3 py-2 text-center align-middle font-bold text-ink first:sticky first:left-0 first:z-[2] last:border-r-0">{children}</th>,
    td: ({ children }) => <td className="min-w-[7em] border-r border-t border-line px-3 py-2 align-top text-ink-soft first:sticky first:left-0 first:z-[1] first:bg-bg last:border-r-0 [tr:first-child>&]:border-t-0">{children}</td>,
  } as Components;
}

function Part({ md, images, prefix }: { md: string; images: Record<string, DocImage[]>; prefix: string }) {
  const { md: marked, strips } = useMemo(() => withMarkers(md, images), [md, images]);
  return (
    // 원문 속 HTML 주석(<!-- 값 표 시작 … -->)은 GitHub 화면처럼 그리지 않는다 — 원문에 다른 HTML 태그는 없다
    <ReactMarkdown skipHtml remarkPlugins={REMARK} components={mdComponents(strips, prefix)}>
      {marked}
    </ReactMarkdown>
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

  return (
    <div ref={ref} className="flex min-h-[200px] flex-1 flex-col">
      {!docs && !failed && <p className="m-0 text-sm text-muted"><T ko="문서를 불러오는 중" en="Loading" /></p>}
      {failed && <p className="m-0 text-sm text-muted"><T ko="문서를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요." en="Couldn't load the documents. Try again shortly." /></p>}
      {docs && doc && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div role="tablist" aria-label={en ? "Document" : "문서"} className="inline-flex rounded-lg border border-line p-1">
              {docs.map((d) => (
                <button
                  key={d.key}
                  role="tab"
                  aria-selected={d.key === doc.key}
                  onClick={() => pick(d.key)}
                  className={`min-h-[36px] rounded-md px-3.5 text-sm font-bold transition-colors ${d.key === doc.key ? "bg-panel2 text-ink" : "text-muted hover:text-ink"}`}
                >
                  <T ko={d.ko} en={d.en} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <p className="m-0 flex items-center gap-1.5 text-xs text-muted">
                <InfoIcon size={14} />
                <span>
                  <span className="font-mono">v{doc.version}</span>
                  {doc.updatedAt && <> · <T ko={`${fmtDay(doc.updatedAt, false)} 갱신`} en={`Updated ${fmtDay(doc.updatedAt, true)}`} /></>}
                </span>
              </p>
              {actions}
            </div>
          </div>
          {en && <p className="m-0 mt-3 text-xs text-muted">This document is in Korean.</p>}
          <article lang="ko" className="post-body mt-6 flex flex-col">
            {doc.parts.map((p, i) => (
              <Part key={p.file} md={p.md} images={p.images} prefix={`${doc.key}-${i}`} />
            ))}
          </article>
        </>
      )}
    </div>
  );
}
