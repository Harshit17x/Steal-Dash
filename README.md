# Steal & Dash

Steal a relic from Gold Bank, dodge the Warden, and make it back to Home Plaza. Every relic you put on display earns cash for your next run. Spend it on upgrades, gadgets, and pets, or take on a timed solo heist.

**Single-player 3D browser game** · Keyboard and mouse · Touch controls

[Quick start](#quick-start) · [Controls](#controls) · [Solo heists](#solo-heists) · [Weekly heists](#weekly-heists) · [Development](#development)

## The four islands

| Home Plaza · Pearl Run | Gold Bank · The Exact Take |
| :---: | :---: |
| [![Home Plaza island concept art](docs/zone-concepts/v1/00-home-plaza.png)](docs/zone-concepts/v1/00-home-plaza.png)<br>Collect three pearls. | [![Gold Bank island concept art](docs/zone-concepts/v1/01-gold-bank.png)](docs/zone-concepts/v1/01-gold-bank.png)<br>Balance the scales and steal the bullion. |

| Laser Hall · Circuit Breaker | Deep Vault · Phantom Archive |
| :---: | :---: |
| [![Laser Hall island concept art](docs/zone-concepts/v1/02-laser-hall.png)](docs/zone-concepts/v1/02-laser-hall.png)<br>Hack the breaker and grab the core. | [![Deep Vault island concept art](docs/zone-concepts/v1/03-deep-vault.png)](docs/zone-concepts/v1/03-deep-vault.png)<br>Switch between sun and moon bridges to reach the idol. |

*Island concept art. Select an image to see it at full size, or read the [design notes](docs/zone-concepts/v1/README.md) for the proposed layouts.*

## Quick start

Use Node.js 22.12 or newer and npm. From the repository root, run

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite (usually [localhost:5173](http://localhost:5173)). The game starts in Home Plaza.

### Your first run

1. **Find the bank.** Start on the green pad and cross the bridge to Gold Bank. Press `R` to show the route.
2. **Take a relic.** Hold `F` or tap and hold **Use** until the prompt fills. Watch for guards on the way back.
3. **Start earning.** Place the relic on a pedestal at your base in Home Plaza. Spend the income on upgrades.

The map button beside **Sun Keys** pauses the game and lets you preview each island. Select **Resume** or press `Esc` to return.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Move | `WASD` or arrow keys |
| Jump | `Space` |
| Dash | `Q` |
| Interact | `F` (hold when prompted) |
| Use equipped gadget | `E` or `Shift` |
| Show route | `R` |
| Orbit or zoom | Drag or scroll the mouse wheel |
| Center camera behind player | `C` |

> **Laser crossings** — Cross on teal. Amber means a beam is charging. Red and pink beams are live.

### Sun Key hunt

Open **Sun Keys → Track** to hunt for one key on each island. When you're carrying a relic or escaping a chase, the guide prioritizes your escape. Key progress survives rebirth.

| Key | Reward |
| --- | --- |
| First | Blocky Pup |
| Second and third | 3 diamonds each |
| Fourth | Restored fountain, Golden Cyber Falcon, and access to weekly heists |

## Solo heists

Open **Bag → Island heists**, choose a heist from the island map, or use the
floating prize at a waterfront entrance. You can try any of these solo courses
before completing the Sun Key hunt. Finish a current vault run or escape first.
Each heist returns you to your starting spot. Your normal equipment stays home.

| Island | Job | Guardian | Escape timer | Par | First clear | Aura |
| --- | --- | --- | --- | --- | --- | --- |
| Home Plaza | Pearl Run | Captain Claw | 12 s | 52 s | 20 coins | Pearl Tide |
| Gold Bank | The Exact Take | The Treasurer | 11 s | 55 s | 30 coins | Mint Mark |
| Laser Hall | Circuit Breaker | Grid Eye | 10 s | 65 s | 40 coins | Volt Loop |
| Deep Vault | Phantom Archive | Veil Queen | 9 s | 75 s | 50 coins | Veil Wisp |

<details>
<summary><strong>Course tips, guardian moves, and clean escape rewards</strong></summary>

1. Open two gold seals along the randomized path. Hold Jump at white takeoff
   lines. Press **F** or tap the action button to unlock, hack or shift a seal.
   Orange platforms and lit moon and sun stones collapse underfoot.
2. Beat the guardian. A miss costs up to one round.
   - **Storm deck** — Follow Captain Claw's drifting life ring. Be on the deck inside the ring when each of the three waves hits.
   - **Coin press** — Run to the Treasurer's two lit safes in order. Press **F** or tap **Lock** at each before the press slams. Repeat for three pairs.
   - **Switchyard** — Look for the wall that lights up. Jump over Grid Eye's beam as it crosses your position. Survive four sweeps from different sides.
   - **Mirror court** — Watch the Veil Queen light up the floor. Repeat each sequence by standing on the symbols and pressing **F** or tapping **Cast**. The sequences grow from two symbols to four.
3. Run forward to start the escape timer. Reach the checkered flag to earn a
   permanent aura. Equip it on the results board or in the Aura Shop.

The par clock starts on your first move or action. A fall returns you to the
last checkpoint on the same layout. A failed escape restarts at the arena with
the guardian defeated. **Retry** rolls a new layout. **Leave** returns to the
plaza or your previous spot without awarding the prize.

Clearing all four jobs earns 15 diamonds. Finish at or below par without a
checkpoint reset to earn a second coin payout on that job. Both payouts are
one-time rewards. Four clean escapes unlock the **Golden sail** in **Bag → Vault display**. Short-course times stay in the save with the original medals
and payouts. The first long-course escape starts a separate best time.

</details>

## Weekly heists

Collect all four Sun Keys to unlock the weekly board.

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

<details>
<summary><strong>Twin Vault codes and escape routes</strong></summary>

At the Gold Bank safe, reveal a three-shape code, then a five-shape code.
Memorize each row and repeat it from left to right once it disappears. Tap
the shapes or press **A**, **S** and **D**. Two mistakes or timeouts set off
the alarm and lock the safe for seven seconds.

Take the ruby to the green Plaza drop and hold **F** or **Use**. Open **Run options** to change the trail during your escape. You can bank 35 coins, stop at
the Amber safe for 80 total, or risk the Ice safe for 150 total. Extra thefts
and time spent carrying loot raise your wanted level up to five. Guards react
faster and pursue farther. Capture costs the entire unbanked haul.

- Run home directly to keep the full haul.
- Ride the Gold Bank lift, jump both gaps and take the zipline for 25 extra coins.
- Use the bank tunnel or the Deep Vault chute to clear your wanted level for
  15 coins from the haul.

The shortcuts and zipline still require a hand-in at the green drop. Weekly
progress survives rebirth and reload. Finish an active run before leaving.

</details>

<details>
<summary><strong>Eclipse Crown boss fight</strong></summary>

Track the solo boss on the board. Challenge the Warden at the Deep Vault throne
and hold **F** or **Use** at three seals in order within 45 seconds. Leave the
red ring before it closes or lose six seconds. Taking the crown ends the timer
and alerts the guards. Deliver the crown for 200 coins and five diamonds on
the first win each week, then 80 coins per replay. This is separate from the
three weekly goals.

</details>

See [Bag and shop checks](docs/bag/README.md) for equipment, prices and rewards.

## Development

The game uses **TypeScript** and **Three.js** with a fixed-timestep loop, Draco-compressed GLB models, and the CrazyGames SDK for gameplay events and portal saves. Ads are disabled for [Basic Launch](launch/crazygames/README.md). **Vite** builds the game. **Vitest** and **jsdom** power the test suite.

### Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server with hot reload. |
| `npm test` | Run the full test suite once. |
| `npm run courses:check` | Run the parkour course tests. |
| `npm run build` | Type-check, build for production, and fail if the asset budget is exceeded. |
| `npm run preview` | Serve the production build locally after building. |
| `npm run package:basic` | Build, check and package the playable ZIP for CrazyGames using Python 3.9 or newer. |
| `npm run check-budget` | Check the existing build against the asset budget. |
| `npm run sync-draco` | Copy Draco decoders into `public/draco/`. |

### Local playtests

Run `npm run dev` and open these paths on the development server. The fixtures bypass local and cloud game saves. Browser guide and vibration preferences still apply.

| Path | What to check |
| --- | --- |
| `/tests/runs.html` | Compare keyboard and portrait touch replays of the four-key hunt. |
| `/tests/runs.html?heist` | Follow the first relic tutorial and select **Hatch** at the Vault Egg booth. |
| `/tests/runs.html?jobs` | Compare all four solo heists on desktop and mobile. |
| `/tests/arenas.html` | Watch all four bosses with keyboard, portrait touch and landscape touch replays side by side. |
| `/tests/runs.html?journey` | Play through the tutorial, key hunt, and weekly board. |
| `/tests/phone.html` | Compare portrait and landscape controls. Add `?jobs` for solo heists. |
| `/?islandRun=jobs&manual` | Start in the plaza with manual controls. Append `&touch=1` for touch controls. |
| `/?islandRun=crew` | Start with four keys and test money. Enter both Twin Vault codes manually. |
| `/?islandRun=parkour&course=0` | Inspect a course entrance. Change the index from `0` through `5`. |

<details>
<summary><strong>Replay behavior and timing reports</strong></summary>

- Set `HEIST_REPORT=1` in your environment and run `npm test -- tests/islandGame.test.ts` for simulated desktop and phone clear times. The test runs the game loop with a stub renderer.
- **Solo heists** — The strip shows times and missed landings. The board becomes interactive after the fourth escape.
- **Sun Keys** — Both runners start fresh, follow the route, and hold the interaction at each key. They wait for the Warden to move east at Deep Vault. Capture returns them to the plaza with collected keys. The strip reports pickups and simulation time.
- **Journey** — Track a builder or ruby job for automatic routing. Enter codes and search for stashes manually. This run skips saved playtime for guide hints.
- **Phone checks** — Use `/tests/phone.html?crew` or `/tests/phone.html?course=0` for side-by-side comparisons. Test GPU performance and vibration on a physical phone. Use the regular game to try optional escape detours.

</details>

### Project structure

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
  dev/        Development replays and test fixtures
  styles/     Interface styles
public/       Models, textures, fonts, and Draco decoders
docs/         Island concepts and Bag checks
tests/        Vitest suites and browser playtests
scripts/      Build tooling and asset pipelines
```

## License

Private project. All rights reserved.
