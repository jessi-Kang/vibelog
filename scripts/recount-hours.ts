/**
 * 홈 잔디의 지난 커밋 수를 처음부터 다시 센다 (2027-01-02, .github/workflows/recount-hours.yml, 비용 없음).
 *
 * 밤 실행은 최근 2주만 세므로, 그보다 앞 날짜가 적게 저장되면 저절로 고쳐지지 않는다. 숨긴 프로젝트의 커밋도
 * 세지만 Actions 로그가 공개라 레포 이름은 적지 않는다.
 */
import { getCommitTimes, getOwner, getVibelogJson, getWorkBranch, githubClient, listVibelogRepos } from "./collect";
import { writeCommitHours } from "./commit-hours-file";

/** 첫 커밋이 올라온 날 */
const SINCE = "2026-09-09T00:00:00+09:00";

async function main(): Promise<void> {
  const octokit = githubClient();
  const owner = await getOwner(octokit);
  const repos = await listVibelogRepos(octokit, owner);
  const times = await Promise.all(
    repos.map(async (r) => {
      if ((await getVibelogJson(octokit, owner, r.name))?.hide) return [];
      const base = r.default_branch ?? "main";
      const branch = await getWorkBranch(octokit, owner, r.name, base);
      return getCommitTimes(octokit, owner, r.name, SINCE, branch === base ? undefined : branch, 200);
    }),
  );
  console.log(`레포 ${repos.length}개를 읽었습니다`);
  writeCommitHours(times.flat());
}

main().catch((err) => {
  // 오류 문구에 숨긴 레포의 주소가 들어 있을 수 있다 — 상태 코드만 적는다
  console.error("다시 세기 실패:", (err as { status?: number }).status ?? "알 수 없는 오류");
  process.exit(1);
});
