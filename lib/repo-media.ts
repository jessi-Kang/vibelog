/**
 * 작업 기록 캡처를 비공개 레포에서 받는다 (12/21). 서버·밤 실행 전용 — 토큰(GH_PAT)을 쓴다.
 *
 * 작업 기록의 고치기 전·후 캡처는 보낼 때 공개 주소가 있어야 사본을 뜰 수 있었다. 그래서 드라이브에 올려 보내는
 * 동안만 링크를 공개하고 뒤에 공개를 풀었는데, 공개를 푸는 길이 횟수 한도가 있는 자동화 하나뿐이라 한도에 걸리면
 * 기록을 보내지 못하고 기다렸다(12/20 3건). 콘텐츠를 만드는 쪽은 이미 템플릿 레포에 커밋하므로, 캡처도 그 레포의
 * `worklog/` 폴더에 커밋하고 그 파일 주소를 `images`에 넣는다. 받는 쪽은 그 주소만 토큰으로 읽어 사본을 뜬다.
 *
 * 받는 주소는 content/channel-repos.json에 적은 레포의 `worklog/` 아래 그림 파일뿐이다. 다른 레포·다른 폴더는
 * 토큰으로 열지 않는다 — 받기 키를 다른 사람이 알게 되어도 이 라우트로 비공개 레포의 다른 파일을 꺼낼 수 없다.
 *
 * 받는 꼴
 * - `https://github.com/<주인>/<레포>/blob/<브랜치·커밋>/worklog/<파일>`
 * - `https://raw.githubusercontent.com/<주인>/<레포>/<브랜치·커밋>/worklog/<파일>`
 */
import repos from "../content/channel-repos.json";

export const WORKLOG_DIR = "worklog/";
const OWNER = "jessi-kang";
const IMAGE_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export interface RepoMedia {
  repo: string;
  ref: string;
  path: string;
  type: string;
}

const ALLOWED = new Set((repos as { repo: string }[]).map((r) => r.repo.toLowerCase()));

/** 레포 캡처 주소면 레포·브랜치·경로, 아니면 undefined */
export function repoMedia(src: string): RepoMedia | undefined {
  let u: URL;
  try {
    u = new URL(src);
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" || u.search || u.hash) return undefined;
  const parts = u.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return "";
    }
  });
  let owner: string | undefined, repo: string | undefined, ref: string | undefined, rest: string[];
  if (u.hostname === "github.com" && parts[2] === "blob") [owner, repo, , ref, ...rest] = parts;
  else if (u.hostname === "raw.githubusercontent.com") [owner, repo, ref, ...rest] = parts;
  else return undefined;
  if (!owner || !repo || !ref || owner.toLowerCase() !== OWNER || !ALLOWED.has(repo.toLowerCase())) return undefined;
  if (!/^[\w.-]{1,100}$/.test(ref) || rest.some((p) => !p || p === "." || p === "..")) return undefined;
  const path = rest.join("/");
  if (!path.startsWith(WORKLOG_DIR) || path.length > 300) return undefined;
  const type = IMAGE_EXT[path.split(".").pop()?.toLowerCase() ?? ""];
  if (!type) return undefined;
  return { repo, ref, path, type };
}

/** 레포 캡처를 토큰으로 받는다 — 형식은 파일 확장자로 정한다(GitHub는 octet-stream으로 준다) */
export async function fetchRepoMedia(m: RepoMedia, timeoutMs: number): Promise<Response> {
  const token = process.env.GH_PAT || process.env.GITHUB_TOKEN;
  if (!token) return new Response(null, { status: 401 });
  const enc = m.path.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${m.repo}/contents/${enc}?ref=${encodeURIComponent(m.ref)}`, {
    headers: { accept: "application/vnd.github.raw", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok || !res.body) return res;
  return new Response(res.body, { status: 200, headers: { "content-type": m.type, ...(res.headers.get("content-length") ? { "content-length": res.headers.get("content-length")! } : {}) } });
}
