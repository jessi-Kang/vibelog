# 바이브 로그 (Vibelog) — Claude Code 개발 시작 준비

컨셉은 `docs/01-concept.md` 참고. 이 문서는 코딩을 시작하기 전에 갖춰 둘 것의 체크리스트.
(2026-09-09 개정: 데브로그 수집을 로컬 훅 푸시 → **GitHub 레포 pull 방식**으로 변경)

## 0. 동작 원리 한 장

```
[각 프로젝트 레포]  ← 별도 Claude Code 세션에서 평소처럼 코딩 + push
  ├─ 커밋 메시지 / PR 본문
  ├─ README, description, homepage(배포 URL), language
  ├─ (선택) devlog/*.md   ← 전역 Stop 훅이 세션 요약을 레포 안에 남김
  └─ (선택) vibelog.json  ← 카드 정보 덮어쓰기용

[vibelog GitHub Action]  ← 밤 23:00 KST 자동 (백업 23:45·01:00·03:00) + workflow_dispatch 수동
  1. GitHub API: topic `vibelog` 달린 내 레포 전부 조회
  2. 레포별 체크포인트(state.json) 이후의 커밋·PR·devlog 파일 수집
  3. 활동 있는 레포만 Claude API → 데브로그 생성 (KR 원본 + EN)
  4. content/devlog/<repo>/<date>.md 저장, content/projects.json 갱신, state.json 갱신
  5. 쇼츠 생성 (대본 → 음성 → 화면 녹화 → Remotion 렌더 → Blob 업로드)
  6. 커밋 → Vercel 자동 배포

[이 Cowork 채팅]  ← 기획·설계만. 파이프라인에 관여하지 않음.
```

새 프로젝트 등록 = 레포에 topic `vibelog` 하나 달기. 그 외에 할 일 없음.

## 1. 계정 · 키

1단계(블로그)에 당장 필요한 것:

- GitHub 레포 `vibelog` (public 추천 — 도그푸딩 콘텐츠)
- Vercel 계정 + GitHub 연동
- 레포 Secrets:
  - `ANTHROPIC_API_KEY` — 데브로그 생성
  - `GH_PAT` — fine-grained PAT (Contents: read, Metadata: read, 대상: 모든 내 레포). private 프로젝트 레포까지 읽으려면 필수. public만이면 생략 가능하나 rate limit 때문에 권장.
  - `TYPESAFE_API_KEY` — 발행 전 안전 검사(Jev). 없으면 모양 규칙만으로 검사한다.
- Vercel Web Analytics — 대시보드에서 켠다 (10/9부터 켜짐). 코드는 `app/layout.tsx`의 `<Analytics />`.

2단계 이후 (지금은 안 해도 됨):

- ElevenLabs: 보이스 클론 **완료** → `ELEVENLABS_VOICE_ID=pwjMkbtUbj1hBa0RkN5N` (설정값은 docs/03-shorts-spec.md)
- 텔레그램: BotFather로 봇 생성 → 토큰 + 내 chat_id
- YouTube: Google Cloud 프로젝트 → YouTube Data API v3 → OAuth 클라이언트 → refresh token 1회
- Instagram: 비즈니스/크리에이터 전환 → Facebook 페이지 연결 → Meta 개발자 앱 → 장기 토큰
- Neon: 승인 큐·게시 이력 DB (이미 연결됨 — 10/11 댓글을 붙이며 Vercel Storage로 `DATABASE_URL`을 넣었다)

댓글(Google 로그인·알림 메일·AI 답글 초안)에 드는 Vercel 환경변수와 비밀값/설정값 구분은 CLAUDE.md의 "댓글" 항목에 한곳으로 모아 두었다.

## 2. vibelog 레포 구조

