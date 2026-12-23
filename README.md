# ECLIPSE DUEL

An original 2D side-view anime boss-duel fighting game built with **Phaser 3**, **TypeScript**, **Vite**, and the **RUN.world SDK** (`@series-inc/rundot-game-sdk`).

## Features

- **4 Playable Fighters & Roles:**
  - **KAIRO (`ASSASSIN`)** — Fast twin daggers, cross-up *Shadow Blink*, and *Eclipse* flurry ultimate.
  - **BREN (`VANGUARD`)** — Heavy gauntlet strikes, armored *Shield Bash*, and *Crater* sky-pillar ultimate.
  - **LYRA (`MAGE`)** — Ranged astral star bolts, *Orbit* gravity launcher, and *Supernova* beam.
  - **VEX (`SUMMONER`)** — Long-reach scythe sweeps, *Wraith* spectral ally summon, and lifesteal *Reap*.
- **2D Fighting Mechanics:** Ground & air combos, double-jumping, flash-dashing with i-frames, wall-bounces, hitstop, **Guard & Perfect Parry**, and Awakening Ultimates.
- **Evolving Boss Ladder:** Battle **Garrick**, **Seraphina**, **Orin**, and **Vorath**. Both fighters and bosses level up mid-fight as battle gauges charge.
- **Mobile & Desktop Controls:** Supports both on-screen arcade touch buttons and keyboard (`A/D` move, `W` jump, `S` guard/parry, `Space/J` strike, `Shift/K` dash, `E` skill, `R` ultimate).

## Project Structure

```text
src/
  main.ts               # Phaser bootstrap + RUN lifecycle hooks
  style.css             # Responsive viewport styling
  game/
    types.ts            # Fighter, boss, and progress types
    constants.ts        # Roster specs, boss ladder, and stage constants
    fighterRig.ts       # Procedural articulated anime character renderer
    sound.ts            # Web Audio synthesized combat SFX
    storage.ts          # RUN appStorage persistence + analytics helpers
    ui.ts               # VS fighting HUD, combo badge, and roster overlays
  scenes/
    BootScene.ts        # Initial boot transition
    FightScene.ts       # Core 2D combat loop, parry, boss AI, and level-ups
```

## Scripts

```bash
npm install
npm run dev       # Start local Vite dev server
npm run build     # Type-check with tsc and build ./dist
npm run preview   # Preview production build locally
```

## Deploying to RUN.world

```bash
rundot login
rundot init --name "Eclipse Duel" --orientation Portrait
npm run build
rundot deploy
```
