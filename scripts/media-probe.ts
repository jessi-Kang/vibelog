/**
 * media-probe.ts — 채널 기록의 그림·영상 주소를 Actions에서 받아 보고 응답만 적는다 (비용 없음).
 *
 * 첫 채널 로그를 올릴 때 인스타그램 그림·영상 사본이 전부 실패했는데, copyMedia는 실패하면
 * 이유 없이 null만 돌려준다 (12/12). 받는 쪽(주소의 서버)이 막는지, 요청 머리글 때문인지 가르려고
 * 같은 주소를 기본 요청과 브라우저 머리글 요청으로 두 번 받아 상태·형식·크기를 찍는다.
 * 주소 자체는 로그에 적지 않는다 (서명이 든 주소다). 입력은 이벤트 파일의 urls (줄마다 하나).
 */
import fs from "node:fs";

const BROWSER = {
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  accept: "*/*",
};

async function probe(url: string, headers?: Record<string, string>): Promise<string> {
  try {
    const res = await fetch(url, { redirect: "follow", headers, signal: AbortSignal.timeout(30_000) });
    const body = Buffer.from(await res.arrayBuffer());
    return `${res.status} ${res.headers.get("content-type") ?? "-"} ${body.length}B${res.ok ? "" : ` · ${body.toString("utf8", 0, 120).replace(/\s+/g, " ")}`}`;
  } catch (err) {
    return `error ${(err as Error).name}: ${(err as Error).message.slice(0, 120)}`;
  }
}

async function main(): Promise<void> {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  const urls = String(event.inputs?.urls ?? "").split(/\s+/).filter((u) => u.startsWith("https://"));
  for (const [i, u] of urls.entries()) {
    const host = new URL(u).hostname;
    console.log(`#${i + 1} ${host}`);
    console.log(`  기본   ${await probe(u)}`);
    console.log(`  브라우저 ${await probe(u, BROWSER)}`);
  }
}

main();
