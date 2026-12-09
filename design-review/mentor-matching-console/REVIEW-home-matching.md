# 인터페이스 점검 — Home + 매칭 화면

## 범위와 커버리지

**범위**: `mentor-matching-console`의 Home 화면(`App.jsx:4205–4378`)과 매칭 화면(`App.jsx:7913–8299`, 결과 카드 `App.jsx:2115–2256`). 매칭 화면은 빈 상태 / 로딩(스켈레톤) / 오류 / 결과 / "Why this match" 펼침까지 모두 봤고, 라이트·다크 두 테마와 1440px·320px 두 폭에서 확인했습니다.

**스택**: React 18 + Vite, 라우팅 없음(`view` state). 스타일은 `App.jsx:105–1740`의 단일 `CSS` 템플릿 문자열 + CSS 변수 토큰(`--accent`, `--faint`, `--line`, `--r-md`, `--shadow-*`). 컴포넌트 라이브러리·유틸리티 CSS 없음. 아이콘은 자체 `Icon()` SVG.

**프로젝트 문서**: `CONTRIBUTING.md` / `AGENTS.md` / `CLAUDE.md` / 디자인 시스템 문서는 없습니다. 대신 `design-review/NOTES.md`에 이전 디자인 패스의 결정이 적혀 있어 이를 프로젝트 컨벤션으로 취급했습니다 — 빨강은 *Request match* 전용, 라벨은 문장형(sentence case), 상태는 버튼처럼 보이지 않게, 점수 숫자는 잉크색.

**경계**: Team list, Meetings, Mail, Directory, Admin, 그리고 Request match를 누른 뒤의 메일 모달은 보지 않았습니다. Home·매칭 두 화면에서 열리는 공용 chrome(도움말 사이드 패널, 온보딩 모달, 토스트)은 포함했습니다.

| 도메인 | 확인한 근거 | 결과 |
| --- | --- | --- |
| Accessibility | 접근성 트리 전체, 포커스 가능 요소 118개 열거, 접근 가능한 이름 계산, 팀 행/Home 카드의 role·tabindex, Escape 동작, live region 조회, 히트 영역 측정 | 7건 |
| Layout | 320px·1440px 리플로우(`scrollWidth` 측정), 그리드 breakpoint 10곳, 하단 고정 내비와 본문 padding, 레일 스크롤러 | 1건 |
| Writing | 두 화면의 모든 문자열, `t()` 사전(`App.jsx:6100–6190`), 버튼 라벨 대 동작, 빈 상태·오류 문구 | 2건 |
| Typography | 타입 스케일, line-height, letter-spacing, `tabular-nums` 24곳, 입력 폰트 크기, 말줄임 | 1건 |
| Colors | 토큰 두 테마 전부, 렌더된 전경/배경 쌍 18개 실측, accent 역할 분리 | 1건 |
| UI polish | hover·press·selected·disabled·loading·empty 상태, radius·shadow 중첩, 아이콘 stroke, 스크롤 containment | 2건 |
| Motion | 키프레임 20개와 트리거, `prefers-reduced-motion` 가드, 전환 속성과 duration | 1건 |

## 발견 사항

