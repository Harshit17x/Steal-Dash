# Steal & Dash

A single-player 3D arcade game where you sprint, sneak, and steal your way through guarded
vaults before the Warden closes in. Built with TypeScript, Three.js, and Vite.

## Features

- **Real-time 3D gameplay** — Three.js renderer with a custom fixed-timestep game loop.
- **Heist loop** — grab loot, manage risk, and escape before the Warden AI reacts.
- **Warden AI** — patrolling enemies that chase, search, and escalate when they spot you.
- **Tycoon economy** — vaults, upgrades, and progression systems with persistent save state.
- **Cosmetics & pets** — character customization and follower pets that assist in runs.
- **Hazards and gadgets** — level props that slow, block, or empower the player.
- **CrazyGames SDK integration** — ad hooks and platform service layer for browser portals.
- **Juice & audio** — feedback, lighting, and audio passes for impact and readability.
- **Test suite** — Vitest coverage across physics, economy, HUD, maps, assets, and retention.

## Playing the islands

The plaza has eight bases. Start at the green pad and cross the bridge to Gold Bank.
Bring a relic back to a pedestal to start earning cash, then use that income for
upgrades. The game opens directly in the plaza as soon as the islands load.
The map button next to Sun Keys pauses the run and previews each island.
Select **Resume** or press Escape to return to the same spot.

Open **Sun Keys** and choose **Track** for an optional hunt across the four islands.
Your first key earns a Blocky Pup, the next two earn three diamonds each, and the
fourth restores the fountain and unlocks a Golden Cyber Falcon. Progress survives
rebirth. Carrying a relic or escaping a chase takes priority over the pinned route.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Move |
| Space | Jump |
| Drag / mouse wheel | Orbit / zoom |
| C | Center the camera behind your character |
| F or mobile Use | Interact, holding until the prompt fills when required |
| R | Show the route |
| Q | Dash |
| E or Shift | Use the equipped gadget |

Teal laser markers mean the crossing is safe. Amber warns that a beam is
charging. Red and pink beams are live.

## Solo island heists

Open **Bag → Island heists**, choose a heist from the island map, or use the
floating prize at a waterfront entrance. You can try any of these short courses
before completing the Sun Key hunt. Finish a current vault run or escape first.
Each heist returns you to your starting spot. Your normal equipment stays home.

| Island | Job | How to escape | Par | First clear |
| --- | --- | --- | --- | --- |
| Home Plaza | Pearl Run | Collect three pearls. Keep moving forward on striped springs. | 16s | 20 coins |
| Gold Bank | The Exact Take | Pick one pan in each pair to match the requested weight, then steal the bullion. | 19s | 30 coins |
| Laser Hall | Circuit Breaker | Cross on green, hack the breaker, grab the core and clear the last gate. | 21s | 40 coins |
| Deep Vault | Phantom Archive | Switch bridges at the altars. Jump off fragile tiles before they collapse and take the idol. | 19s | 50 coins |

Hold Jump at a white takeoff line. Press **F** or tap the action button to hack,
shift bridges or steal. The timer starts on the first move or action. Falls send
you back to the last checkpoint. **Retry** starts a new attempt, and **Leave**
returns to the main game without awarding a prize.

Clearing all four jobs earns 15 diamonds. Finish at or below par without a
checkpoint reset to earn a second coin payout on that job. Both payouts are
one-time rewards. Four clean escapes unlock the **Golden sail** in **Bag →
Vault display**. The board keeps each fastest time separately from clean status.

## After the fourth Sun Key

Open **Weekly heists** in the HUD or **Heist board** in the Bag. The board has
three goals with targets that change on Monday at 00:00 UTC. Each goal pays once
a week. Finishing all three adds 10 diamonds automatically. Use **Claim** on the
board before the reset for a weekly pet and aura. The pairs alternate between
Sun Lynx with Solstice and Lunar Owl with Eclipse. A repeat pet counts toward
fusion. An aura you already own converts to 10 diamonds.

| Goal | What to do | Weekly reward |
| --- | --- | --- |
| Vault builder | Place or upgrade 3–5 relics at home. If none of your pedestals can use the relic, hold Use at the green Plaza drop to donate it. | 80 coins |
| Secret stashes | Find 2–3 hidden chests. Two sites open each day at 00:00 UTC. Follow the landmark clue and watch the temperature as you search on foot. | 60 coins |
| Twin vault | Deliver 1–2 rubies from Gold Bank to Home Plaza. | 100 coins |

Each chest pays 20 coins. Every landmark has two possible hiding spots. Chests
appear only at close range, and the overview map hides them. A three-chest week
needs visits on at least two days.

### Twin Vault and escape routes

At the Gold Bank safe, reveal a three-shape code, then a five-shape code.
Memorize each row and repeat it from left to right once it disappears. Tap
the shapes or press **A**, **S** and **D**. Two mistakes or timeouts set off
the alarm and lock the safe for seven seconds.

