# Resonance combat

The browser and Node server share the same simulation in `public/combat.mjs`. In PvP the server accepts controls, runs 60 simulation steps per second and sends snapshots or deltas over WebSocket at 20 Hz. Practice and Battle 18 bots run the same code locally. The standalone HTML includes both local modes.

## State and timing

The server processes pending inputs and moves all actors before resolving attacks. States are Dead, Ragdolled, Stunned, UsingUltimate, Dashing, Attacking, Blocking and Idle. A 200 ms input buffer queues a skill during recovery. Evasive dash clears the hold, fall and stun and gives 300 ms of immunity. Meter gain is one point per damage dealt and 0.65 per damage taken. Switching preserves health percentage and cooldowns and clears meter.

The browser uses the move timings in Roblox/ReplicatedStorage/Combat/CharacterConfigs.luau with its own balance. Base move totals are 8–17. Ultimates and empowered move totals are 20–40. Multi-hit skills and four-hit basic strings count as one move each. Blocking, partial connections and remaining HP can reduce actual damage. Browser distances use 0.32 arena units per stud. Gravity, hit reactions and ragdoll recovery are browser approximations. Each cast has a startup, active interval and recovery. A seen set prevents duplicate hits while flurries, spins and snare ticks explicitly repeat. Projectiles test the distance travelled each tick. Obstacles block sight, and reach uses oriented boxes, cones or radial queries. Local Hitboxes shows the enclosing red query volumes.

## Client feedback

`CombatStream` rejects duplicate sequence IDs, immediately forwards personal confirmations and queues other events until the interpolated pose clock reaches them. Leaving clears subscriptions, queued events, camera pulses and playback history. `ImpactCamera` bounds translation and roll and decays to zero. Reduced motion disables these impulses. Sparks follow the attack direction and use the attacker's element color. The punch sound changes pitch by action. Web Audio synthesizes effects on the first user gesture without external clips.

Run `npm test` after changing timings. Run `npm run build:practice` to refresh the offline copy. Serve new modules through the allowlist in `server.mjs` and include shared browser modules in `build-practice.mjs`.

## Reference review

The implementation is original JavaScript. These Roblox resources informed the design.

- [RaycastHitbox](https://github.com/TeamSwordphin/raycastHitboxRbxl) informed attack windows and single-hit handling. The supplied RaycastHitboxV4 address was unavailable.
- [RbxCameraShaker](https://github.com/Sleitnick/RbxCameraShaker) informed camera impulses with separate translation and rotation.
- [Knit](https://github.com/Sleitnick/Knit) informed the split between simulation authority and client listeners.
- [Trove in RbxUtil](https://github.com/Sleitnick/RbxUtil/tree/main/modules/trove) informed cleanup on exit. The standalone Trove address was unavailable.
- [GoodSignal](https://github.com/stravant/goodsignal) informed listener connection and disconnection.

## Asset provenance

The game bundles one sample from [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds), distributed under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [mirror](https://github.com/nathannino/switch-ups-proto-public/tree/HEAD/Kenney%20Assets/Impact%20Sounds) supplied impactPunch_heavy_001.ogg and its accompanying License.txt in public/art/impact. The offline build embeds the sample.

Also reviewed the [OpenGameArt catalog](https://opengameart.org/art-search-advanced), [Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) and [Freesound Punch.wav](https://freesound.org/people/qubodup/sounds/482134/). No files from those libraries are bundled.
