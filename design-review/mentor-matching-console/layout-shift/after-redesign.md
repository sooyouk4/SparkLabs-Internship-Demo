# Layout shifts: after-redesign

| Page | Width | CLS on load | Shifts | Moved an interactive element | After input |
| --- | --- | --- | --- | --- | --- |
| / | mobile | 0 | 0 | 0 | 0 |
| / | desktop | 0 | 0 | 0 | 0 |
| /?data=worst | mobile | 0 | 0 | 0 | 0 |
| /?data=worst | desktop | 0 | 0 | 0 | 0 |
| /?data=empty | mobile | 0.078 | 1 | 0 | 0 |
| /?data=empty | desktop | 0.0361 | 1 | 0 | 0 |
| /?data=huge | mobile | 0 | 0 | 0 | 0 |
| /?data=huge | desktop | 0 | 0 | 0 | 0 |
| home-returning | mobile | 0 | 0 | 0 | 0 |
| home-returning | desktop | 0 | 0 | 0 | 0 |
| matching-open-project | mobile | 0.1437 | 2 | 0 | 0 |
| matching-open-project | desktop | 0.1759 | 3 | 0 | 0 |
| matching-run | mobile | 0.1437 | 2 | 0 | 0 |
| matching-run | desktop | 0.1759 | 3 | 0 | 0 |
| matching-run-worst | mobile | 0.1437 | 2 | 0 | 0 |
| matching-run-worst | desktop | 0.1759 | 3 | 0 | 0 |

## / (mobile)

Route `/` · video `home-mobile.webm`

No shifts recorded.

## / (desktop)

Route `/` · video `home-desktop.webm`

No shifts recorded.

## /?data=worst (mobile)

Route `/?data=worst` · video `data-worst-mobile.webm`

No shifts recorded.

## /?data=worst (desktop)

Route `/?data=worst` · video `data-worst-desktop.webm`

No shifts recorded.

## /?data=empty (mobile)

Route `/?data=empty` · video `data-empty-mobile.webm`

- **33959ms**, score 0.078 (load)
  - `div#mc-main.mc-shellcontent > div.mc-home > div.mc-kpis` (28,595 334×249) → (28,436 334×366)
  - `div#mc-main.mc-shellcontent > div.mc-home > div.mc-homecols` (0,0 0×0) → (28,833 334×11)

## /?data=empty (desktop)

Route `/?data=empty` · video `data-empty-desktop.webm`

- **33804ms**, score 0.0361 (load)
  - `div#mc-main.mc-shellcontent > div.mc-home > div.mc-kpis` (252,348 1160×139) → (252,189 1160×139)
  - `div#mc-main.mc-shellcontent > div.mc-home > div.mc-homecols` (252,519 1160×87) → (252,360 1160×87)

## /?data=huge (mobile)

Route `/?data=huge` · video `data-huge-mobile.webm`

No shifts recorded.

## /?data=huge (desktop)

Route `/?data=huge` · video `data-huge-desktop.webm`

No shifts recorded.

## home-returning (mobile)

Route `/` · video `home-returning-mobile.webm`

No shifts recorded.

## home-returning (desktop)

Route `/` · video `home-returning-desktop.webm`

No shifts recorded.

## matching-open-project (mobile)

Route `/` · video `matching-open-project-mobile.webm`

- **36468ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,80 390×764) → (0,214 390×630)

- **37709ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,214 390×630) → (0,80 390×764)

## matching-open-project (desktop)

Route `/` · video `matching-open-project-desktop.webm`

- **35223ms**, score 0.0078 (load)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,232 203×35) → (10,500 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,334 203×35) → (10,602 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,268 203×32) → (10,536 203×32)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,301 203×32) → (10,569 203×32)

- **36425ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (224,0 1216×900) → (524,0 916×900)

- **37635ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (524,0 916×900) → (224,0 1216×900)

## matching-run (mobile)

Route `/` · video `matching-run-mobile.webm`

- **36482ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,80 390×764) → (0,214 390×630)

- **37718ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,214 390×630) → (0,80 390×764)

## matching-run (desktop)

Route `/` · video `matching-run-desktop.webm`

- **35336ms**, score 0.0078 (load)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,232 203×35) → (10,500 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,334 203×35) → (10,602 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,268 203×32) → (10,536 203×32)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,301 203×32) → (10,569 203×32)

- **36542ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (224,0 1216×900) → (524,0 916×900)

- **37753ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (524,0 916×900) → (224,0 1216×900)

## matching-run-worst (mobile)

Route `/?data=worst` · video `matching-run-worst-mobile.webm`

- **36465ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,80 390×764) → (0,214 390×630)

- **37799ms**, score 0.1437 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (0,214 390×630) → (0,80 390×764)

## matching-run-worst (desktop)

Route `/?data=worst` · video `matching-run-worst-desktop.webm`

- **35264ms**, score 0.0078 (load)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,232 203×35) → (10,500 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,334 203×35) → (10,602 203×35)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,268 203×32) → (10,536 203×32)
  - `div.mc-sidebar-scroll > nav.mc-sidebar-nav > div.mc-sidenav-group` (10,301 203×32) → (10,569 203×32)

- **36468ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (224,0 1216×900) → (524,0 916×900)

- **37693ms**, score 0.1759 (load)
  - `div.mc-root > div.mc-appshell > div.mc-shellmain` (524,0 916×900) → (224,0 1216×900)