| 심각도 | 도메인 | 위치 | 현재 | 고칠 방법 | 이유 |
| --- | --- | --- | --- | --- | --- |
| HIGH | Accessibility | `src/App.jsx:7998` (팀 행 12개), `:4306`, `:4326`, `:4335`, `:4343`, `:4360` | `<div className={"mc-app"+…} onClick={()=>setSel(a.id)}>`, `<div className="mc-homecard" onClick={()=>go('scheduling')}>` | `<div>`를 `<button type="button">`으로 바꾸고 `.mc-app`·`.mc-homecard`에 `text-align:start; background:…; border:0`를 유지 | 포인터로만 닿는 컨트롤. 매칭 화면의 핵심 동작인 "팀 고르기"에 키보드 경로가 아예 없어서, 키보드 사용자는 매칭을 시작할 수 없습니다. Home의 카드 4개와 To-do 2개도 같습니다 |
| HIGH | Colors | `src/App.jsx:112` (`--faint`, `--dim` 정의) — 두 화면에서 쓰이는 곳: `:404` `.mc-app .meta`, `:448` `.mc-emptystate p`, `:499` `.mc-ctrl-toggle .sum`, `:545` `.mc-poolsum .why`, `:579` `.mc-directcmp-lbl`, `:727` `.mc-rank`, `:783` `.mc-foot`, `:916` `.mc-stat .s`, `:1626` `.mc-attrs .mc-state`, 결과 카드 `.mc-batch`·`.mc-axisnote`, `:8030`·`:8033`·`:8036` 인라인 `var(--dim)` | `--faint:#969BA9` → 흰 패널 위 **2.78:1**, 페이지 배경 위 **2.57:1**. `--dim:#BBBFCA` → **1.84:1**. 다크 모드 `#767D8D`도 **3.91–4.22:1** | 본문 역할 토큰을 하나 추가해 그 자리에 쓰기: 라이트 `#6B7180`(= 현재 `--muted`, 4.88:1), 다크 `#A0A6B5`(7.14:1). `--faint`/`--dim`은 구분선·placeholder 같은 비텍스트 용도로만 남기기 | 본문·UI 텍스트가 1.4.3 AA의 4.5:1을 전부 미달합니다. 미달하는 텍스트가 결과 카드의 속성 줄, 필터가 걸러낸 후보 수, 팀 행의 업종, 순위 번호처럼 **읽히라고 쓴 정보**입니다. 토큰 한 곳을 고치면 두 화면 전체가 같이 올라갑니다 |
| HIGH | Motion | `src/App.jsx:785` | `@media (prefers-reduced-motion: reduce){*{transition:none!important}}` | 같은 블록에 `*{animation:none!important}`를 더하되, 로딩 표시용 `mcspin`·`mcskel`·`mcpulse`는 opacity/회전뿐이므로 선택자에서 제외 | 가드가 `transition`만 끕니다. 두 화면에서 실제로 도는 `animation`은 전부 이동/확대입니다 — `mcCtrlIn`(매칭 조건 패널, `translateY`), `mcwhyin`(Why this match 패널), `mcOnbPop`(매칭 첫 방문에 자동으로 뜨는 모달, `scale(.7)`), `mc-idlenudge-in`, `mcToastIn`. 동작 축소를 켠 사용자에게 그대로 재생됩니다 |
| HIGH | Writing | `src/App.jsx:8198`, `:8211`, `:8246`, `:8247`, `:8249`, `:8257` | `"Check just this mentor with AI"`, `"AI is analyzing this mentor…"`, `` `AI analysis result: ${dScore} pts` ``, `"…the candidate pool is the likely cause, not the AI"`, `"This mentor wasn't scored in this 'AI match' (AI only evaluates top candidates)"`, CSV 툴팁의 `"the AI's reasoning"` | 측정한 것만 말하기: "Score this mentor on its own", "Scoring this mentor…", `Score: ${dScore} pts`, "…the candidate pool is the likely cause, not the scoring", "This mentor wasn't in the ranked set (only the top candidates are scored)", "scores, per-dimension scores and the reasoning" | 같은 화면 바닥의 푸터(`:8291`)가 *"No model call · Scoring, classification, summaries and rationales all run locally and deterministically"* 라고 못박고 있습니다. 한 화면이 서로 반대되는 말을 하고, 사용자는 모델이 돌았다고 믿게 됩니다. 이전 패스에서 "측정하지 않은 것을 주장하지 않는다"로 고친 바로 그 문제가 이 블록에 남아 있습니다 |
| HIGH | UI | `src/App.jsx:4158` (`FirstVisitSpotlight`), 감싸는 대상은 `:4275`의 `Start matching →` | `<span className="mc-spotlight-wrap" onClickCapture={dismiss}>` — capture 단계에서 `setSeen(true)`가 돌면 래퍼와 버튼이 그 자리에서 언마운트되고, 버튼의 `onClick`은 끝내 실행되지 않습니다 | capture를 쓰지 말고, 코치마크를 **버튼 옆**에 두어 클릭을 가로채지 않게 하거나, `dismiss`를 버튼의 `onClick` 뒤에 붙이기(`onClick={()=>{go('matching'); dismiss();}}`) | 브라우저에서 확인했습니다: 처음 보는 사용자가 Home의 유일한 주 동작을 누르면 말풍선만 사라지고 화면은 그대로 남습니다. 한 번 더 눌러야 매칭으로 넘어갑니다. 첫 방문자 전원이 겪습니다 |
| MEDIUM | Accessibility | `src/App.jsx:3749` (`MiniHelp`), 매칭 화면에 23개 | `<span className="mc-minibtn" role="button" tabIndex={0} onMouseEnter={show} onFocus={show}>?</span>`, CSS `:1442` `width:15px;height:15px` | `role="button"`을 지우고(동작이 없으니 버튼이 아닙니다) `tabIndex={0}`와 hover/focus 툴팁만 남긴 뒤, `aria-describedby`로 말풍선을 연결. 글리프는 그대로 두고 `::after`로 24×24 히트 영역을 깔기 | 버튼이라고 알려주지만 Enter·Space에 아무 반응이 없습니다. 타깃도 15×15로 2.5.8 AA의 24×24에 못 미칩니다. 매칭 화면 설명의 거의 전부가 이 마커 뒤에 있습니다 |
| MEDIUM | Accessibility | 전역 — `src/App.jsx:5961` (`ToastHost`), `:8192` 결과 헤더 | live region이 문서에 하나도 없습니다(`[aria-live],[role=status],[role=alert]` 조회 결과 0개) | `.mc-toasthost`를 비어 있는 채로 먼저 렌더하고 `role="status"`를 주기(오류 토스트는 `role="alert"`). "Top 10 best matches" 위 후보 수 줄에도 `role="status"` | "Run matching"을 누르면 결과가 나타나고 *Matching complete* 토스트가 뜨지만, 스크린 리더에는 아무 것도 전해지지 않습니다. 매칭이 끝났는지 알 방법이 없습니다 |
| MEDIUM | Accessibility | `src/App.jsx:3487` (`OnboardingModal`, 매칭 첫 방문에 자동으로 뜸), `:3145` (`HelpSidePanel`), `:5073` (`ReqEmailModal`) | `<div className="mc-onbwrap" onClick={close}>` — `role="dialog"`도 `aria-modal`도 Escape 핸들러도 포커스 트랩도 없음. 파일 전체에서 Escape를 듣는 곳은 커맨드 팔레트(`:6253`) 하나뿐 | `<dialog>`를 `showModal()`로 열기. 배경이 자동으로 inert가 되고 Escape가 붙습니다. 닫을 때 포커스를 트리거로 되돌리기 | 브라우저에서 확인: 매칭 화면의 "How to use this screen"에서 Escape가 듣지 않고, 뒤쪽 페이지가 그대로 Tab으로 닿습니다. 키보드 사용자는 닫기 버튼까지 가려고 가려진 화면을 훑어야 합니다 |
| MEDIUM | Accessibility | `src/App.jsx:7496` 이하의 `setView(v)` 호출 전부, 매칭 본문 `:8013` | 뷰를 바꿔도 `document.title`은 `"Northwind Labs · Mentor Matching Console"` 그대로이고 포커스는 움직이지 않습니다. 매칭 화면에는 `<h1>`이 없어 heading이 `<h2>`부터 시작합니다 | `setView` 옆에서 `document.title`을 뷰 이름으로 갱신하고, `<main>`에 `tabIndex={-1}`을 주어 뷰 전환 때 `focus()`. 매칭 본문 맨 위에 화면 이름을 담은 `<h1>` 두기(시각적으로 숨겨도 됨) | 클라이언트 전환은 아무 것도 초기화하지 않습니다. Home에서 매칭으로 넘어가도 포커스는 사이드바에 남고, 어떤 화면에 왔는지 알리는 신호가 없습니다 |
| MEDIUM | Accessibility | `src/App.jsx:7490` 부근, 사이드바 `<aside>` 시작점 | `<main>`보다 앞에 포커스 지점이 18개 있고, 그 앞을 건너뛸 링크가 없습니다 | `<aside>` 앞 첫 포커스 요소로 `<a href="#mc-main" className="mc-skip">Skip to content</a>`를 넣고 `<main id="mc-main" tabIndex={-1}>` | 화면을 옮길 때마다 같은 내비 18칸을 매번 Tab으로 지나야 본문에 닿습니다 |
| MEDIUM | Typography | `src/App.jsx:813` `.mc-in`(12.5px), `:797` `.mc-select`(13px), `:509` `.mc-search input`(13px), `:837` `.mc-omni input`(12.5px) | `font-size:12.5px` / `13px`, 모바일 분기 없음 | 둘 중 택일: ① 좁은 폭에서 `font-size:16px`로 키우기, ② `font-size:16px`를 유지한 채 `transform:scale()`로 의도한 크기로 보이게 하기. 어느 쪽을 원하는지 디자인 결정이 필요합니다 | iOS Safari는 입력 글자가 16px보다 작으면 포커스 때 페이지 전체를 확대합니다. 매칭 화면의 검색·조건 입력 4종이 전부 해당하고, 이 앱은 모바일 하단 내비를 갖고 있어 실제로 쓰이는 경로입니다 |
| MEDIUM | Writing | `src/App.jsx:2232`, `:2235` (카드마다 반복, 한 화면에 10쌍) | `{"Why this match"}`, `{"View profile"}` — 한 페이지에 똑같은 이름의 버튼이 각각 10개 | 대상 이름을 붙이기: `aria-label={`Why this match — ${a.company}`}`, `aria-label={`View ${a.company} profile`}`. 보이는 라벨은 그대로 | 스크린 리더 사용자는 버튼 목록으로 화면을 훑습니다. 거기에 구분되지 않는 "Why this match"가 10번 나옵니다 |
| MEDIUM | UI | `src/App.jsx` 전체 — `hover: hover` 쿼리 사용 0회. 두 화면의 예: `:929` `.mc-actions-item:hover`, `:939` `.mc-homecard:hover`, `:602` `.mc-matchbtn:hover`, `.mc-app:hover` | `:hover` 규칙이 모두 무조건 적용됩니다 | hover 전용 스타일을 `@media (hover: hover)`로 감싸고, 자체 눌림 상태가 있는 컨트롤에 `-webkit-tap-highlight-color: transparent` | 터치에서는 탭 후 `:hover`가 남아 선택된 상태처럼 보입니다. `.mc-homecard`는 그림자까지 올라간 채로 멈춥니다 |
| MEDIUM | Accessibility | `src/App.jsx:2200` (`.mc-sig`), `:2217`·`:2219`·`:2221` (`.mc-attr`) — 결과 목록에 21개 | `<span className={"mc-sig "+x.k} title={x.tip}>` | 설명이 중요하면 보이게 쓰거나, 포커스로도 열리는 기존 `MiniHelp` 패턴을 쓰기 | 왜 이 후보가 목록에 있는지, 점수에 가산·감산이 어떻게 붙었는지가 전부 네이티브 `title`에만 있습니다. 포인터로만 닿고, 보조 기술에서의 노출도 일정하지 않습니다 |
| LOW | Layout | `src/App.jsx:1369` | `@media(max-width:900px){.mc-sidehelp{width:100vw;max-width:100vw}}` | `width:100%; max-width:100%` | `100vw`는 스크롤바 너비를 포함해서, 스크롤바가 자리를 차지하는 환경에서는 패널이 화면 밖으로 밀립니다. 지금은 `html{overflow-x:hidden}`(`:149`)이 가려주고 있을 뿐입니다 |

