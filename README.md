# Steal & Dash

A fast-paced 3D arcade game where you sprint, sneak, and steal your way through guarded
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

## Tech Stack

| Concern    | Choice                    |
| ---------- | ------------------------- |
| Language   | TypeScript                |
| Renderer   | Three.js                  |
| Build tool | Vite                     |
| Testing    | Vitest (+ jsdom)          |
| Assets     | glTF/GLB with Draco compression |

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
