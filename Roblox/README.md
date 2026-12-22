# Resonance • Roblox Battlegrounds

## Open in Studio

Open **Resonance.rbxlx** from Roblox Studio using File → Open from File. Use Play (F5), not Run, to create a local player. A flat training platform, spawn and mint-colored training dummy are included. The dummy is invincible, displays its full HP bar and returns after displacement. Add a part named `DummySpawn` to Workspace to move its starting spot.

For an existing experience, insert the three models once in Edit mode. Put the **Combat** folder from ReplicatedStorage.rbxmx inside ReplicatedStorage. Put **CombatServer** from ServerScriptService.rbxmx inside ServerScriptService. Put **CombatClient** from StarterPlayerScripts.rbxmx inside StarterPlayer → StarterPlayerScripts. Remove previous copies first to prevent duplicate controllers. Use a normal Roblox humanoid avatar with HumanoidRootPart and Motor6D joints. Keep TextChatService chat enabled.

The source folders also map through default.project.json for Rojo. The server creates CombatInput and CombatVFXEvent automatically. No plugins, packages or uploaded animations are necessary. All 14 scripts appear below in dependency order in CompleteSource.md.

## Controls

- Hold or click mouse button 1 for a four-hit string. Hold F to block. Tap F within 150 ms of a blockable hit to parry. Guard breakers bypass parries. A new parry window requires 450 ms between guard starts.
- Press Q with movement input to dash. Q during stun or ragdoll uses the independent 20-second escape cooldown and grants 300 ms of immunity.
- Use 1–4 for skills and G at 100 meter. Damage dealt earns one meter point per HP. Damage taken earns 0.65 per HP.
- In chat use `/char Brawler`, `/char Blade`, `/char Vanguard` or `/char Arcanist`. Switching requires idle state and a two-second switch interval. Finish active buffs and snares first. The switch preserves health percentage and slot cooldowns and resets meter.
- Set DEBUG_HITBOXES to false in Spatial to hide Studio query boxes. Red boxes show the broad spatial query. Radius, cone, obstruction, immunity and hit deduplication checks can narrow the final targets.

## Implementation notes

The client predicts local poses and keeps one buffered input for 240 ms. The server checks the sender, current character, sequence, rate, state, cooldowns and meter. It chooses the moves, targets and damage. Acknowledgments correct rejected predictions. Server time drives active windows and HUD cooldowns. Nearby clients within 180 studs receive presentation events. A guard break and ragdoll can overlap. The longer incapacitation determines recovery.

The Arcanist snare lands up to 15 studs ahead and ticks five times. Vanguard's activation stomp pushes without dealing damage. Colossus resists ordinary M1 flinches but the fourth-hit finisher still knocks down. Crimson Tempo uses a 60-degree half-angle and 80 ms of local visual hitstop. The server simulation keeps running. The arc, streak, rune, sphere, impact and ring visuals are procedural. Placeholder animation and sound IDs live in AssetConfig. Procedural poses work with the zero IDs. The built-in parry ping is the only default audio. Replace zero sound IDs with authorized uploads for additional sounds. Tune move timings alongside replacement clips.

## Studio acceptance checks

1. Play on a baseplate. Check the dummy, Brawler's 100 HP, four slots and idle state. Hold M1. Confirm four 4-point hits, knockdown, recovery and a new string after a one-second pause. Check directions with W/A/S/D and Q.
2. Start a server with two clients. Block an incoming Brawler jab for 0.8 damage and no push. Time a fresh block for zero damage and attacker stun. Block Meteor Dash for 18 damage and a 1.5-second guard break. Escape during stun and again during ragdoll after the 20-second cooldown.
3. Test Rising Uppercut, Ground Slam and five Flurry Barrage hits. Charge Titan Surge on the dummy. Verify 25 HP of healing capped at max, speed 22 and 5 damage per jab for 15 seconds.
4. Switch to Blade. Verify 95 max HP, Crescent Wave stopping at walls, Phantom Step behind the nearest opponent, piercing movement, two 9-point spin hits and the 35-point cone ultimate.
5. Switch to Vanguard. Verify the 0.4-second hold and throw, Earthshatter line, charge carry and melee counter. Test escaping from the carry. Check enlarged boxes and armor during Colossus.
6. Switch to Arcanist. Verify the orb explosion, five 2-point rune ticks, radial repel, half-second beam charge and 0.8-second Supernova warning. Stand behind a solid wall to test line of sight.
7. Reset characters during a grab, buff and ragdoll. Repeat with R6 and R15. Check Studio Output for errors and inspect for leftover constraints, highlights, connections or duplicate HUDs. Confirm subsequent inputs still work and target joints recover.