상한(15건) 때문에 뺀 것이 2건 있습니다 — 둘 다 LOW: ① 도움말 사이드 패널·모달 스크롤러에 `overscroll-behavior: contain`이 없어 끝까지 스크롤하면 뒷 페이지가 따라 움직입니다. ② `mc-spotlight-pulse`(`:875`)와 매칭 온보딩 목업(`:3216` `T.spark`)에 원시 `#FF5C5C` / `var(--c-red)`가 남아 있어, 빨강을 *Request match* 전용으로 정리한 이전 결정과 어긋납니다.

## 확인 내역

통과했거나 실제로 관찰한 것:

- `npm run typecheck` → 오류 0. `npx eslint .` → 오류 0, 경고 9(전부 `react-hooks/exhaustive-deps`).
- 1440×900에서 Home → 매칭 → 디비전 → 프로젝트 → 팀 → *Run matching* → *Why this match* 전 경로를 조작. 결과 10장 정상 렌더.
- 포커스 가능 요소 118개 열거 → 이름 없는 컨트롤 0개. 팀 행 중 포커스 가능한 것 0개(`document.querySelectorAll('.mc-app[tabindex], .mc-app button, .mc-app a').length === 0`).
- `.mc-homecard` 4개와 `.mc-actions-item` 2개 모두 `tagName === 'DIV'`, `role === null`, `tabindex === null`.
- 렌더된 전경/배경 쌍 18개를 페이지 안에서 `getComputedStyle`로 실측 — 라이트 10곳 2.57–2.78:1(`--dim`은 1.84:1), 다크 3.91–4.58:1.
- 320×700 리플로우: `documentElement.scrollWidth === clientWidth === 320`, 가로 스크롤 없음. 하단 고정 내비 높이 58.5px에 대해 `.mc-main`·`.mc-home` 모두 `padding-bottom:60px`이라 마지막 내용이 영구히 가려지지는 않습니다.
- Escape 키: 매칭 화면의 "How to use this screen" 모달에서 눌렀으나 닫히지 않음(스크린샷으로 확인).
- `[aria-live], [role=status], [role=alert]` 조회 결과 0개.
- 히트 영역 실측: `.mc-minibtn` 15×15(화면에 23개). 제외 조건 체크박스는 input이 13×13이지만 감싸는 `<label>`이 31px이라 타깃은 충족.
- 라이트·다크 두 테마에서 결과 카드와 "Why this match" 패널을 모두 확인.

