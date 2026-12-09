# 핸드오프 — 디자인 스킬 설치 + mentor-matching-console 다음 작업

## 1. 설치된 스킬 (전역, `~/.claude/skills/`)

모든 Claude Code 세션에서 자동 로드됨. 추가 설정 불필요.

| 스킬 | 용도 |
|---|---|
| `frontend-design` | 비주얼 방향·타이포. AI 티 나는 기본값 5종을 hex까지 명시해 금지 |
| `hallmark` | 새 페이지를 처음부터. 50개 테마, 헤드리스 브라우저 린트(`sloplint`). `/hallmark redesign <path>`로 이름 불러야 기존 디자인에 작동 |
| `design-taste-frontend` | taste-skill. 같은 장르, 더 규범적. 한 화면 한 섹션 강제. **Stop 훅 등록됨** (세션 종료마다 `gate.mjs` 1회 실행) |
| `ui-ux-pro-max` | 검색 DB. `python3 ~/.claude/skills/ui-ux-pro-max/scripts/search.py "<쿼리>" --domain <color\|typography\|ux\|stack\|chart...>` |
| `web-design-guidelines` | Vercel. UI 코드 감사 (접근성·포커스·폼·모션·타이포·성능·i18n) |
| `design-md` | 실제 사이트 134곳의 디자인 시스템. 라이브러리는 `~/.claude/design-md/`, 색인은 `_INDEX.md` |
| `21st-*` (9개) | 21st.dev 공식. **API 키 필요**해서 미설정 — 지금은 무시 |

claude.ai 채팅용 zip: `~/Downloads/claude-skills-zip/`

기존에 있던 `better-*`, `unslop`, `emil-design-eng`, `break-ui`, `dataviz`도 그대로 사용 가능.

## 2. 현재 작업 대상

`mentor-matching-console` (Vite + React, `npm run dev`)

### 이미 끝난 것 — 다시 하지 말 것
`design-review/mentor-matching-console/`에 있음: `BREAK-UI.md`, `after-a11y/`, `after-polish/`, `REVIEW-ANIMATIONS.md`, `INTERACTIONS.md`, `NOTES.md`
→ 접근성·엣지케이스·모션 리뷰 통과함. 단 레이아웃을 바꾸면 break-ui만 마지막에 재실행.

### 진단 (코드 + `after-polish/01-home.png` 확인함)

목표: 고급스러운 aesthetic 대시보드, design engineering 직무에 맞게.

**문제 1 — 토큰이 3곳으로 분산.** `src/App.jsx`의 `CSS` 문자열 안에 `:root{`가 110행, 1540행, 1802행에 각각 존재. 뒤가 앞을 덮음:
- 110행 `--spark: #FF5C5C` (코랄) → 1540행 `--spark: var(--accent)` = `#3B5BDB` (블루)
- `--spark` 7회, `--spark2` 7회, `--spark-soft`/`--spark-tint` 6회, `--shadow-spark` 5회 재선언
- 110행의 코랄 팔레트 전체가 죽은 코드인데 파일에 남아 있음

**문제 2 — 서체에 성격 없음.** `--disp`와 `--body`가 동일한 시스템 스택. 107행에 의도 명시됨("공개 데모가 서드파티 CDN에 의존하면 안 됨") — 판단은 옳으나 결과적으로 타이포가 밋밋. 해법은 CDN 복귀가 아니라 **self-host** (woff2를 `public/`에).

**문제 3 — SaaS 카드 키트.** 모든 블록이 같은 흰 카드 / 같은 radius / 같은 그림자 / 같은 패딩. 49·16·4·3·2가 "큰 숫자 + 작은 라벨"로 5번 반복. `frontend-design`이 AI 생성물의 전형으로 지목한 패턴 그대로.

**문제 4 — 차트 0개.** 코드 전체 `<svg>` 3개. "Registrations by division", "Matches in progress"가 차트여야 할 자리에 텍스트 목록.

**문제 5 — 밀도 부족.** 사이드바 17% 폭에 중간이 비어 있고, 콘텐츠는 패딩 큰 카드에 눌림. 밀도는 design engineering 역량의 신호.

## 3. 실행 순서

1. **토큰 통합** (먼저). `:root` 3개를 하나로 합치고 죽은 코랄 팔레트 삭제. 이걸 안 하면 이후 모든 색 조정이 "어느 블록이 먹히나" 찾기가 됨.
2. **서체 분리 + self-host.** display / body 구분. 숫자 많은 콘솔이니 테이블·스탯에 `tabular-nums` 필수. 참고: `cat ~/.claude/design-md/mercury/DESIGN.md` (이 제품에 가장 가까움), `linear.app`. **팔레트를 통째로 갈아타지 말고** 타입 스케일과 surface 단계만 차용.
3. **카드 깨기 + 밀도** — `unslop` 스킬. 스탯 5개를 카드 5장 대신 한 줄로, 사이드바 축소, 카드 패딩 축소.
4. **차트 하나** — `dataviz` 스킬 (차트 코드 쓰기 **전에** 읽어야 함). 1순위 후보: Registrations by division.
5. **마이크로 인터랙션** — `emil-design-eng`. 호버·press·팝오버 origin·툴팁 타이밍. `INTERACTIONS.md` 위에 얹기. 포트폴리오 승부처.

### 쓰지 말 것
`hallmark`, `design-taste-frontend` — 둘 다 자기 스타터에서 새로 시작하는 전제라 8,596행 기존 React 앱에 안 맞음. 나중에 랜딩 페이지용으로.

## 4. 스크린샷

`design-review/mentor-matching-console/shoot.mjs` — CDP로 헤드리스 Chrome, 1440×900 @2x, 의존성 0, `localhost:3000` 고정(한 번에 한 프로젝트만).
```
node shoot.mjs <outDir>
```

## 5. 미정

- `design-review/`가 git 미추적(11MB+). 산출물이면 커밋, 작업 흔적이면 `.gitignore`.
- 나머지 두 프로젝트(Bidsight, ai-usage-portal)는 matching console 끝낸 뒤.