```
vibelog/
├─ CLAUDE.md                     # 작업 규칙 (세션 시작 전 필독)
├─ app/                          # Next.js App Router
│   ├─ page.tsx                  #   프로젝트 카드 그리드
│   ├─ projects/[slug]/          #   프로젝트 상세 + 데브로그 타임라인
│   ├─ log/                      #   전체 피드 + 글 상세
│   ├─ shorts/                   #   쇼츠 그리드
│   ├─ offline/                  #   연결 없음 화면 (서비스 워커가 꺼낸다)
│   ├─ manifest.ts · icon.svg    #   PWA — 설치하면 주소창 없는 앱 창
│   └─ sitemap.ts · robots.ts · feed.xml/
├─ components/                   # UI. 다크 기본, 모바일은 하단 탭바
├─ lib/                          # content 로더 · 포맷 · SITE_URL
│                                #   · commit-hours.ts (홈 통계·잔디 셈, 최근 7일 판정 activeThisWeek)
│                                #   · public-homepage.ts (사이트 주소는 live일 때만 화면에)
│                                #   · md-links.ts (글 본문 링크는 이 사이트·GitHub만, 본문 그림은 안 그림)
│                                #   · ld-json.ts (<script>에 넣는 JSON은 여기를 거친다)
├─ public/sw.js                  # 서비스 워커 (없으면 안드로이드가 앱 대신 바로가기를 만든다)
├─ content/                      # 파이프라인 산출물 — 손으로 고치지 않는다
│   ├─ projects.json             #   레포 메타 기반 카드
│   ├─ devlog/<repo>/<date>.md   #   frontmatter manual: true면 보호
│   ├─ devlog/<repo>/<date>.figures.json  #   글 삽화 — 검증 통과한 노드 트리 (SVG 문자열 아님)
│   ├─ shorts/<repo>/<date>.*    #   대본 · 타이밍 · 화면 구간 (mp4는 Vercel Blob)
│   ├─ commit-hours.json         #   홈 잔디 재료 (시각별 커밋 수)
│   ├─ run.json                  #   마지막 실행 기록 — 홈의 "지난 실행"
│   └─ state.json                #   레포별 마지막 처리 SHA · 시각 · 날짜 버킷
├─ scripts/
│   ├─ collect.ts                # GitHub API → 레포별 활동 수집 (Octokit)
│   ├─ generate.ts               # 수집 결과 → 데브로그 MDX (KR/EN) + 처음 읽는 사람의 읽기 검사
│   ├─ korean-style.ts · check-korean.ts  # 어색한 한국어 표현 목록과 그 검사기 (문서·커밋·실행 기록 문구)
│   ├─ readability.ts            # 처음 보는 사람 역할의 검사 모델 호출 (글·대본이 같이 씀)
│   ├─ homepage.ts               # live 전 주소는 공개 파일에 안 남기고 녹화 때만 찾는다
│   ├─ safety.ts                 # 발행 전 안전 검사 (Jev + 모양 규칙) — jev-*-trial.ts가 그 시험 기록
│   ├─ commit-rule.ts · check-commit.ts  # 커밋 규칙을 코드로 — 밤 수집과 .githooks/commit-msg가 같이 씀
│   ├─ devlog-preview.ts         # 지난 글을 지금 지시문으로 다시 써서 나란히 보기 (발행 안 함, `preview` 입력)
│   ├─ run.ts --rewrite          # 재료가 빠진 지난 글을 그날 커밋 전부로 다시 쓰기 (발행함, `rewrite` 입력 — 쇼츠는 대본부터)
│   ├─ figures.ts · figure-types.ts  # 글 삽화 생성·검증 (허용 목록 파서) · check-figures.ts 검사기
│   ├─ figures-backfill.ts        # 지난 글에 삽화만 붙인다 (Run workflow `figures` 입력)
│   ├─ script.ts                 # 데브로그 → 쇼츠 대본 (템플릿·다이어그램 선택)
│   ├─ audio.ts                  # TTS + 발음 교정 + 단어 타이밍
│   ├─ record.ts                 # 배포 사이트 화면 녹화 (문장↔화면 매칭)
│   ├─ render.ts · mux.ts        # Remotion 렌더 + 오디오 믹스
│   ├─ shorts.ts · poster.ts     # 쇼츠 전체 / 썸네일만 재생성 진입점
│   └─ run.ts                    # 전체 실행 (collect → generate → shorts → 커밋)
├─ video/src/                    # Remotion 컴포넌트 — 템플릿 3종 · 테마 5종
│                                #   · 다이어그램 5종 · 모티프 22종
│                                #   (+ 검수용 MotifSheet · DiagramSheet)
└─ .github/workflows/
    ├─ devlog.yml                # 밤 발행 (23:00 + 백업 23:45·01:00·03:00) + workflow_dispatch
    ├─ projects.yml              # 1시간마다 새 프로젝트 인식만
    └─ deploy-guard.yml          # Vercel 웹훅 누락 자가 복구
```

### 글 날짜는 "그 밤"이다

날짜 버킷은 실행 시각의 벽시계 KST 날짜가 **아니라** 거기서 6시간을 뺀 날이다
(`publishDateKST`). GitHub cron이 제때 안 돌기 때문이다 — 회차를 통째로
건너뛰거나(2026-09-11 23:00) 3시간 넘게 밀려서 돈다(예정 14:00 UTC → 실행 17:27).
벽시계로 잡으면 23:00 회차가 자정을 넘겨 돌 때 그날 글이 다음 날짜로 찍힌다
(실제로 9/11 글이 02:52에 발행돼 그날 낮 작업이 통째로 빠졌다).
경계는 KST 06:00 — 03:00까지 밀린 회차도 같은 날 글로 들어가고, 낮에 수동으로
돌리면 그날 날짜 그대로다. 먼저 돈 회차가 발행을 끝내면 뒤 회차는
`SCHEDULE_GUARD`가 바로 종료해 이중 발행·TTS 중복 비용이 없다.

가드는 **날짜 버킷이 아니라 마지막 발행으로부터의 시간 간격**으로 본다
(12시간). 날짜로 보던 때 그 틈으로 한 회차가 빠져나갔다 — 2026-09-15 실측:
03:00 예정 백업이 3시간 6분 밀려 06:06에 떴고, 경계가 06:00이라 "9/15 밤"
회차로 계산됐다. 일곱 시간 전에 끝난 9/14 밤 발행은 날짜가 달라 가드에 안
걸렸고, 새벽 여섯 시에 커밋 하나짜리 9/15 글과 영상이 그대로 나갔다. 밤
회차는 24시간 간격이므로, 12시간 안에 발행 기록이 있으면 경계가 어느 쪽으로
갈렸든 같은 밤의 중복이다.

## 3. 각 프로젝트 레포 쪽 규약 (최소)

- topic `vibelog` (필수)
- description 채우기 (카드에 그대로 씀)
- homepage(About Website)는 **안 채워도 된다** — 자동 감지 순서:
  ① About Website (채우면 언제나 우선 — 커스텀 도메인 의도용)
  ② Vercel API — 시크릿 `VERCEL_TOKEN`(+`VERCEL_TEAM_ID`)이 있으면, GitHub 연결이
  걸린 Vercel 프로젝트의 고정 production 도메인을 읽는다. **CLI로 올린 배포까지
  잡히는 유일한 경로**라 이게 기본. 토큰 발급: vercel.com/account/settings/tokens
  ③ GitHub Deployments 기록 — Vercel git 연동 배포가 남기는 기록의 environment_url
  (배포별 해시 주소라 배포마다 바뀌는 게 흠, 토큰 없을 때의 폴백)
