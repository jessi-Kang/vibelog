/**
 * insights-probe.ts — 인스타 성과 값(인사이트)을 Meta Graph API로 한 번 읽어 본다. 저장·발행하지 않는다.
 *
 * 채널로그에 성과 탭을 붙이기 전에, 지금 토큰으로 어떤 값이 실제로 나오고 어떤 값이 거절되는지
 * 확인하려고 만들었다 (12/12). Zapier 연결은 인사이트 권한이 없어 좋아요·댓글 수만 읽혔다.
 *
 * 토큰은 GitHub 비밀값 IG_ACCESS_TOKEN(비즈니스 포트폴리오의 시스템 사용자 토큰)이다. 시스템
 * 사용자에게 할당된 페이지를 따라 연결된 인스타 계정을 모두 찾으므로, 채널을 늘려도 이 파일과
 * 토큰은 그대로다.
 *
 * Actions 로그는 공개다. 그래서 읽은 값은 실행 입력으로 받은 공개 키로 암호화해서만 찍는다
 * (AES-256-GCM 본문 + RSA-OAEP로 감싼 키). 평문으로는 성공·실패 개수만 남긴다.
 */
import crypto from "node:crypto";
import fs from "node:fs";

const GRAPH = "https://graph.facebook.com/v27.0";
const token = process.env.IG_ACCESS_TOKEN ?? "";

type Json = Record<string, unknown>;
let ok = 0;
let failed = 0;

async function get(path: string, params: Record<string, string> = {}): Promise<{ data?: Json; error?: Json }> {
  const url = `${GRAPH}/${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || body.error) {
    failed++;
    return { error: (body.error as Json) ?? { status: res.status } };
  }
  ok++;
  return { data: body };
}

// 지표를 한꺼번에 물으면 하나만 거절돼도 전부 실패한다. 묶음이 실패하면 하나씩 다시 물어
// 어떤 지표가 거절되는지 남긴다.
async function insights(id: string, metrics: string[], extra: Record<string, string> = {}): Promise<Json> {
  const all = await get(`${id}/insights`, { metric: metrics.join(","), ...extra });
  if (all.data) return { batch: all.data };
  const each: Json = { batchError: all.error };
  for (const m of metrics) each[m] = await get(`${id}/insights`, { metric: m, ...extra });
  return each;
}

const REELS = [
  "views", "reach", "saved", "shares", "likes", "comments", "total_interactions",
  "ig_reels_avg_watch_time", "ig_reels_video_view_total_time", "reels_skip_rate",
];
const FEED = [
  "views", "reach", "saved", "shares", "likes", "comments", "total_interactions",
  "follows", "profile_visits", "profile_activity",
];

async function account(ig: Json): Promise<Json> {
  const id = String(ig.id);
  const out: Json = { profile: ig };
  const day = 86400;
  const now = Math.floor(Date.now() / 1000);
  out.total7d = await insights(id, [
    "reach", "views", "accounts_engaged", "total_interactions", "likes", "comments", "saves", "shares",
    "profile_links_taps", "follows_and_unfollows",
  ], { period: "day", metric_type: "total_value", since: String(now - 7 * day), until: String(now) });
  out.followerSeries = await get(`${id}/insights`, {
    metric: "follower_count", period: "day", since: String(now - 29 * day), until: String(now),
  });
  out.reachSeries = await get(`${id}/insights`, {
    metric: "reach", period: "day", since: String(now - 29 * day), until: String(now),
  });
  for (const b of ["country", "age", "gender", "city"]) {
    out[`followers_${b}`] = await get(`${id}/insights`, {
      metric: "follower_demographics", period: "lifetime", metric_type: "total_value", breakdown: b,
    });
  }
  const media = await get(`${id}/media`, {
    fields: "id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink",
    limit: "25",
  });
  out.mediaError = media.error;
  const list = ((media.data?.data as Json[]) ?? []);
  out.media = [];
  for (const m of list) {
    const reels = m.media_product_type === "REELS";
    (out.media as Json[]).push({ ...m, insights: await insights(String(m.id), reels ? REELS : FEED) });
  }
  return out;
}

function encrypt(plain: string, publicPem: string): string {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const wrapped = crypto.publicEncrypt(
    { key: publicPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key,
  );
  return JSON.stringify({
    k: wrapped.toString("base64"), iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"), d: body.toString("base64"),
  });
}

function publicKey(): string {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  return Buffer.from(String(event.inputs?.pubkey ?? ""), "base64").toString("utf8");
}

async function main(): Promise<void> {
  if (!token) throw new Error("IG_ACCESS_TOKEN이 없습니다");
  const pem = publicKey();
  if (!pem.includes("PUBLIC KEY")) throw new Error("공개 키 입력이 PEM이 아닙니다");

  const result: Json = { at: new Date().toISOString() };
  result.permissions = await get("me/permissions");
  const pages = await get("me/accounts", {
    fields: "name,instagram_business_account{id,username,followers_count,follows_count,media_count}",
  });
  result.pagesError = pages.error;
  const igs = ((pages.data?.data as Json[]) ?? [])
    .map((p) => p.instagram_business_account as Json | undefined)
    .filter((x): x is Json => !!x);
  result.accounts = [];
  for (const ig of igs) (result.accounts as Json[]).push(await account(ig));

  const sealed = encrypt(JSON.stringify(result), pem);
  console.log(`인스타 계정 ${igs.length}개 · 요청 성공 ${ok} · 실패 ${failed}`);
  console.log("----- BEGIN SEALED -----");
  for (let i = 0; i < sealed.length; i += 4000) console.log(sealed.slice(i, i + 4000));
  console.log("----- END SEALED -----");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
