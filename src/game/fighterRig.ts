import Phaser from 'phaser';
import type { FighterState, WeaponVisual } from './types';

export interface RigAppearance {
  weapon: WeaponVisual;
  accentColor: number;
  bodyColor: number;
  trimColor: number;
  scale: number;
  isBoss?: boolean;
}

export class FighterRig {
  public readonly container: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly auraGfx: Phaser.GameObjects.Graphics;
  private readonly bodyGfx: Phaser.GameObjects.Graphics;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  private appearance: RigAppearance;

  constructor(scene: Phaser.Scene, x: number, y: number, appearance: RigAppearance) {
    this.appearance = { ...appearance };
    this.container = scene.add.container(x, y).setDepth(40);
    this.shadow = scene.add.ellipse(0, 4, 72 * appearance.scale, 18, 0x000000, 0.55);
    this.auraGfx = scene.add.graphics();
    this.bodyGfx = scene.add.graphics();
    this.fxGfx = scene.add.graphics();
    this.container.add([this.shadow, this.auraGfx, this.bodyGfx, this.fxGfx]);
  }

  public setAppearance(appearance: RigAppearance): void {
    this.appearance = { ...appearance };
    this.shadow.setDisplaySize(72 * appearance.scale, 18);
  }

  public destroy(): void {
    this.container.destroy();
  }

