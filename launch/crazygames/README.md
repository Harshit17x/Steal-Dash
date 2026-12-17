# Steal & Dash · CrazyGames Basic Launch

The playable build and listing assets are separate. Nothing has been submitted or approved. The suggested public title matches the cover. The HTML tab also carries the subtitle “Vault Tycoon”.

## Submission files

| Portal field | Local file |
| --- | --- |
| HTML5 game | [steal-and-dash.zip](steal-and-dash.zip) with `index.html` at the root |
| English description, controls, tags and platform settings | [listing.txt](listing.txt) |
| Landscape cover | [1920 × 1080 PNG](cover-1920x1080.png) |
| Portrait cover | [800 × 1200 PNG](cover-800x1200.png) |
| Square cover | [800 × 800 PNG](cover-800x800.png) |
| Landscape preview | [1920 × 1080 MP4](preview-1920x1080.mp4) |
| Portrait preview | [1080 × 1620 MP4](preview-1080x1620.mp4) |

The [cover and video requirements](https://docs.crazygames.com/requirements/game-covers/) call for three images and two silent videos. Each preview starts with its matching cover and runs for 18.03 seconds at 30 fps. The clips show game-engine footage from scripted runs at normal speed with the HUD hidden and closer camera angles. Both H.264 files decoded fully and are under 50 MB each. The artwork uses the game's bandit illustration and title.

## Local checks

- **Packaging.** From the project root run `npm run package:basic` with Node, npm and Python 3.9+ installed. This rebuilds only the playable ZIP. It checks file references, size, file count, ad configuration, development hooks, entry point and ZIP integrity. The current 19 files total 3,746,665 bytes before compression. The [technical requirements](https://docs.crazygames.com/requirements/technical/) allow 1,500 files, 250 MB total and 50 MB initially. The entire local build is below the 20 MB initial size limit for mobile homepage eligibility. The portal determines actual download size and placement.
- **Basic integration.** The [Basic Launch rules](https://docs.crazygames.com/requirements/intro/) allow the SDK. This build uses v3, auto-enters play and reports gameplay when ready. Menus and hidden tabs suspend gameplay tracking. A delayed SDK can connect after play starts. The build offers no external login, paid purchases or advertising. The solo game uses local saves and can use SDK data when connected.
- **Gameplay.** The game has English instructions, keyboard, mouse and virtual controls. No custom fullscreen button or promotional links are needed. The [gameplay checks](https://docs.crazygames.com/requirements/gameplay/) include readability and consistent physics. Automated camera checks cover the documented iframe dimensions. Simulated runs include 24, 30, 60, 144 and 165 Hz. These are input and simulation tests, not hardware frame-rate benchmarks.
- **Mobile.** The HUD and controls use [SDK safe-area variables](https://docs.crazygames.com/resources/crazygames-app/) with browser fallbacks. Device type comes from the SDK when available. Touch selection is suppressed and interrupted audio can resume with a gesture.
- **Playtests.** Run `npm test` for the suite. On the development server, open [the arena replay](../../tests/arenas.html) via `/tests/arenas.html`. The scripted player moves through all four jobs using keyboard-style input or the virtual stick. Two WebGL passes at 907 × 510, 390 × 844 and 844 × 390 completed all 24 runs. The second pass took 30.9–44.5 seconds per clean run. A separate production check covered automatic entry, the map, first pearl, spring, retry and leaving. The spring landing instruction was corrected after that check.

## Checks that remain before publishing

1. Confirm developer details, rights for all art, models, fonts, code and music if added, and the portal's content and privacy declarations. The intended audience is 13+ with non-graphic cartoon heists. This is not a formal age rating.
2. In the [Developer Portal](https://developer.crazygames.com/), preview the ZIP with the listing files above. Verify that the first gameplay event follows loading, menus pause tracking, saves survive reloads, no ads appear and the portal reports acceptable startup time and download size. Recheck with a blocker enabled and a slow network.
3. Check readability, controls, performance and memory in Chrome and Edge, a 4 GB Chromebook, Android and iOS Safari. Try both phone orientations, rotate during a heist, interrupt audio, resume by tapping, and check screen cutouts. Mobile WebGL replays used desktop browser emulation. Actual device performance remains unverified.
4. After launch, use [Basic Launch metrics](https://docs.crazygames.com/resources/basic-launch-metrics/) to judge cover clicks, visits reaching a minute of play, average play time and next-day returns. Scripted clear times cannot establish those numbers.
