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

## After the fourth Sun Key

Open **Weekly heists** in the HUD or **Heist board** in the Bag. The board has
three goals with targets that change on Monday at 00:00 UTC. Each goal pays once
a week. Finishing all three adds 10 diamonds automatically.

| Goal | What to do | Weekly reward |
| --- | --- | --- |
| Vault builder | Place or upgrade 3–5 relics at home. If none of your pedestals can use the relic, hold Use at the green Plaza drop to donate it. | 80 coins |
| Secret stashes | Find 2–3 hidden chests. Two of six sites open each day at 00:00 UTC. Track a hint to get a trail. | 60 coins |
| Twin vault | Deliver 1–2 rubies from Gold Bank to Home Plaza. | 100 coins |

Each chest also pays 20 coins, and each successful ruby run pays 35 coins.
A three-chest week needs visits on at least two days. The board keeps completed
progress through rebirth and reload. Finish a ruby run before leaving the game.

The Twin Vault opens directly into a solo puzzle. Your NPC lookout sends three
signals. Match each shape by tapping it or pressing **A**, **S** or **D**.
There is no timer. A mistake leaves the current lock open for another attempt.
Once all three are solved, follow the green trail and hold Use at the Plaza
drop. If a guard catches you, return to the vault.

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

With the development server running, open `/tests/runs.html` to watch a keyboard
movement replay beside a 390 × 844 touch-control replay. Both start from fresh
game state. The runners follow a navigation path to each Sun Key and hold the
interaction until the game awards it. At the Deep Vault bridge they wait for the
Warden to move east. Capture sends them back to the plaza with their keys intact.
The strip above each view reports the pickups and simulation time.

Use `/tests/runs.html?journey` for the tutorial, all four keys and the weekly
board in both layouts. Choose Track on a weekly job to walk its route. Match
the three Twin Vault signals yourself and check the counters above each view.
These runs also skip the saved playtime used for automatic guide hints.

Use `/tests/runs.html?heist` for a side-by-side check of the first relic and pedestal tutorial. Once the vault
earns enough cash, the player walks to the Vault Egg booth. Select Hatch to test
the reveal and take over movement. Use `/tests/phone.html` to compare portrait
and landscape controls. These development runs bypass local and cloud game
saves. The game still uses the browser’s guide
and vibration preferences. A phone-sized window is useful for layout checks,
but a physical phone is needed to measure GPU performance and vibration.

For endgame checks, `/?islandRun=crew` starts with four keys and test money.
The runner walks to the lock. Match the three prompts to test the
return trip. Track a secret in the weekly board to test the chest route.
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