  public render(opts: {
    x: number;
    y: number;
    groundY: number;
    facing: 1 | -1;
    state: FighterState;
    timeSec: number;
    comboStep: number;
    level: number;
    hitFlash: boolean;
    shield: number;
    windupProgress: number;
  }): void {
    const { x, y, groundY, facing, state, timeSec, comboStep, level, hitFlash, shield, windupProgress } = opts;
    const s = this.appearance.scale;

    this.container.setPosition(x, y);
    const airHeight = Math.max(0, groundY - y);
    this.shadow.setPosition(0, airHeight + 4);
    const shadowScale = Math.max(0.45, 1 - airHeight / 420);
    this.shadow.setScale(shadowScale, shadowScale);

    this.auraGfx.clear();
    this.bodyGfx.clear();
    this.fxGfx.clear();

    // Level-Up / Awakened Aura Flames
    if (level >= 2 || state === 'ultimate') {
      const auraCount = level >= 3 || state === 'ultimate' ? 9 : 5;
      const auraColor = level >= 3 ? 0xf43f5e : this.appearance.accentColor;
      this.auraGfx.fillStyle(auraColor, 0.24);
      this.auraGfx.fillEllipse(0, -58 * s, 74 * s, 118 * s);
      for (let i = 0; i < auraCount; i++) {
        const phase = timeSec * 7 + i * 1.3;
        const ox = Math.sin(phase) * (24 * s);
        const h = (52 + Math.cos(phase * 1.4) * 18) * s * (level >= 3 ? 1.25 : 1);
        this.auraGfx.fillStyle(auraColor, 0.42);
        this.auraGfx.fillTriangle(
          ox - 12 * s,
          -10 * s,
          ox + 12 * s,
          -10 * s,
          ox + Math.sin(phase * 0.7) * 8 * s,
          -10 * s - h,
        );
      }
    }

    // Shield Barrier Ring
    if (shield > 0) {
      this.fxGfx.lineStyle(3, 0x34d399, 0.85);
      this.fxGfx.strokeCircle(0, -56 * s, 54 * s);
      this.fxGfx.fillStyle(0x10b981, 0.12);
      this.fxGfx.fillCircle(0, -56 * s, 54 * s);
    }

    const bodyColor = hitFlash ? 0xffffff : this.appearance.bodyColor;
    const trimColor = hitFlash ? 0xffffff : this.appearance.trimColor;
    const accent = hitFlash ? 0xffffff : this.appearance.accentColor;

    // Pose Kinematics
    let torsoLean = 0.08 * facing;
    let bobY = Math.sin(timeSec * 4.5) * 2.5 * s;
    let legStride = 0;
    let armAngle = facing === 1 ? 0.35 : Math.PI - 0.35;

    if (state === 'walk') {
      torsoLean = 0.24 * facing;
      bobY = Math.abs(Math.sin(timeSec * 12)) * -4 * s;
      legStride = Math.sin(timeSec * 12) * 20 * s;
      armAngle = facing === 1 ? 0.55 : Math.PI - 0.55;
    } else if (state === 'jump') {
      torsoLean = 0.14 * facing;
      bobY = -4 * s;
      legStride = 14 * s;
      armAngle = facing === 1 ? -0.4 : Math.PI + 0.4;
    } else if (state === 'dash') {
      torsoLean = 0.45 * facing;
      legStride = 24 * s;
      armAngle = facing === 1 ? 2.6 : Math.PI - 2.6;
    } else if (state === 'hitstun') {
      torsoLean = -0.35 * facing;
      bobY = 3 * s;
      armAngle = facing === 1 ? -1.1 : Math.PI + 1.1;
    } else if (state === 'guard') {
      torsoLean = -0.05 * facing;
      armAngle = facing === 1 ? -0.95 : Math.PI + 0.95;
    } else if (state === 'windup') {
      torsoLean = -0.18 * facing;
      armAngle = facing === 1 ? -1.85 : Math.PI + 1.85;
    } else if (state === 'attack' || state === 'skill' || state === 'ultimate') {
      torsoLean = 0.32 * facing;
      legStride = 18 * s;
      if (comboStep === 0) armAngle = facing === 1 ? 0.1 : Math.PI - 0.1;
      else if (comboStep === 1) armAngle = facing === 1 ? -0.45 : Math.PI + 0.45;
      else armAngle = facing === 1 ? 0.45 : Math.PI - 0.45;
    }

    // Flowing Scarf / Cape
    const wave = Math.sin(timeSec * 8) * 10 * s;
    const capeLen = (state === 'dash' ? 58 : 42) * s;
    this.bodyGfx.fillStyle(trimColor, 0.92);
    this.bodyGfx.fillTriangle(
      -facing * 6 * s,
      -82 * s + bobY,
      -facing * capeLen,
      -42 * s + wave + bobY,
      -facing * (capeLen * 0.72),
      -18 * s - wave * 0.5 + bobY,
    );

    // Legs
    this.bodyGfx.lineStyle(11 * s, 0x090d16, 1);
    this.bodyGfx.beginPath();
    this.bodyGfx.moveTo(-8 * s, -42 * s + bobY);
    this.bodyGfx.lineTo(-10 * s - legStride, 0);
    this.bodyGfx.moveTo(8 * s, -42 * s + bobY);
    this.bodyGfx.lineTo(10 * s + legStride, 0);
    this.bodyGfx.strokePath();

    // Boots trim
    this.bodyGfx.fillStyle(accent, 0.9);
    this.bodyGfx.fillCircle(-10 * s - legStride, -2, 5.5 * s);
    this.bodyGfx.fillCircle(10 * s + legStride, -2, 5.5 * s);

    // Torso & Armor Silhouette
    const shoulderX = Math.sin(torsoLean) * 26 * s;
    const torsoTopY = -88 * s + bobY;
    const torsoBotY = -40 * s + bobY;

    this.bodyGfx.fillStyle(bodyColor, 1);
    this.bodyGfx.fillPoints(
      [
        { x: shoulderX - 18 * s, y: torsoTopY },
        { x: shoulderX + 18 * s, y: torsoTopY },
        { x: 12 * s, y: torsoBotY },
        { x: -12 * s, y: torsoBotY },
      ],
      true,
    );
    this.bodyGfx.lineStyle(2.5 * s, accent, 0.95);
    this.bodyGfx.strokePoints(
      [
        { x: shoulderX - 18 * s, y: torsoTopY },
        { x: shoulderX + 18 * s, y: torsoTopY },
        { x: 12 * s, y: torsoBotY },
        { x: -12 * s, y: torsoBotY },
      ],
      true,
    );

    // Head & Glowing Eyes
    const headX = shoulderX + facing * 3 * s;
    const headY = torsoTopY - 17 * s;
    this.bodyGfx.fillStyle(0x0b0f1c, 1);
    this.bodyGfx.fillCircle(headX, headY, 15 * s);
    this.bodyGfx.lineStyle(2.5 * s, trimColor, 1);
    this.bodyGfx.strokeCircle(headX, headY, 15 * s);

    // Boss Horned Crown / Hero Crest
    if (this.appearance.isBoss) {
      this.bodyGfx.fillStyle(accent, 1);
      this.bodyGfx.fillTriangle(headX - 8 * s, headY - 10 * s, headX, headY - 30 * s, headX + 8 * s, headY - 10 * s);
    }

    // Glowing Eye Visor
    this.bodyGfx.fillStyle(accent, 1);
    this.bodyGfx.fillRect(headX + facing * 3 * s, headY - 3 * s, facing * 9 * s, 4 * s);

    // Weapon Hand
    const handX = shoulderX + facing * 14 * s + Math.cos(armAngle) * 16 * s;
    const handY = torsoTopY + 12 * s + Math.sin(armAngle) * 16 * s;
    this.drawWeapon(handX, handY, armAngle, s, accent, trimColor);

    // Guard Barrier Hexagon
    if (state === 'guard') {
      this.fxGfx.lineStyle(3.5, 0x38bdf8, 0.95);
      this.fxGfx.fillStyle(0x22d3ee, 0.22);
      const gx = facing * 36 * s;
      const gy = -58 * s;
      this.fxGfx.fillRoundedRect(gx - 12 * s, gy - 42 * s, 24 * s, 84 * s, 8);
      this.fxGfx.strokeRoundedRect(gx - 12 * s, gy - 42 * s, 24 * s, 84 * s, 8);
    }

    // Boss Windup Red Warning Glint
    if (state === 'windup') {
      const tipX = handX + Math.cos(armAngle) * 34 * s;
      const tipY = handY + Math.sin(armAngle) * 34 * s;
      const pulseR = (10 + windupProgress * 18) * s;
      this.fxGfx.fillStyle(0xff2e63, 0.35);
      this.fxGfx.fillCircle(tipX, tipY, pulseR);
      this.fxGfx.lineStyle(2.5, 0xff2e63, 1);
      this.fxGfx.strokeCircle(tipX, tipY, pulseR);
    }
  }

