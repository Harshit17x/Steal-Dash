# Bag and shop checks

Use **More** to open the Bag. The five illustrated shortcuts show the currently
equipped shirt, pants, hat, trail and aura. Each opens its own category.
The top row shows cash, coins, diamonds, the shoe speed rating, the rebirth
multiplier and the active gadget. A borrowed cloak temporarily overrides
the saved gadget.

| Menu entry | What the player gets | What to check |
| --- | --- | --- |
| Heist board | Weekly goals after all four Sun Keys | The three bonuses and 10-diamond completion award pay once per week. Claim the weekly pet and aura on the board before Monday UTC. The first crown delivery each week pays 200 coins and five diamonds. |
| Vault House | Floor and wing upgrades | Room cards show their effect, cost and floor or rebirth requirements. |
| Vault Shop | Gadgets, temporary boosts and gear | Owned equipment can be selected again for free. See the gadget table below. |
| Shoe Shop | Speed upgrades and later dash capacity | The rating rises by 5 per level. Actual speed gains are 4 percentage points per level through level 10, then 1.5 through level 25. The maximum bonus is 62.5%. |
| Aura Shop | Six coin rings and two weekly rings | Buying equips the ring. Switching owned rings or removing one is free. Auras have no effect on speed or stealth. |
| Book & Quests | Relic discoveries, milestones and quest rewards | The nine relics have different silhouettes. Claim completed quests here. Weekly job currency pays automatically. Claim the pet and aura separately. |
| Black Market | Four offers per five-minute rotation | A reroll costs 35 coins. Stale purchases, duplicate purchases and already-owned cosmetics cannot charge the player. |
| Daily Chest | Cash scaled by rebirth, plus streak rewards | Days 3–4 give one diamond, days 5–6 give three, and day 7 onward gives five and a Diamond pet each day. |
| Leaderboard | Arena income rankings and raid controls | The other seven residents are simulated rivals. |
| Rebirth | Higher permanent relic income and five diamonds | Cash, pads, plot expansion, carried loot and pedestal relics reset. Pets, equipment, house rooms, keys and weekly progress survive. The first rebirth unlocks the crown. |
| Emote | Plays the runner's emote | Closes the menu first. The keyboard shortcut is G. |
| Map | Toggles the minimap | The separate map button beside the key tracker opens the island overview. |

## Gadget and aura prices

| Gadget | Cash | Action | Recharge |
| --- | ---: | --- | ---: |
| Sonic Dash | 800 | Burst forward for 0.28 seconds | 4 s |
| Holo-Decoy | 4,500 | Distract the Warden for 5 seconds | 14 s |
| Vault Grapple | 12,000 | Pull toward a nearby anchor over 0.45 seconds | 8 s |
| Ghost Cloak | 32,000 | Turn invisible for 4.5 seconds | 18 s |

The coin shop sells three minutes of double income for 60 coins and a
three-minute Ghost Cloak trial for 90 coins. The trial gives access to the
gadget. Each activation still has its own duration and cooldown. Repeat purchases
extend the session timer. The shop blocks trial purchases once you own the cloak.

| Aura | Coins | Preview |
| --- | ---: | --- |
| No Aura | 0 | Crossed-out ring |
| Mint Pulse | 40 | Emerald |
| Volt Orbit | 85 | Bolt |
| Gilded Halo | 150 | Stars |
| Solar Flare | 240 | Flame |
| Void Nebula | 360 | Crescent |
| Prism Crown | 520 | Crown |
| Solstice | Sun Lynx week | Sunburst |
| Eclipse | Lunar Owl week | Eclipsed sun |

Weekly auras unlock with the matching pet. Repeat auras convert to ten
diamonds. You can equip an earned aura from the shop at any time.

## Eggs and Black Market

The Vault Egg hatches immediately. Cyber and Mythic Eggs take 10 and 30
minutes respectively. Market egg purchases start the same timers directly.
Claim in **Pets** when ready, or spend three diamonds to skip a running timer
when ads are off. Each claim removes only the purchased egg. The pet cards
and reveal use the same variant multiplier for income and speed. Other
abilities keep their base strength.

A market voucher records a normal discovery and pays 25 times that relic's
base income once. It does not add a pedestal relic. A market outfit unlocks
and equips immediately. The mystery slot awards the displayed boost, coins
or diamonds.

## Verification scope

The regression tests cover the 12 menu actions, five shortcuts, SVG differences,
aura prices and re-equipping, timed egg claims, market purchase guards, pet
variants, daily rewards and weekly progression. The route tests use the arena
collision data, player controller and interaction holds. The browser checks
used a temporary game with four keys, including a real Mint Pulse purchase
with test coins. Phone checks used portrait and landscape
browser frames. Physical touch controls, vibration and device performance still
need hardware testing.