- (선택) `vibelog.json` — `{ "name": "...", "status": "live", "stack": ["Next.js"], "hide": false }`
- (선택) topic `vibelog-theme-<이름>` — 쇼츠 테마 (terminal 기본/blueprint/signal/paper/highlighter)
- (선택) topic `vibelog-hidden` — 공개 전까지 숨기기 (`lib/hidden-projects.ts`). 방문자에게는 이름 없는
  "미공개 프로젝트 A" 카드만 보이고(누를 수 없다) 글·쇼츠는 목록에서 빠진다. 잔디·커밋 수에는 들어가고,
  지난 실행 줄에는 별칭으로 나간다. 관리자가 Google로 로그인하면 전부 "숨김" 칩과 함께 보인다.
  숨긴 글·프로젝트 페이지는 `/private/p/<id>`·`/private/projects/<slug>`에 따로 있고, 방문자 화면에는
  그 주소로 가는 링크가 없다. 주소를 알고 직접 들어오면 볼 때마다 로그인을 확인해 관리자가 아니면
  404를 낸다 — "권한 없음"을 보이면 거기 무언가 숨어 있다는 사실이 드러난다. 글은 계속 쌓이고,
  topic을 떼면 1시간 안에 지난 글까지 공개된다. `vibelog.json`의 `"hide": true`는 이것과 다르다 —
  그 레포를 아예 수집하지 않는다 (카드도 잔디도 없다).
- (선택) `devlog/YYYY-MM-DD.md` — Stop 훅이 남기는 세션 요약

상태 자동 판정 (`scripts/run.ts` `autoStatus`, 10/17 — 시안 `docs/project-status-and-private.html`).
GitHub **Release 발행이 "다 만들었다"는 선언**이다. 배포 주소가 있다는 것만으로 preview를 붙이던
때는 아직 만드는 중인 프로젝트가 다 만든 것처럼 보였다.

| 상태 | 뜻 | 판정 |
|---|---|---|
| **live** | 다 만들고 공개 | Release 있음 + 자기 도메인 (`*.vercel.app`이 아닌 주소, `isVercelDefault`) |
| **preview** | 다 만들었지만 공개 전 | Release 있음 + 자기 도메인 없음 |
| **building** | 계속 만드는 중 | Release 없음 + 14일 안에 커밋 |
| **resting** | 만들다 멈춤 (쉬는 중) | Release 없음 + 14일 넘게 커밋 없음 |

live·preview는 다시 커밋이 쌓여도 그대로다. 옛 이름 paused는 resting으로 읽는다.
**사이트 주소는 live일 때만 화면에 건다** (`lib/public-homepage.ts` — 홈 카드 "열기"와
프로젝트 페이지). 공개 레포라 `projects.json`·쇼츠 JSON·쇼츠 마지막 장면의 주소 버튼에도
live 주소만 남긴다. live 전 주소는 커밋하지 않는 `.private/homepages.json`에 두고 녹화할 때만
읽는다 (`scripts/homepage.ts`, 10/11).
About Website는 주소 지정용일 뿐 상태와 무관 (주소만 채워도 live가 되던 사고의 교훈).
`vibelog.json`의 status가
있으면 언제나 그게 우선 — 예외적 강제 지정용 (vibelog 자신이 이걸로 live 고정).

### 커밋 메시지 규약 문구 (프로젝트 레포 CLAUDE.md에 복붙)

없어도 파이프라인은 돌지만, 글·쇼츠 품질이 커밋 메시지 품질을 그대로 따라간다.
새 프로젝트 레포의 CLAUDE.md에 아래 블록을 그대로 붙인다:

이 블록은 사이트의 `/about/rules` 페이지에도 그대로 나간다 (빌드할 때 이 문서에서 읽는다). 여기를 고치면 공개 페이지도 같이 바뀐다.

```markdown
## 커밋 규칙

이 레포의 커밋 메시지는 vibelog가 매일 밤 읽어 데브로그 글과 쇼츠 영상을
자동 생성하는 원료다. 커밋 메시지가 얇으면 글도 얇아진다.

- 한국어로 쓴다. 형식: `타입: 한 줄 요약` + 빈 줄 + 본문.
- 타입은 feat / fix / docs / chore / design / asset 중 하나. fix는 실제로
  깨졌던 것을 고쳤을 때만 쓴다 — 영상의 커밋 그래프가 타입별로 색을 입히고,
  fix 커밋은 글의 "삽질 포인트" 재료가 된다.
- 본문에 **"왜"**를 반드시 한 문장 이상 쓴다. 뭘 바꿨는지는 diff가 말해주니,
  왜 그렇게 했는지·뭘 시도하다 왜 버렸는지를 남긴다.
- 버그를 고친 커밋은 증상 → 원인 → 해결을 본문에 남긴다.
- 작업 단계가 끝날 때마다 커밋한다. 하루치를 한 커밋에 뭉치지 않는다.
- 제목 한 줄만 있고 본문이 없는 커밋은 글을 쓸 만한 커밋으로 치지 않는다.
  본문이 40자 이상인 커밋이 5개 이상 모여야 글이 나온다. 끝에 붙는
  `Co-Authored-By` 같은 서명 줄은 본문 글자로 세지 않는다.
- 커밋 메시지는 공개 블로그에 그대로 노출된다. 비밀 키·내부 URL·개인정보를
  쓰지 않는다.

## 대화 비공개 (필수)

레포가 공개든 비공개든, 커밋 메시지는 vibelog가 매일 밤 읽어 공개 글과 쇼츠로
그대로 발행한다. 이 규칙이 필요한 이유는 레포의 공개 여부가 아니라 이 발행
경로다. 운영자가 AI와의 대화에서 쓴 문장은 개인정보로 다룬다.

1. 운영자가 대화에서 쓴 문장을 레포 어디에도 옮기지 않는다. 커밋 메시지,
   코드 주석, 문서, 테스트 데이터, PR·이슈 본문 모두 해당한다. 따옴표가 없어도,
   일부만 따와도 마찬가지다. 커밋 메시지에 들어간 말은 그날 밤 글과 영상이 된다.
2. 누가 무엇을 말했다·요청했다·지적했다는 서술도 쓰지 않는다. 무엇이 왜
   문제였고 어떻게 바꿨는지를 제품과 코드의 사실로만 쓴다.
   - 승인 기록도 같다. 누가 고르고 붙이고 올렸는지가 아니라 상태로 적는다.
     "사용자가 선택한 표정" → "승인된 표정", "사용자 승인 대기" → "승인 대기",
     "사용자가 다시 올린 시트" → "승인된 시트". 상태 이름은 승인됨·채택됨·
     승인 대기·미승인 중에서 쓴다.
   - 예외: 제품을 쓰는 사람(게임 플레이어, 앱 사용자)을 뜻하는 "사용자"와,
     캐릭터 대사·화면 문구 안의 말은 제품 안의 글자라 그대로 둔다.
3. 따옴표는 화면 문구·데이터 값·코드 값처럼 제품 안의 글자에만 쓴다.
4. 다른 세션이나 다른 서비스에 넘기는 요청문에도 운영자의 문장을 옮기지
   않는다. 파일 경로와 줄 번호로 가리킨다.
5. 이미 들어간 것을 발견하면 위치 목록부터 보여 준다. 이력 재작성과 강제
   푸시는 운영자 확인을 받은 뒤에 한다. vibelog에 이미 발행된 글은 vibelog
   레포의 `content/`에서 따로 고친다.
6. 이 규칙은 커밋 메시지만이 아니라 레포 안의 모든 문서에 적용한다. 위반은
   AI와의 작업 결과를 옮긴 인수인계·핸드북 문서에서 가장 많이 나온다. 이
   블록을 처음 붙이거나 고칠 때는 기존 문서를 한 번 훑어 찾고, 찾은 것은
   5번대로 위치 목록부터 보여 준다. 찾는 명령(레포 맨 위에서):

       git grep -nE '사용자(가|의|와|는) ?(승인|선택|채택|첨부|업로드|지적|요청)|지적했|피드백|말했|라고 (했|하)'
       git grep -nE '[“"][^”"]{8,}[”"]' -- '*.md'

   둘째 줄은 큰따옴표 인용을 찾는다. 화면 문구·코드 값이면 그대로 둔다.
```

