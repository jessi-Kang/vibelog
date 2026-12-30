/**
 * 방문 행동 기록 표 (12/19) — 서버에서만 쓴다. 댓글과 같은 Neon DB에 표 하나(events)를 더한다.
 *
 * 줄마다 방문 번호(sid, 탭을 닫으면 사라지는 무작위 값)·이벤트 이름·주소·값(jsonb)과 시각만 둔다.
 * IP·브라우저 정보·쿠키·메일은 두지 않는다. 13개월이 지난 줄은 받는 라우트가 가끔 지운다.
 *
 * 만든 사람의 방문은 `event_skip`에 방문 번호를 적어 뺀다 (12/30). 줄을 지우지 않으므로 잘못 뺀 방문은 되돌릴 수
 * 있다. 집계는 `events`가 아니라 그 방문을 뺀 `counted_events`를 읽는다.
 */
import { db } from "@/lib/db";

export type EventRow = { sid: string; name: string; path: string; at: Date; props: Record<string, unknown> };

let ready: Promise<void> | null = null;

async function migrate(): Promise<void> {
  const s = await db();
  await s`
    create table if not exists events (
      id bigserial primary key,
      at timestamptz not null default now(),
      sid text not null,
      name text not null,
      path text not null,
      props jsonb not null default '{}'::jsonb
    )`;
  await s`create index if not exists events_at on events(at)`;
  await s`create index if not exists events_name_at on events(name, at)`;
  await s`create index if not exists events_sid on events(sid, at)`;
  await s`
    create table if not exists event_skip (
      sid text primary key,
      at timestamptz not null default now()
    )`;
  await s`
    create or replace view counted_events as
    select e.id, e.at, e.sid, e.name, e.path, e.props from events e
    where not exists (select 1 from event_skip k where k.sid = e.sid)`;
}

/** 표를 갖춘 DB — 집계(lib/stats.ts)도 이것으로 연다 */
export async function trackDb() {
  ready ??= migrate().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return db();
}

export async function insertEvents(rows: EventRow[]): Promise<void> {
  if (!rows.length) return;
  const s = await trackDb();
  await s`insert into events ${s(
    rows.map((r) => ({ sid: r.sid, name: r.name, path: r.path, at: r.at, props: s.json(r.props as never) })),
    "sid",
    "name",
    "path",
    "at",
    "props",
  )}`;
}

/** 이 방문을 집계에서 뺀다 — 앞서 쌓인 줄까지 같이 빠진다 */
export async function skipVisit(sid: string): Promise<void> {
  const s = await trackDb();
  await s`insert into event_skip ${s({ sid })} on conflict (sid) do nothing`;
}

/** 13개월 지난 기록 지우기 */
export async function pruneEvents(): Promise<void> {
  const s = await trackDb();
  await s`delete from events where at < now() - interval '13 months'`;
  await s`delete from event_skip where at < now() - interval '14 months'`;
}