Take the ruby to the green Plaza drop and hold **F** or **Use**. Open **Run
options** to change the trail during your escape. You can bank 35 coins, stop at
the Amber safe for 80 total, or risk the Ice safe for 150 total. Extra thefts
and time spent carrying loot raise your wanted level up to five. Guards react
faster and pursue farther. Capture costs the entire unbanked haul.

- Run home directly to keep the full haul.
- Ride the Gold Bank lift, jump both gaps and take the zipline for 25 extra coins.
- Use the bank tunnel or the Deep Vault chute to clear your wanted level for
  15 coins from the haul.

The shortcuts and zipline still require a hand-in at the green drop. Weekly
progress survives rebirth and reload. Finish an active run before leaving.

### Eclipse Crown

Track the solo boss on the board. Challenge the Warden at the Deep Vault throne
and hold **F** or **Use** at three seals in order within 45 seconds. Leave the
red ring before it closes or lose six seconds. Taking the crown ends the timer
and alerts the guards. Deliver the crown for 200 coins and five diamonds on
the first win each week, then 80 coins per replay. This is separate from the
three weekly goals.

See [Bag and shop checks](docs/bag/README.md) for equipment, prices and rewards.

## Tech Stack

| Concern    | Choice                    |
| ---------- | ------------------------- |
| Language   | TypeScript                |
| Renderer   | Three.js                  |
| Build tool | Vite                     |
| Testing    | Vitest (+ jsdom)          |
| Assets     | glTF/GLB with Draco compression |

## Local playtests

Use `/tests/runs.html?jobs` for scripted desktop and portrait phone runs of all
four island heists, or `/tests/phone.html?jobs` for landscape and portrait.
The strip shows times and missed landings. After the fourth escape the board is
interactive. Use `/?islandRun=jobs&manual` for manual control from the plaza,
adding `&touch=1` to show touch controls. These test URLs skip local and cloud saves.

With the development server running, open `/tests/runs.html` to watch a keyboard
movement replay beside a 390 × 844 touch-control replay. Both start from fresh
game state. The runners follow a navigation path to each Sun Key and hold the
interaction until the game awards it. At the Deep Vault bridge they wait for the
Warden to move east. Capture sends them back to the plaza with their keys intact.
The strip above each view reports the pickups and simulation time.

Use `/tests/runs.html?journey` for the tutorial, all four keys and the weekly
board in both layouts. Track a builder or ruby job to walk its route. Enter
both Twin Vault codes yourself. Secret searches use manual movement and clues.
These runs also skip the saved playtime used for automatic guide hints.

Use `/tests/runs.html?heist` for a side-by-side check of the first relic and pedestal tutorial. Once the vault
earns enough cash, the player walks to the Vault Egg booth. Select Hatch to test
the reveal and take over movement. Use `/tests/phone.html` to compare portrait
and landscape controls. These development runs bypass local and cloud game
saves. The game still uses the browser’s guide
and vibration preferences. A phone-sized window is useful for layout checks,
but a physical phone is needed to measure GPU performance and vibration.

For endgame checks, `/?islandRun=crew` starts with four keys and test money.
The runner walks to the lock. Enter both codes for the return trip.
Use the regular game for manual control of the optional detours.
Use `/?islandRun=parkour&course=0` through `course=5` to inspect each entrance.
The phone comparisons are `/tests/phone.html?crew` and `/tests/phone.html?course=0`.
These fixtures only run on the development server and skip game saves.

## Getting Started

```bash
npm install
npm run dev
```

The dev server starts on the URL printed by Vite (default `http://localhost:5173`).

## Scripts

| Command             | Description                                              |
| ------------------- | -------------------------------------------------------- |
| `npm run dev`       | Start the Vite dev server with hot reload.               |
| `npm run build`     | Type-check, build for production, and check the asset budget. |
| `npm run preview`   | Preview the production build locally.                    |
| `npm test`          | Run the Vitest suite once.                               |
| `npm run sync-draco` | Sync Draco decoder assets into `public/`.               |
| `npm run check-budget` | Verify the build stays within the asset budget.       |

## Project Structure

```
src/
  core/       Engine, loop, input, physics, audio, events
  entities/   Player, Warden AI, lobby bots, pets
  systems/    Gameplay systems and rules
  world/      Arena and level construction
  ui/         HUD, modals, menus
  state/      Save and run state
  data/       Configuration for loot, bots, cosmetics, pets, quests
  advanced/   FX, physics extensions, input polish
  sdk/        Platform and ad integrations
tests/        Vitest suites
scripts/      Build tooling and asset pipelines
```

## Asset Budget

`npm run build` fails if the generated bundle exceeds the configured budget, keeping
download size predictable for browser portals.

## License

Private project. All rights reserved.
