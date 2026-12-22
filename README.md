# Resonance

A browser arena fighter set on Summit Court. Pick a fighter, run along a wall, and see if you can land a combo before somebody launches you into the reflecting pool.

## Jump in

Grab Node.js 24 and a desktop browser with WebGL. From the project folder, run

```sh
npm ci
npm start
```

Open [Summit Court](http://127.0.0.1:4173). Start with **Train with dummy**. Press Esc to reset the drill, show hitboxes, fill your ultimate, or turn on sparring from Easy to Expert.

Feeling brave? **Battle 18 bots** is a free-for-all. For PvP, everyone needs to open the same server address.

## Play online

- **Quick Play** drops you into the public arena with up to ten fighters.
- **1v1 Duel** pairs you with the next available challenger. Stay in the arena if you’re first.
- **Private Rooms** lets you host a free-for-all or a 1v1. Click **Copy code** below the minimap and send the six-character code to friends. Press Esc first if your mouse is captured. Friends choose Private Rooms, enter the code and click Join. The code expires when the room empties.

In a private room, only the host can click **Start round** or **Cancel countdown**. Press Esc to free the mouse. You need at least two connected fighters. If someone joins or leaves during the countdown, the host can start again when everyone’s ready. The next player takes over if the host leaves.

Quick Play and public duels count down automatically. Movement and attacks unlock on **FIGHT!**

You get three lives. Hold Tab to see everyone’s remaining lives. After your third KO you spectate. Last fighter standing wins, then everyone gets three fresh lives for the next round. Join after FIGHT! and you’ll watch until the next round.

A room code works only on the server that created it. For a LAN game, run `HOST=0.0.0.0 npm start` on macOS or Linux and share your computer’s LAN address on port 4173.

For offline practice and bot matches, run `npm run build:practice` and open `dist/Resonance.html`.

## Pick your fighter

| Fighter | Try this | Ultimate |
| --- | --- | --- |
| Brawler | Get in close, land three punches, then launch them with Rising Uppercut. | Titan Surge |
| Blade | Slip behind a guard with Phantom Step and follow up with sword strikes. | Crimson Tempo |
| Vanguard | Catch a rush with Tectonic Counter or grab them with Iron Grip. | Colossus Stance |
| Arcanist | Hold them in Gravity Snare and line up Astral Beam. | Supernova Domain |

## Default controls

| Input | What it does |
| --- | --- |
| WASD + mouse | Move and aim |
| Left click | Strike. Hold to chain M1s |
| F | Guard. Time it within 150 ms of impact for a perfect block |
| Q / Shift | Dash. Go forward for a 4-damage punch or steer a side dash with the camera |
| Space | Jump, double jump, or kick off a wall |
| C / Ctrl | Slide while running. Jump out to carry speed |
| 1–4 | Use a skill. Cooldowns range from 7 to 14 seconds |
| G | Use your ultimate at full meter |
| V / scroll wheel | Switch camera / zoom |
| Tab | Hold for scores |
| / | Switch fighters while idle, e.g. `/char Blade` |
| Esc / Alt+Enter | Release the mouse / toggle fullscreen |

Each of your two dash charges refills in 1.8 seconds. Evasive dash has its own 20-second cooldown. Open **Controls** for movement tips or **Keybinds** to remap inputs.

## Working on the game

Run `npm run lint`, `npm test`, `npm run build:practice`, then `npm run smoke`. The smoke checks use a simulated browser. Try a real match too, especially after changing rendering or sound.

The browser and server share [combat logic](public/combat.mjs). See [combat and asset notes](COMBAT.md) for the details. The [Roblox source](Roblox/README.md) and [Unity prototype](Unity/) are separate from the browser game.