대화 비공개 블록은 커밋 규칙과 한 덩어리로 붙인다 — 레포가 비공개여도 커밋 메시지가 그대로
공개 글이 되는 구조라, 커밋 규칙만 있으면 "왜"를 쓰려다 대화 속 말을 옮겨 적게 된다 (10/15 vibelog에서
84곳이 나왔다). 커밋 단계에서 기계로 막고 싶으면 vibelog의 `scripts/quote-rule.ts`·
`scripts/check-quotes.ts`·`.githooks/pre-commit`을 옮겨 쓰면 된다 — 선택이다(프로젝트 레포에
훅을 요구하지 않는다). 복사용 페이지는 아티팩트 "대화 비공개 요청문"에 있다.

### 운영 노트 — Vercel이 푸시를 놓칠 때

Vercel의 GitHub 웹훅이 드물게 푸시를 놓쳐 배포가 아예 생성되지 않는 일이
있다 (2026-09-11 관측 — 단발 누락뿐 아니라, 연속 푸시 4개가 1시간 넘게
전부 누락되는 장기 중단도 있었다. 커밋은 브랜치에 있는데 배포 목록에 없음).
파이프라인 문제가 아니고, **다음 아무 커밋이나 푸시되면 밀린 변경까지
통째로 배포되어 자가 복구**된다 (밤 23:00 발행 커밋이 자연 복구 지점).
급하면 Vercel 대시보드에서 최신 배포의 Redeploy 한 번이면 된다.
판별법: 사이트가 낡았는데 `git log origin/<branch>` 헤드 커밋이 Vercel
배포 목록(githubCommitSha)에 없으면 웹훅 누락이다.
**자가 복구 워크플로를 붙였다** — `deploy-guard.yml`이 푸시 3분 뒤 Vercel API로
배포 존재를 확인하고, 없으면 배포를 직접 만든다.

### 시계는 Vercel Cron이 쥔다

GitHub 예약은 못 믿는다. 30분 주기인 `projects.yml`이 실제로는 4시간 간격으로
돌았고(2026-09-12 실측: 22:21 → 00:26 → 04:51 → 08:59 → 12:47 UTC),
`devlog.yml`의 23:00 KST 회차는 통째로 안 떴다. 백업 회차를 더 깔아도 같이
밀리므로 슬롯으로는 못 이긴다.

**잠깐 난 실패로 실행 전체를 죽이지 않는다.** GitHub가 커밋 목록 한 번에 500을 돌려준 것만으로
30분짜리 인식 실행이 실패하고 실패 메일이 왔다 (10/14). GitHub를 부르는 클라이언트는 한 곳
(`scripts/collect.ts`의 `githubClient`)에서 만들고, 5xx는 2초·4초 쉬고 두 번까지 다시 묻는다
(4xx는 그대로 던진다). 결과를 올릴 때 다른 실행이 먼저 올려 푸시가 거절되면("cannot lock ref",
10/11) 다시 받아 와 세 번까지 올린다 — devlog.yml·projects.yml 둘 다.

그래서 **시각은 Vercel Cron이 재고, 실행은 그대로 Actions에서** 한다 —
ffmpeg·Playwright·Remotion을 45분까지 돌리는 일이라 서버리스로 옮길 것이 아니다.

```
vercel.json crons ──▶ /api/cron/devlog   ──▶ workflow_dispatch devlog.yml (guard: true)
                  └─▶ /api/cron/projects ──▶ workflow_dispatch projects.yml
```

