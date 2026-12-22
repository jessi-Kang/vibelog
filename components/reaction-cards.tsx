/**
 * 채널로그 "반응" 섹션 아래 판정 카드 — 게시물마다 올린 뒤 7일 값과 같은 형식 앞 게시물의 중앙값,
 * 코드가 낸 판정(잘됨·비슷함·빗나감)을 그대로 보여 준다 (frontmatter reactions, scripts/channel-log.ts).
 * 글 모델의 문장은 위 본문에 있고, 여기 숫자는 모델을 거치지 않는다.
 * 같은 형식 게시물이 5개가 안 된 동안은 판정 없이 값만 보이고, 카드 아래 한 줄로 이유를 적는다.
 */
import { captionTitle } from "@/lib/caption-title";
import { PhraseText } from "./phrase-text";
import { InfoNote } from "./ui";
import type { ChannelReaction } from "@/lib/content";
import { metricLabel, METRIC_NAME, type ReactionMetric } from "@/lib/channel-insights";
import { fmtNum } from "@/lib/format";

const VERDICT = {
  good: { ko: "잘됨", en: "Did well", cls: "bg-accent-soft text-accent" },
  same: { ko: "비슷함", en: "About the same", cls: "bg-line-strong/70 text-ink-soft" },
  bad: { ko: "빗나감", en: "Missed", cls: "bg-warn-soft text-warn" },
} as const;

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function kstMd(iso: string): string {
  const t = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return Number.isNaN(t.getTime()) ? "" : t.toISOString().slice(0, 10);
}

export function fmtVal(m: Pick<ReactionMetric, "key">, v: number, en: boolean): string {
  const n = METRIC_NAME[m.key];
  const unit = en ? n.unitEn : n.unit;
  const num = Number.isInteger(v) ? fmtNum(v) : String(v);
  return `${num}${unit}`;
}

export function ReactionCards({ items, en }: { items: ChannelReaction[]; en: boolean }) {
  if (!items.length) return null;
  return (
    <ul className="m-0 mt-5 flex list-none flex-col gap-3 p-0">
      {items.map((r, i) => {
        const intent = en ? r.intentEn : r.intent;
        return (
        <li key={i} className="rounded-lg border border-line bg-panel p-3 md:p-5">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-mono tabular-nums text-muted">{kstMd(r.postedAt)}</span>
            <span className="text-muted">{r.platform === "youtube" ? (r.type === "reel" ? (en ? "Short" : "쇼츠") : en ? "Video" : "영상") : r.type === "reel" ? (en ? "Reel" : "릴스") : en ? "Photo" : "사진"}</span>
            <span className="min-w-0 font-bold text-ink [overflow-wrap:anywhere] [word-break:keep-all]">
              <PhraseText text={captionTitle((en && r.captionEn) || r.caption)} />
            </span>
          </p>
          {/* 영어판(intentEn)이 없는 지난 기록은 영어 화면에서 비운다 — 한국어를 그대로 내지 않는다 */}
          {intent && (
            <p className="m-0 mt-2 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
              <span className="mr-1.5 text-muted">{en ? "Tested" : "시험한 것"}</span>
              {intent}
            </p>
          )}
          <dl className="m-0 mt-3 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3">
            {r.metrics.map((m) => {
              const v = m.verdict ? VERDICT[m.verdict] : undefined;
              return (
                <div key={m.key} className="flex flex-col gap-1 bg-panel px-3 py-2.5">
                  <dt className="text-xs text-muted">{cap(metricLabel(m.key, r.type, en ? "en" : "ko", r.platform))}</dt>
                  <dd className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono text-lg font-bold tabular-nums text-ink">{fmtVal(m, m.value, en)}</span>
                    {v && <span className={`rounded-sm px-1.5 py-0.5 text-xs font-bold ${v.cls}`}>{en ? v.en : v.ko}</span>}
                  </dd>
                  {m.base !== undefined && (
                    <dd className="m-0 text-xs text-muted">
                      {en
                        ? `Median of last ${Math.min(r.baseCount, 10)}: ${fmtVal(m, m.base, en)}`
                        : `앞 ${Math.min(r.baseCount, 10)}개 중앙값 ${fmtVal(m, m.base, en)}`}
                    </dd>
                  )}
                </div>
              );
            })}
          </dl>
          {r.metrics.every((m) => !m.verdict) && (
            <InfoNote className="mt-3">
              {en ? `Compared from 5 posts of this format · now ${r.baseCount}` : `같은 형식 5개부터 비교 · 지금 ${r.baseCount}개`}
            </InfoNote>
          )}
        </li>
        );
      })}
    </ul>
  );
}