**확인하지 못한 것(Not verified)**:

- `prefers-reduced-motion: reduce`를 실제로 켠 상태의 렌더. 브라우저 도구에 이 설정을 흉내 낼 방법이 없어, 가드(`:785`)와 키프레임 선언만 읽고 판단했습니다. 선언된 값에서 바로 따라나오는 결론이라 근거로 삼았지만, 눈으로 본 것은 아닙니다.
- 실제 스크린 리더(VoiceOver / NVDA) 낭독. 접근성 트리와 계산된 이름까지만 봤습니다.
- 터치 기기에서의 `:hover` 고착. 선언만 보고 판단했습니다.
- iOS Safari의 입력 확대. 선언된 폰트 크기로만 판단했습니다.
- Request match를 누른 뒤의 메일 모달과 전송 흐름 — 범위 밖으로 두었습니다.

## 결론

**Block** — HIGH 5건이 남아 있습니다. 키보드로는 매칭을 시작할 자체가 없고, 두 화면의 본문 텍스트가 대비 기준을 광범위하게 미달하며, 동작 축소 설정이 무시되고, 매칭 화면 한 곳이 모델을 돌렸다고 말하면서 같은 화면에서 돌리지 않았다고 말하고, Home의 주 동작이 첫 클릭에 반응하지 않습니다.

이 판정은 위 커버리지 표에 적은 7개 도메인에 한합니다. `Not reviewed`로 남긴 도메인은 없습니다.
