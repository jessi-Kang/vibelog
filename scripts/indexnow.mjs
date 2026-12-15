/**
 * 배포가 끝나면 최근에 바뀐 주소를 IndexNow로 알린다 — Bing·네이버·Yandex 등이 같은 알림을 나눠 받는다.
 * Google은 IndexNow를 받지 않고 사이트맵을 읽는다 (Search Console에 제출해 둔 sitemap.xml).
 * 알림이 없으면 검색엔진이 사이트맵을 다시 읽을 때까지 며칠씩 새 글을 모른다.
 * 키는 공개값이다 — public/<키>.txt에 같은 값을 두어 이 사이트가 보낸 알림임을 증명한다.
 * indexnow.yml이 부른다. 의존 패키지 없이 node만으로 돈다 (npm ci를 하지 않으려고).
 */
const SITE = "https://vibelog.space";
const KEY = "bf85871e25d09343154de680df7d0307";
// 이 시간 안에 바뀐 주소만 보낸다 — 바뀌지 않은 주소를 거듭 보내면 검색엔진이 알림을 덜 믿는다
const WINDOW_MS = 48 * 3600 * 1000;

const xml = await (await fetch(`${SITE}/sitemap.xml`)).text();
const now = Date.now();
const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)]
  .map(([, u]) => ({ loc: u.match(/<loc>(.*?)<\/loc>/)?.[1], mod: u.match(/<lastmod>(.*?)<\/lastmod>/)?.[1] }))
  .filter((u) => u.loc?.startsWith(SITE) && u.mod && now - Date.parse(u.mod) < WINDOW_MS)
  .map((u) => u.loc);

if (!urls.length) {
  console.log("IndexNow: 최근 48시간에 바뀐 주소가 없어 보내지 않습니다");
  process.exit(0);
}
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: "vibelog.space", key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls.slice(0, 10000) }),
});
console.log(`IndexNow: 주소 ${urls.length}개 보냄 — 응답 ${res.status}`);
// 200·202는 받음. 그 밖은 실패로 남기되 배포에는 영향이 없다
if (res.status !== 200 && res.status !== 202) process.exit(1);