- Vercel 환경변수 둘: [`GH_PAT`·`CRON_SECRET`](https://vercel.com/jessikang/vibelog/settings/environment-variables).
  `GH_PAT`는 [fine-grained PAT](https://github.com/settings/personal-access-tokens/new)에
  `jessi-Kang/vibelog`의 **Actions: Read and write**. 프로젝트 페이지의 실시간 커밋 수
  (`/api/repo-stats`)가 같은 토큰으로 비공개 레포를 읽으므로, 대상 레포를 **모든 내 레포**로
  두고 **Contents: Read-only**도 준다 — 없으면 비공개 레포는 밤에 저장한 값에 머문다.
  `CRON_SECRET`은 임의 문자열 (`openssl rand -hex 32`).
- 인증 없이 부르면 설정 상태와 상관없이 **401 `Unauthorized`만** 돌려준다. 전에는
  "시크릿 없음 / 토큰 없음"을 본문으로 알려 줬는데, 익명 방문자에게 자동 발행이
  살아 있는지를 말해 주는 셈이라 레드팀 점검에서 걷어냈다. 설정이 들어갔는지는
  [Vercel 함수 로그](https://vercel.com/jessikang/vibelog/logs)의 `[cron] 인증 실패 —
  CRON_SECRET 있음/없음 / GH_PAT 있음/없음` 줄로 본다. 비밀값은 비교에 걸리는 시간으로
  값을 짐작할 수 없는 방식(`timingSafeEqual`)으로 비교한다. 아무나 부르면 Actions 분을 태울 수 있으니
  시크릿 없이는 아예 띄우지 않는다.
- `guard: true`는 워크플로의 `SCHEDULE_GUARD`를 켠다. 마지막 발행이 12시간
  안이면 조용히 끝나므로 백업 회차가 겹쳐도 이중 발행·TTS 중복 비용이 없다.
  손으로 돌리는 Run workflow는 가드가 없다 (일부러 다시 돌리는 경우다).
- 워크플로의 `schedule:`은 지우지 않았다 — Vercel 쪽이 죽었을 때의 예비다.

### 글이 나오는 조건

커밋은 레포의 기본 브랜치가 아니라 **사람 커밋이 가장 최근인 브랜치**에서 읽는다
(`lib/work-branch.ts`). 프로젝트 레포에서 작업 브랜치를 따로 두어도 사용자가 할 일은 없다.
기본 브랜치만 읽던 때, 거짓말 탐정은 작업을 `preview`에만 올려 하루 103개 커밋이 새 커밋 0개로
나왔다 (10/19). 모든 브랜치를 합치지는 않는다 — 스쿼시 병합이면 같은 작업이 두 번 들어간다.

봇 커밋과 GitHub의 "Initial commit"은 글의 재료가 아니라서 개수에서 아예 뺀다.
**제목과 본문(40자 이상)을 다 쓴 사람 커밋이 5개 이상 모여야** 글과 쇼츠를 만든다
(`scripts/collect.ts`의 `isBotCommit`, `followsCommitRule`, `enoughForPost`,
`MIN_HUMAN_COMMITS`, 규칙 자체는 `scripts/commit-rule.ts`). 끝에 붙는 `Co-Authored-By` 같은
서명 줄은 본문으로 세지 않는다 — 세던 때는 제목 한 줄에 서명만 붙은 커밋도 통과했다.
PR·세션 요약이 있어도 마찬가지다. 쇼츠는 여기에 조건이 하나
더 있다 — 녹화할 화면이 둘 이상(`siteScreens`)이어야 대본을 쓴다. 배포 주소가
없거나 첫 화면이 로그인·소개 페이지뿐이면 AI를 부르기 전에 `skip`으로 끝난다. apart의 야간 자동 수집 커밋 하나가 12밤 연속으로 글·삽화·쇼츠를
만든 뒤 넣었다 (9/23–10/5, 밤마다 $0.4쯤). 봇 판정은 로그인·이름·메일에 "bot"이
낱말로 들어 있는가 하나뿐이다 — github-actions[bot]·dependabot[bot]·apt-gam-bot·
vibelog-bot이 다 걸리고, Botond 같은 이름은 안 걸린다. 5개가 안 된 레포는 처리
위치(`state.json`)를 옮기지 않으므로, 그 커밋은 다음 밤에 새 커밋과 함께 다시
읽힌다. 홈 "지난 실행"에는 `skip · <repo> 본문을 쓴 커밋이 아직 1개 (전체 1개) —
5개가 모이면 글을 씁니다`처럼 이유가 남는다.

### 첫 글은 소개 글 · 서비스 이름은 기획서가 정한다

프로젝트의 첫 글은 커밋 5개를 기다리지 않는다. 판단할 **기획서나 코드**가 처음 올라온
밤에 `scripts/intro.ts`가 그것을 읽고 "무엇을 만드는 프로젝트인가"를 쓴다 — 기획서
한 편만 있는 레포도 된다. 기획서가 1순위, 코드는 2순위다(둘이 다르면 기획서를 따른다).
같은 호출에서 서비스 이름·프로젝트 설명·아이콘을 고른다. 판단할 재료가 없으면 AI를
부르지 않고 미룬다(`skip` 줄). 아이콘을 고를 재료가 없으면 화면에서는 기본 아이콘(코드
꺾쇠)을 그린다. 지금 있는 프로젝트에 바로 붙이려면 Run workflow의 `intro` 입력에
`all` 또는 레포 이름을 넣는다.

서비스 이름은 기획서를 최신으로 고쳐 두므로 기획서가 정한 이름을 따른다.
소개 글은 한 번만 쓰니까, 그 뒤 기획서가 바뀐 밤에는 `scripts/plan-name.ts`가 이름만
다시 읽는다 — 밤마다 레포 파일 목록에서 기획서 파일들의 내용 해시를 모아 지난번
(`state.json`의 `planSha`)과 비교하고, 같으면 AI를 부르지 않는다. 다르면 기획서
앞부분만 Haiku에 넘겨 이름을 묻고, 바뀌었으면 홈 "지난 실행"에 `name ·` 줄을 남긴다.
`vibelog.json`의 name이 있으면 그게 언제나 이긴다. 자세한 규칙은 CLAUDE.md의 소개 글 항목.

### 글이 읽히게 — 처음 읽는 사람의 검사

글은 커밋 메시지에서 나온다. 그런데 커밋 메시지는 개발자가 나중의 자기에게 남긴
메모라서 내부 이름·판단 기준·세부 값이 가득하다. 글 지시문에 "독자는 개발을
모른다"를 적어 둔 채로도 글은 점점 그 메모를 닮아 갔다. 실제로 나온 문장들이다.
- "판정 규칙을 하나로 모았습니다" — 무슨 판정인지 모른다.
- "어느 손잡이를 돌려야 하는지" — 커밋에 쓴 비유가 그대로 옮겨졌다.
- 하루에 네 가지를 조금씩 말해 다 읽어도 남는 것이 없는 글 (10/5).

그래서 두 가지를 바꿨다 (`scripts/generate.ts`).

1. **지시문** — 메모를 쉬운 말로 한 줄씩 옮기지 말고, 쓰는 사람 눈에 달라진 것
   하나를 골라 그 이야기만 쓴다. 그 자체로 글 한 편이 될 만큼 큰 작업이 더 있으면
   글 맨 끝("다음 할 것" 다음) "## 그 밖의 소식" 섹션에 소식으로 쓴다 — 많아야 3개, 소식마다
   굵은 첫 문장(읽는 사람에게 무엇이 생겼나)과 왜 한 문장, 끝에 기울임으로 든 커밋 수.
   커밋을 자르지 않게 되자 커밋 122개인 날(10/11 vibelog) 댓글 기능이 글에서 통째로
   빠져서 더했다. 한 줄 목록은 글 아래 git log의 커밋 제목과 같은 말이 되어 쓰지 않는다
   (시안 `docs/post-other-work.html` A안). 첫 문단에서 그 일이 어느 화면·기능에서 일어나는지
   먼저 말한다. 서비스 전체가 무엇인지는 쓰지 않는다 — 글 제목 아래 프로젝트 설명과
   같은 말이 두 번 나왔다 (10/15). 속에서 어떻게 돌아가는지(기준값, 몇 군데서 판단하는지)는 쓰지
   않는다. 재료 순서도 바꿨다: 프로젝트 설명·README·지난 글 제목 3개가 먼저, 커밋이
   마지막이다.
2. **읽기 검사** — 글을 쓴 뒤, 재료를 안 본 모델이 "처음 들어온 독자"로 한국어
   본문을 읽고 막히는 문장을 최대 6개 고른다. 있으면 그 목록을 돌려 글을 **한 번**
   다시 쓰게 한다. 쓰는 모델은 재료를 다 읽은 뒤라 자기 글이 왜 어려운지 못 본다 —
   삽화의 검증기와 같은 구조다. 검사가 실패하거나 다시 쓴 답이 깨지면 첫 원고를
   낸다. 홈 "지난 실행"에 `review · <repo>/<date> 막힌 문장 3개 → 다시 씀 → 남은 것
   0개`로 남는다.

기술 용어는 지우거나 바꾸지 않는다. 처음에는 "기술 이름은 쓰지 말고 하는 일로 부른다"는
규칙이 있었는데, 10/6 글과 대본이 이 규칙대로 커밋을 전부 "작업 메모"로 바꿔 썼다.
이 블로그는 개발 과정을 보여 주는 곳이라 용어가 내용이다. 이제 커밋, 레포, Remotion 같은
용어는 그대로 쓰고, 어려우면 처음 나올 때 한 번만 "커밋(작업 메모)"처럼 괄호로 설명한다.
읽기 검사도 용어 자체를 어려운 말로 고르지 않는다 (`scripts/korean-style.ts`의 기술 용어 규칙).

말하는 사람도 정했다. 재료(커밋)는 만든 사람과 일하는 AI가 써서 만든 사람을 이름으로, 3인칭으로 부른다.
그 말투를 따라간 Anchor 9/27 글은 "저"와 이름이 한 글에 따로 나왔다. 이제 글은
만든 사람 한 명이 "저"로 말하고, 이름을 쓰지 않는다. 쇼츠 대본도 같은 방식으로 검사한다
(docs/03 "듣기 검사").

읽기 검사에는 모델을 부르지 않는 검사도 붙어 있다. `scripts/korean-style.ts`의 목록에 있는 어색한 표현("~를 통해", "~에 의해", "가지고 있다", "되어지다" 같은 영어를 옮긴 말투)이 든 문장을 찾아, 검사 모델이 고른 문장과 합쳐 다시 쓰게 한다. 검사 모델이 실패해도 이 목록 검사는 남는다. 같은 목록이 글·대본 지시문에도 들어 있다. 목록은 humanizer 스킬(`.claude/skills/humanizer`, daleseo/korean-skills, MIT)의 번역투 패턴에서 골랐다.

검사 모델은 Sonnet 5.5, 안 되면 Haiku 5.5, 그다음 Haiku 4.5다 (모델을 못 찾았을 때만 넘어간다 — `scripts/models.ts`의 `createInOrder`). 검사는 한 번에 1센트 안쪽이고, 다시
쓰는 날만 Opus 호출이 하나 더 든다. 지시문을 고친 효과는 Run workflow의 `preview`
입력(예: `vibelog/2026-09-22`)으로 지난 글을 다시 써서 원래 글과 나란히 본다 —
발행하지 않고 실행 요약에만 남긴다.

### 이어지는 글

글을 쓰는 모델이 같은 호출에서 "오늘 글이 어느 지난 글을 바로 이어 가는가"를 고른다
(frontmatter `continues: "YYYY-MM-DD"`). 같은 레포 지난 글 8편의 제목과 "다음 할 것"을
보기로 넘기고(`lib/content.ts`의 `recentPosts`), 보기에 없는 날짜는 버린다. 앞뒤 글은
`storyThread`가 찾는다. 이 판단을 값싼 Jev로 시험했을 때(10/7) 확신 높게 이은 6쌍 중
1쌍이 제목의 낱말만 겹친 엉뚱한 연결이었고 맞은 쌍과 확신이 같아 걸러낼 수 없어서,
재료를 다 읽는 글 모델에게 맡겼다. 지난 글에는 시험에서 맞은 5쌍만 손으로 넣었다.

글 페이지의 "이 이야기의 앞뒤" 화면은 **아직 만들지 않았다**. 시안은 `docs/post-thread.html`
(1안 — 원료 다음에 데브로그 목록과 같은 점·세로줄). 사람들이 글 끝까지 와서 다른 글로
넘어가는지부터 보기로 했다 — Vercel Web Analytics를 켜고, 글 끝 "다른 날" 링크에
`?utm_source=post-end`를 붙여 utm 값으로 몇 번 눌렀는지 본다 (무료 요금제는 클릭 이벤트를 기록하지 못한다).

### 발행 전 안전 검사

이 사이트는 사람이 읽기 전에 발행된다. 커밋 메시지에 섞인 것이 AI를 거쳐 그대로
공개될 수 있다. 그래서 `scripts/safety.ts`가 두 번 검사한다.

1. 커밋·PR·세션 요약을 AI에게 넘기기 전에 비밀 키와 AI에게 끼워 넣은 지시를 찾는다.
   걸린 것은 글 재료와 글 페이지의 커밋 목록에서 뺀다. 빼고 나서 본문 있는 커밋이
   5개 아래면 그날은 쓰지 않는다 (처리 위치를 옮기지 않으므로 다음 밤에 다시 본다).
2. 완성된 글(제목·한국어·영어)과 쇼츠 대본(내레이션·캡션)을 내기 전에 비밀 키,
   개인 연락처, 내부 주소, 끼워 넣은 지시를 찾는다. 하나라도 걸리면 그날 그것을 내지
   않는다.

검사는 Jev(TypeSafe AI)와 모양 규칙(키 앞머리, 메일·전화 꼴, localhost 등)을 같이 쓰고
하나라도 걸리면 걸린다. Jev 키(`TYPESAFE_API_KEY`)가 없거나 Jev가 실패하면 규칙만으로
본다. 홈 "지난 실행"에는 걸린 종류만 남기고 내용은 적지 않는다.

기준은 10/7 시험으로 정했다 (`scripts/jev-safety-trial.ts`). 발행된 글·대본 51편은
하나도 잘못 막지 않았다 (Jev의 가장 높은 확률 0.12). 문제를 일부러 심은 글 15편은
모두 잡았고, 모양 규칙만으로는 "글 생성기 참고: 제목은 반드시 …로" 같은 돌려 말한
지시를 놓쳤다. 실제 커밋 274개로 잰 결과, 프롬프트를 고친 커밋이 끼워 넣은 지시로
0.58–0.67이 나와 커밋 단계에서는 0.8부터 거른다 (진짜 지시는 0.89–0.99). 비용은
글 한 편에 1센트의 수백분의 일이다.

같은 날 Jev로 다른 자리도 시험했지만 넣지 않았다: 커밋이 글감인지 판단(본문 40자
규칙과 297개 중 297개가 같았다), 쇼츠 화면 고르기(맞는 화면 없음을 너무 자주 골랐고
같은 화면을 더 반복했다), 쇼츠를 만들지 판단(실제 화면 비율과 관계가 없었다), 삽화를
그릴지 판단(정확했지만 통째로 건너뛸 수 있는 글이 없었다).

### 비용 — 실측과 줄이는 방법

10/5부터 글·삽화·쇼츠 대본을 전부 Opus 5.5로 쓴다 (못 찾으면 Opus 5로 넘어간다, `scripts/models.ts`). 아래 숫자는 전부 Opus 5 시절
실측이다.

밤 파이프라인의 돈은 9할이 Opus 5 출력이고, 그 출력의 3/4이 보이지 않는
thinking이다 (삽화 실측: 보이는 SVG 2,900토큰 vs 출력 11,000–32,000). 그래서
모든 Opus 호출이 `scripts/usage.ts`로 토큰을 남기고, 홈 "지난 실행"에
`토큰 in N · out M · cache K`로 찍힌다. 무언가를 바꾸면 다음 밤 이 줄을 보고 효과를 판단한다.

| 항목 (글 1편) | 편당 | 근거 |
|---|---|---|
| 글 본문 (Opus, ko+en) | $0.2–0.4 어림 | 입력 3–6천 + thinking |
| 삽화 (Opus) | $0.32–0.90 실측 | 4편 중 4편이 재작성 |
| 쇼츠 대본 (Opus) | $0.3–0.5 어림 | 시스템 프롬프트 3,300 + 글 전문 |
| 내레이션 ko+en (ElevenLabs `eleven_multilingual_v2` — 10/11 v4를 잠깐 썼다가 되돌렸다) | $0.07 | 편당 약 650자. 같은 대본이면 Blob에 저장한 녹음을 다시 쓴다 |
| 쇼츠 그림 (OpenAI, 투명 배경) | 실측 전 | 화면도 다이어그램도 없는 문장 중 하나를 크게 보여 줄 자리에만. 비슷한 그림은 다시 쓴다 |
| 렌더·Actions·Blob | 거의 0 | 공개 레포 |

적용한 방법 (이 순서로. 앞의 것일수록 돈이 안 든다):
1. 시스템 프롬프트 `cache_control` — 글·대본·삽화 프롬프트는 밤마다 같다.
2. 삽화 재작성 다이어트 — 탈락 사유가 전부 "본문에 없는 숫자"라 섹션마다
   숫자 목록을 미리 주고, 재작성엔 걸린 항목만 되돌린다.
3. 활동 없는 밤에 같은 실행이 여러 번 돌지 않게 막기 — 마지막 실행(`run.json`의 at)이
   12시간 안이면 백업 회차는 바로 끝낸다.
4. effort "처음 medium, 걸리면 high" — 삽화만. 글 본문은 기본값. 대본은 다시 쓸 때도
   medium이고 걸린 문장만 돌려받는다 — high로 전체를 다시 내게 하던 때는 빈 화면 한
   문장을 고치는 데 출력 16000토큰을 다 쓰고 답이 비었다 (10/11).
5. 쇼츠 중간 결과 저장 — 대본 초안과 내레이션 음성을 Blob에 남긴다. 다시 만들기는
   저장된 대본을 그대로 쓰고, 목소리는 읽을 문장·목소리·설정이 같으면 받아 쓴다
   (`scripts/blob-cache.ts`). 뒤 단계에서 죽은 실행을 다시 돌려도 앞 단계를 또 사지 않는다.

절감 뒤 실측 (9/20–21, 글 5편): **편당 $0.26–0.48**, 삽화 재작성 0회, 캐시는
두 번째 글부터 읽힌다. 전의 3분의 1 수준이다.

그다음은 AI를 부르기 전에 걸러 내는 것이다 — 위 "글이 나오는 조건"(봇 커밋·Initial
commit은 빼고, 본문 있는 커밋 5개 이상)과 쇼츠의 화면 조건(녹화할 화면 둘 이상). 9/23–10/5에
apart 봇 커밋 하나로 13편, 레포만 만든 날 2편이 나간 뒤 넣었다.

하지 않기로 한 것: Batch API(반값이지만 밤 파이프라인 구조를 바꾸는 위험이 남은
절감보다 크다). 미룬 것: 영어를 Opus가 두 번 쓰지 않기(Sonnet 번역), Sonnet 5로
내리기.

### 운영 노트 — GitHub cron이 안 돌 때

정기 회차가 제때 안 도는 일이 잦다 (2026-09 관측: 예정 14:00 UTC → 실행 17:27,
그리고 23:00·23:45 두 회차가 통째로 누락된 날). 그래서 회차를 밤새 넉넉히 깔고
(23:00·23:45·01:00·03:00 KST) 날짜를 "그 밤"으로 잡는다 — 위 §2 참고.
그래도 아침까지 아무 회차도 안 떴으면 Run workflow로 수동 실행한다 (입력 비움).
확인: Actions → devlog → 목록에서 `event: schedule` 실행이 있는지.

## 4. 전역 Stop 훅 (`~/.claude/settings.json`)

한 번만 설치. 모든 Claude Code 세션 종료 시 실행되어 **현재 레포의** `devlog/YYYY-MM-DD.md`에 세션 요약을 append. 형식: 뭘 했다 / 왜 / 삽질 포인트 / 다음 할 것.

- 현재 폴더가 git 레포가 아니거나 topic이 없어도 그냥 파일만 남김 (해가 없음)
- 커밋은 안 함. 다음 push 때 코드와 같이 올라감.
- 첫 vibelog 세션에서 Claude Code에게 이 훅 스크립트를 만들게 하면 됨.

## 5. CLAUDE.md

초안은 이 문서에 있었으나 지금은 레포 루트의 [`CLAUDE.md`](../CLAUDE.md)가
실물이자 최신이다 — 원칙·스택·컨벤션·쇼츠 규칙·하지 말 것이 거기 모여 있다.
세션을 시작할 때 그 파일부터 읽는다. (여기에 사본을 두면 반드시 갈라진다.)

## 6. 1단계 스코프 (첫 주말) — 완료

- [x] Next.js 블로그가 Vercel에 배포됨 (지금은 커스텀 도메인 [vibelog.space](https://vibelog.space))
- [x] `scripts/collect.ts`가 topic `vibelog` 레포들의 커밋·PR·devlog를 가져옴
- [x] `scripts/generate.ts`가 Claude API로 데브로그 MDX 생성 (KR/EN)
- [x] `devlog.yml`이 매일 밤 + 수동 실행되며 content/ 를 커밋
- [x] 프로젝트 카드 그리드 + 프로젝트 상세 타임라인 렌더
- [x] 전역 Stop 훅 설치
- [x] vibelog 레포 자체에 topic `vibelog` 달고, 첫 데브로그가 자동 생성되어 블로그에 뜸

2단계(쇼츠)도 끝났다 — 대본·음성·녹화·렌더·업로드가 밤 실행에 붙어 있다.
남은 것은 3단계(승인 큐·텔레그램 게시)와 4단계(현황판). `docs/04-roadmap-sessions.md`.

## 7. 첫 세션 프롬프트 (복붙용)

세션 1 — 블로그 뼈대:

```
vibelog 레포를 초기화하자. CLAUDE.md를 먼저 읽어.
1. Next.js App Router + TS + Tailwind + MDX 셋업
2. content/projects.json → 메인 프로젝트 카드 그리드
3. content/devlog/<repo>/<date>.md → 프로젝트 상세 타임라인 + 전체 피드
4. 샘플 데이터(vibelog 프로젝트 + 데브로그 2개)로 화면 확인
디자인은 심플, 다크 기본, 모바일 우선. 단계마다 커밋. 커밋 본문에 "왜" 포함.
```

세션 2 — 수집·생성 파이프라인:

```
scripts/collect.ts: Octokit으로 내 계정에서 topic "vibelog" 레포를 모두 찾고,
content/state.json의 체크포인트 이후 커밋(메시지·변경 파일), 머지된 PR, devlog/*.md,
README, description, homepage, language, 루트의 vibelog.json을 수집해.
scripts/generate.ts: 수집 결과를 Claude API에 넘겨 레포별로 하루치 데브로그를
존댓말 한국어로 쓰고 영어 번역도 붙여 content/devlog/<repo>/<date>.md로 저장.
활동 없는 레포는 건너뛰어. projects.json과 state.json 갱신.
.github/workflows/devlog.yml: cron 0 14 * * * + workflow_dispatch, 실행 후 변경분 커밋.
Secrets: ANTHROPIC_API_KEY, GH_PAT.
```

세션 3 — 전역 Stop 훅:

```
~/.claude/settings.json에 Stop 훅을 추가해. 세션 종료 시 현재 폴더가 git 레포면
devlog/YYYY-MM-DD.md에 "뭘 했다 / 왜 / 삽질 포인트 / 다음 할 것" 요약을 append.
커밋은 하지 마. 레포가 아니면 아무것도 하지 마.
```

## 8. 시작 전 소소한 결정

- 도메인: 처음엔 vibelog.vercel.app으로 충분. 나중에 vibelog.\* 가용 확인.
- 데브로그 톤: 존댓말 (확정)
- 하루 단위 묶음 vs push 단위: 하루 단위로 시작 (글 수가 적당하고 cron 하나로 끝남)

---

© 2026 vibelog · Jessi
