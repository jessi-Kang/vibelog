/**
 * 방문 행동 기록 표 (12/19) — 서버에서만 쓴다. 댓글과 같은 Neon DB에 표 하나(events)를 더한다.
 *
 * 줄마다 방문 번호(sid, 탭을 닫으면 사라지는 무작위 값)·이벤트 이름·주소·값(jsonb)과 시각만 둔다.
 * IP·브라우저 정보·쿠키·메일은 두지 않는다. 13개월이 지난 줄은 받는 라우트가 가끔 지운다.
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
}

async function table() {
  ready ??= migrate().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return db();
}

export async function insertEvents(rows: EventRow[]): Promise<void> {
  if (!rows.length) return;
  const s = await table();
  await s`insert into events ${s(
    rows.map((r) => ({ sid: r.sid, name: r.name, path: r.path, at: r.at, props: s.json(r.props as never) })),
    "sid",
    "name",
    "path",
    "at",
    "props",
  )}`;
}

/** 13개월 지난 기록 지우기 */
export async function pruneEvents(): Promise<void> {
  const s = await table();
  await s`delete from events where at < now() - interval '13 months'`;
}