  private drawWeapon(
    hx: number,
    hy: number,
    angle: number,
    s: number,
    accent: number,
    trim: number,
  ): void {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const px = -dy;
    const py = dx;

    switch (this.appearance.weapon) {
      case 'daggers': {
        this.bodyGfx.fillStyle(accent, 1);
        this.bodyGfx.fillTriangle(
          hx,
          hy,
          hx + dx * 42 * s + px * 5 * s,
          hy + dy * 42 * s + py * 5 * s,
          hx + dx * 32 * s - px * 5 * s,
          hy + dy * 32 * s - py * 5 * s,
        );
        break;
      }
      case 'gauntlet': {
        this.bodyGfx.fillStyle(trim, 1);
        this.bodyGfx.fillCircle(hx + dx * 10 * s, hy + dy * 10 * s, 14 * s);
        this.bodyGfx.lineStyle(2.5 * s, accent, 1);
        this.bodyGfx.strokeCircle(hx + dx * 10 * s, hy + dy * 10 * s, 14 * s);
        break;
      }
      case 'staff': {
        this.bodyGfx.lineStyle(4.5 * s, 0x94a3b8, 1);
        this.bodyGfx.beginPath();
        this.bodyGfx.moveTo(hx - dx * 18 * s, hy - dy * 18 * s);
        this.bodyGfx.lineTo(hx + dx * 52 * s, hy + dy * 52 * s);
        this.bodyGfx.strokePath();
        this.bodyGfx.fillStyle(accent, 1);
        this.bodyGfx.fillCircle(hx + dx * 54 * s, hy + dy * 54 * s, 8 * s);
        break;
      }
      case 'scythe': {
        this.bodyGfx.lineStyle(4.5 * s, 0x64748b, 1);
        this.bodyGfx.beginPath();
        this.bodyGfx.moveTo(hx - dx * 22 * s, hy - dy * 22 * s);
        this.bodyGfx.lineTo(hx + dx * 60 * s, hy + dy * 60 * s);
        this.bodyGfx.strokePath();
        this.bodyGfx.fillStyle(accent, 1);
        this.bodyGfx.fillTriangle(
          hx + dx * 58 * s,
          hy + dy * 58 * s,
          hx + dx * 42 * s + px * 32 * s,
          hy + dy * 42 * s + py * 32 * s,
          hx + dx * 52 * s + px * 8 * s,
          hy + dy * 52 * s + py * 8 * s,
        );
        break;
      }
      case 'halberd': {
        this.bodyGfx.lineStyle(5 * s, 0x94a3b8, 1);
        this.bodyGfx.beginPath();
        this.bodyGfx.moveTo(hx - dx * 24 * s, hy - dy * 24 * s);
        this.bodyGfx.lineTo(hx + dx * 68 * s, hy + dy * 68 * s);
        this.bodyGfx.strokePath();
        this.bodyGfx.fillStyle(trim, 1);
        this.bodyGfx.fillTriangle(
          hx + dx * 68 * s,
          hy + dy * 68 * s,
          hx + dx * 46 * s + px * 22 * s,
          hy + dy * 46 * s + py * 22 * s,
          hx + dx * 46 * s - px * 8 * s,
          hy + dy * 46 * s - py * 8 * s,
        );
        break;
      }
      case 'rapier': {
        this.bodyGfx.lineStyle(4 * s, 0xe2e8f0, 1);
        this.bodyGfx.beginPath();
        this.bodyGfx.moveTo(hx, hy);
        this.bodyGfx.lineTo(hx + dx * 64 * s, hy + dy * 64 * s);
        this.bodyGfx.strokePath();
        this.bodyGfx.fillStyle(accent, 1);
        this.bodyGfx.fillCircle(hx, hy, 7 * s);
        break;
      }
      case 'greatsword': {
        this.bodyGfx.fillStyle(0xe2e8f0, 1);
        this.bodyGfx.fillPoints(
          [
            { x: hx + px * 7 * s, y: hy + py * 7 * s },
            { x: hx - px * 7 * s, y: hy - py * 7 * s },
            { x: hx + dx * 76 * s - px * 4 * s, y: hy + dy * 76 * s - py * 4 * s },
            { x: hx + dx * 84 * s, y: hy + dy * 84 * s },
            { x: hx + dx * 76 * s + px * 4 * s, y: hy + dy * 76 * s + py * 4 * s },
          ],
          true,
        );
        this.bodyGfx.lineStyle(2.5 * s, accent, 1);
        this.bodyGfx.strokeLineShape(new Phaser.Geom.Line(hx, hy, hx + dx * 78 * s, hy + dy * 78 * s));
        break;
      }
    }
  }
}
