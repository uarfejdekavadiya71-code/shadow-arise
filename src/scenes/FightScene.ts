import Phaser from 'phaser';
import {
  BOSS_LADDER,
  COLORS,
  DECK_TOP,
  FLOOR_Y,
  GAME_HEIGHT,
  GAME_WIDTH,
  GRAVITY,
  HERO_ROSTER,
  JUMP_VEL,
  STAGE_LEFT,
  STAGE_RIGHT,
  STAGE_WIDTH,
} from '../game/constants';
import { FighterRig } from '../game/fighterRig';
import { sound } from '../game/sound';
import {
  getSafeAreaInsets,
  loadProgress,
  saveProgress,
  trackEvent,
  trackFunnel,
  triggerHaptic,
} from '../game/storage';
import type { BossSpec, FighterState, HeroId, SaveProgress } from '../game/types';
import { FightUI } from '../game/ui';

interface FighterActor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  state: FighterState;
  hp: number;
  maxHp: number;
  shield: number;
  shieldMs: number;
  level: number;
  xp: number;
  xpNeed: number;
  meter: number;
  comboStep: number;
  comboResetMs: number;
  cooldownMs: number;
  dashMs: number;
  dashCooldownMs: number;
  skillCooldownMs: number;
  invulnMs: number;
  hitstunMs: number;
  hitFlashMs: number;
  stateTimerMs: number;
  jumpsLeft: number;
  guardStartAt: number;
  rig: FighterRig;
}

interface BossActor extends FighterActor {
  spec: BossSpec;
  evoCharge: number;
  evolutions: number;
  windupTotalMs: number;
  windupKind: 'strike' | 'heavy' | 'ranged' | 'pillar';
  aiDecisionMs: number;
  targetX: number;
}

interface ArenaProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  fromPlayer: boolean;
  piercing: boolean;
  hitBoss: boolean;
  color: number;
  ttlMs: number;
  gfx: Phaser.GameObjects.Arc;
}

interface FlamePillar {
  x: number;
  timerMs: number;
  totalMs: number;
  fromPlayer: boolean;
  damage: number;
  color: number;
  gfx: Phaser.GameObjects.Graphics;
}

interface WraithAlly {
  x: number;
  y: number;
  ttlMs: number;
  cooldownMs: number;
  gfx: Phaser.GameObjects.Container;
}

interface PadButton {
  bg: Phaser.GameObjects.Arc;
  overlay: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
}

export default class FightScene extends Phaser.Scene {
  private ui!: FightUI;
  private progress: SaveProgress = {
    wins: 0,
    bestCombo: 0,
    bestScore: 0,
    lastHeroId: 'kairo',
  };

  private selectedHeroId: HeroId = 'kairo';
  private fightIndex = 0;
  private score = 0;
  private comboHits = 0;
  private comboDecayMs = 0;
  private maxComboRun = 0;
  private fightActive = false;
  private roundEnding = false;
  private hitstopMs = 0;

  private p1!: FighterActor;
  private boss!: BossActor;
  private slashGfx!: Phaser.GameObjects.Graphics;
  private stageEmbers: Array<{ dot: Phaser.GameObjects.Arc; speed: number }> = [];
  private projectiles: ArenaProjectile[] = [];
  private pillars: FlamePillar[] = [];
  private wraith: WraithAlly | null = null;

  // Touch & Keyboard Inputs
  private holdLeft = false;
  private holdRight = false;
  private holdGuard = false;
  private holdStrike = false;

  private strikeBtn!: PadButton;
  private dashBtn!: PadButton;
  private skillBtn!: PadButton;
  private ultBtn!: PadButton;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: {
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    j: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    k: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    u: Phaser.Input.Keyboard.Key;
    r: Phaser.Input.Keyboard.Key;
    i: Phaser.Input.Keyboard.Key;
  };

  constructor() {
    super('fight');
  }

  create(): void {
    this.input.addPointer(2);
    this.cameras.main.setBounds(0, 0, STAGE_WIDTH, GAME_HEIGHT);

    const insets = getSafeAreaInsets();
    const hudTop = Math.min(72, insets.top) + 12;

    this.drawStage();
    this.createActors();
    this.createArcadePad();
    this.setupKeyboard();

    this.ui = new FightUI(this, hudTop, {
      onToggleMute: () => {
        sound.toggleMute();
        this.refreshHud();
      },
      onSelectHero: (heroId) => {
        this.selectedHeroId = heroId;
        this.applyHeroToActor(heroId);
        this.refreshHud();
      },
      onStartFight: (heroId) => {
        this.selectedHeroId = heroId;
        this.fightIndex = 0;
        this.score = 0;
        this.maxComboRun = 0;
        this.startFight(0, true);
      },
      onNextFight: () => {
        this.fightIndex = Math.min(BOSS_LADDER.length - 1, this.fightIndex + 1);
        this.startFight(this.fightIndex, false);
      },
      onRetryFight: () => {
        this.startFight(this.fightIndex, false);
      },
      onOpenRoster: () => {
        this.fightActive = false;
        this.roundEnding = false;
        this.clearCombatFx();
        this.applyHeroToActor(this.selectedHeroId);
        this.ui.selectHero(this.selectedHeroId, false);
        this.ui.showStartOverlay();
        this.refreshHud();
      },
    });

    this.applyHeroToActor(this.selectedHeroId);
    this.loadBossIntoActor(0);
    this.refreshHud();

    void loadProgress().then((saved) => {
      this.progress = saved;
      this.selectedHeroId = saved.lastHeroId;
      this.applyHeroToActor(this.selectedHeroId);
      this.ui.selectHero(this.selectedHeroId, false);
      this.ui.setRecord(saved);
      this.refreshHud();
    });

    trackFunnel(2, 'arena_ready');
  }

  private drawStage(): void {
    // Deep Eclipse Sky
    this.add.rectangle(GAME_WIDTH / 2, DECK_TOP / 2, GAME_WIDTH, DECK_TOP, COLORS.bgNight).setScrollFactor(0);

    // Moonlit Eclipse
    const moon = this.add.circle(GAME_WIDTH / 2 + 40, 390, 118, 0x1e1b4b, 0.75).setScrollFactor(0.15).setDepth(2);
    moon.setStrokeStyle(4, COLORS.crimson, 0.65);
    this.add.circle(GAME_WIDTH / 2 + 32, 384, 96, 0x05060c, 0.95).setScrollFactor(0.15).setDepth(3);

    // Distant Temple Pillars (parallax)
    const pillars = this.add.graphics().setScrollFactor(0.5).setDepth(4);
    pillars.fillStyle(0x0f1526, 0.9);
    for (let px = 70; px <= STAGE_WIDTH; px += 190) {
      pillars.fillRect(px, 280, 48, FLOOR_Y - 280);
      pillars.lineStyle(2, 0x1e293b, 0.8);
      pillars.strokeRect(px, 280, 48, FLOOR_Y - 280);
    }

    // Arena Stone Floor
    this.add.rectangle(STAGE_WIDTH / 2, (FLOOR_Y + DECK_TOP) / 2, STAGE_WIDTH, DECK_TOP - FLOOR_Y, COLORS.stageFloor, 1).setDepth(10);
    this.add.rectangle(STAGE_WIDTH / 2, FLOOR_Y, STAGE_WIDTH, 4, COLORS.cyan, 0.75).setDepth(11);

    const floorLines = this.add.graphics().setDepth(11);
    floorLines.lineStyle(1.5, 0x1e293b, 0.85);
    for (let x = STAGE_LEFT; x <= STAGE_RIGHT; x += 68) {
      floorLines.moveTo(x, FLOOR_Y + 4);
      floorLines.lineTo(x - 24, DECK_TOP);
    }
    floorLines.strokePath();

    // Stage boundary walls
    this.add.rectangle(STAGE_LEFT - 14, FLOOR_Y - 220, 10, 460, COLORS.crimson, 0.35).setDepth(12);
    this.add.rectangle(STAGE_RIGHT + 14, FLOOR_Y - 220, 10, 460, COLORS.crimson, 0.35).setDepth(12);

    // Ambient embers
    for (let i = 0; i < 16; i++) {
      const dot = this.add.circle(
        Phaser.Math.Between(STAGE_LEFT, STAGE_RIGHT),
        Phaser.Math.Between(320, FLOOR_Y),
        Phaser.Math.FloatBetween(1.5, 3),
        i % 2 === 0 ? COLORS.cyan : COLORS.crimson,
        0.4,
      ).setDepth(6);
      this.stageEmbers.push({ dot, speed: Phaser.Math.FloatBetween(18, 42) });
    }

    this.slashGfx = this.add.graphics().setDepth(65);

    // Fixed Bottom Arcade Pad Dock
    const deck = this.add.rectangle(GAME_WIDTH / 2, (DECK_TOP + GAME_HEIGHT) / 2, GAME_WIDTH, GAME_HEIGHT - DECK_TOP, 0x090c17, 0.98)
      .setScrollFactor(0)
      .setDepth(180);
    deck.setStrokeStyle(1.5, 0x1e293b, 1);
    this.add.rectangle(GAME_WIDTH / 2, DECK_TOP, GAME_WIDTH, 2, COLORS.cyan, 0.45).setScrollFactor(0).setDepth(181);
  }

  private createActors(): void {
    const hero = HERO_ROSTER[this.selectedHeroId];
    const p1Rig = new FighterRig(this, 320, FLOOR_Y, {
      weapon: hero.weapon,
      accentColor: hero.accentColor,
      bodyColor: hero.bodyColor,
      trimColor: hero.trimColor,
      scale: 1,
    });

    this.p1 = {
      x: 320,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      facing: 1,
      state: 'idle',
      hp: hero.maxHp,
      maxHp: hero.maxHp,
      shield: 0,
      shieldMs: 0,
      level: 1,
      xp: 0,
      xpNeed: 50,
      meter: 0,
      comboStep: 0,
      comboResetMs: 0,
      cooldownMs: 0,
      dashMs: 0,
      dashCooldownMs: 0,
      skillCooldownMs: 0,
      invulnMs: 0,
      hitstunMs: 0,
      hitFlashMs: 0,
      stateTimerMs: 0,
      jumpsLeft: 2,
      guardStartAt: 0,
      rig: p1Rig,
    };

    const bossSpec = BOSS_LADDER[0];
    const foeRig = new FighterRig(this, 680, FLOOR_Y, {
      weapon: bossSpec.weapon,
      accentColor: bossSpec.accentColor,
      bodyColor: bossSpec.bodyColor,
      trimColor: bossSpec.trimColor,
      scale: bossSpec.scale,
      isBoss: true,
    });

    this.boss = {
      spec: bossSpec,
      x: 680,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      facing: -1,
      state: 'idle',
      hp: bossSpec.maxHp,
      maxHp: bossSpec.maxHp,
      shield: 0,
      shieldMs: 0,
      level: 1,
      xp: 0,
      xpNeed: 100,
      meter: 0,
      comboStep: 0,
      comboResetMs: 0,
      cooldownMs: 700,
      dashMs: 0,
      dashCooldownMs: 0,
      skillCooldownMs: 0,
      invulnMs: 0,
      hitstunMs: 0,
      hitFlashMs: 0,
      stateTimerMs: 0,
      jumpsLeft: 1,
      guardStartAt: 0,
      evoCharge: 0,
      evolutions: 0,
      windupTotalMs: bossSpec.windupMs,
      windupKind: 'strike',
      aiDecisionMs: 450,
      targetX: 320,
      rig: foeRig,
    };
  }

  private createArcadePad(): void {
    // Left Movement & Guard Pad
    this.makeHoldButton(92, 1365, 52, '◄', 'A', 0x0f172a, 0x38bdf8, (down) => {
      this.holdLeft = down;
    });
    this.makeHoldButton(248, 1365, 52, '►', 'D', 0x0f172a, 0x38bdf8, (down) => {
      this.holdRight = down;
    });
    this.makeTapButton(170, 1244, 46, 'JUMP', '[W]', 0x132238, 0x38bdf8, () => {
      this.tryJump();
    });
    this.makeHoldButton(170, 1476, 46, 'GUARD', 'PARRY [S]', 0x102a2e, 0x34d399, (down) => {
      if (down && !this.holdGuard) {
        this.p1.guardStartAt = this.time.now;
      }
      this.holdGuard = down;
    });

    // Right Action Buttons
    this.strikeBtn = this.makeTapButton(602, 1388, 64, 'STRIKE', '[SPC]', 0x0284c7, 0x38bdf8, () => {
      this.holdStrike = true;
      this.tryPlayerAttack();
    }, () => {
      this.holdStrike = false;
    });

    this.dashBtn = this.makeTapButton(456, 1446, 46, 'DASH', '[SHF]', 0x1e1b4b, 0x818cf8, () => {
      this.tryDash();
    });

    this.skillBtn = this.makeTapButton(468, 1300, 46, 'BLINK', '30 AURA', 0x0f2537, 0x22d3ee, () => {
      this.trySpecial();
    });

    this.ultBtn = this.makeTapButton(604, 1240, 52, 'ECLIPSE', '100 AURA', 0x2e1065, 0xf59e0b, () => {
      this.tryUltimate();
    });
  }

  private makeHoldButton(
    x: number,
    y: number,
    r: number,
    title: string,
    sub: string,
    fill: number,
    stroke: number,
    onState: (down: boolean) => void,
  ): void {
    const bg = this.add.circle(x, y, r, fill, 0.94).setScrollFactor(0).setDepth(190);
    bg.setStrokeStyle(2.4, stroke, 0.95).setInteractive({ useHandCursor: true });
    this.add.text(x, y - 8, title, {
      fontFamily: 'monospace',
      fontSize: title.length <= 2 ? '28px' : '15px',
      fontStyle: 'bold',
      color: '#f8fafc',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(192);
    this.add.text(x, y + 16, sub, {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#bae6fd',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(192);

    bg.on('pointerdown', () => {
      if (!this.fightActive || this.roundEnding) return;
      sound.unlock();
      bg.setScale(0.92);
      onState(true);
    });
    bg.on('pointerup', () => {
      bg.setScale(1);
      onState(false);
    });
    bg.on('pointerout', () => {
      bg.setScale(1);
      onState(false);
    });
  }

  private makeTapButton(
    x: number,
    y: number,
    r: number,
    title: string,
    sub: string,
    fill: number,
    stroke: number,
    onPress: () => void,
    onRelease?: () => void,
  ): PadButton {
    const bg = this.add.circle(x, y, r, fill, 0.94).setScrollFactor(0).setDepth(190);
    bg.setStrokeStyle(2.5, stroke, 0.95).setInteractive({ useHandCursor: true });
    const overlay = this.add.circle(x, y, r - 2, 0x020617, 0.72).setScrollFactor(0).setDepth(191).setVisible(false);
    const label = this.add.text(x, y - 8, title, {
      fontFamily: 'monospace',
      fontSize: r >= 58 ? '19px' : '14px',
      fontStyle: 'bold',
      color: '#f8fafc',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(192);
    const subText = this.add.text(x, y + 15, sub, {
      fontFamily: 'monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#bae6fd',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(192);

    bg.on('pointerdown', () => {
      if (!this.fightActive || this.roundEnding) return;
      sound.unlock();
      bg.setScale(0.93);
      onPress();
    });
    bg.on('pointerup', () => {
      bg.setScale(1);
      onRelease?.();
    });
    bg.on('pointerout', () => {
      bg.setScale(1);
      onRelease?.();
    });

    return { bg, overlay, label, sub: subText };
  }

  private setupKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    this.cursors = kb.createCursorKeys();
    this.keys = {
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      j: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      k: kb.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      u: kb.addKey(Phaser.Input.Keyboard.KeyCodes.U),
      r: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      i: kb.addKey(Phaser.Input.Keyboard.KeyCodes.I),
    };

    this.keys.w.on('down', () => this.tryAction(() => this.tryJump()));
    this.cursors.up.on('down', () => this.tryAction(() => this.tryJump()));
    this.keys.s.on('down', () => {
      if (this.fightActive && !this.roundEnding) this.p1.guardStartAt = this.time.now;
    });
    this.cursors.down.on('down', () => {
      if (this.fightActive && !this.roundEnding) this.p1.guardStartAt = this.time.now;
    });
    this.keys.space.on('down', () => this.tryAction(() => this.tryPlayerAttack()));
    this.keys.j.on('down', () => this.tryAction(() => this.tryPlayerAttack()));
    this.keys.shift.on('down', () => this.tryAction(() => this.tryDash()));
    this.keys.k.on('down', () => this.tryAction(() => this.tryDash()));
    this.keys.e.on('down', () => this.tryAction(() => this.trySpecial()));
    this.keys.u.on('down', () => this.tryAction(() => this.trySpecial()));
    this.keys.r.on('down', () => this.tryAction(() => this.tryUltimate()));
    this.keys.i.on('down', () => this.tryAction(() => this.tryUltimate()));
  }

  private tryAction(fn: () => void): void {
    if (!this.fightActive || this.roundEnding) return;
    sound.unlock();
    fn();
  }

  private applyHeroToActor(heroId: HeroId): void {
    const hero = HERO_ROSTER[heroId];
    this.p1.maxHp = hero.maxHp;
    this.p1.hp = hero.maxHp;
    this.p1.rig.setAppearance({
      weapon: hero.weapon,
      accentColor: hero.accentColor,
      bodyColor: hero.bodyColor,
      trimColor: hero.trimColor,
      scale: 1,
    });
    this.skillBtn.label.setText(hero.specialName);
    this.skillBtn.sub.setText(`${hero.specialCost} AURA`);
    this.ultBtn.label.setText(hero.ultName);
  }

  private loadBossIntoActor(index: number): void {
    const spec = BOSS_LADDER[index];
    this.boss.spec = spec;
    this.boss.maxHp = spec.maxHp;
    this.boss.hp = spec.maxHp;
    this.boss.level = 1;
    this.boss.evoCharge = 0;
    this.boss.evolutions = 0;
    this.boss.state = 'idle';
    this.boss.cooldownMs = 750;
    this.boss.hitstunMs = 0;
    this.boss.stateTimerMs = 0;
    this.boss.vx = 0;
    this.boss.vy = 0;
    this.boss.rig.setAppearance({
      weapon: spec.weapon,
      accentColor: spec.accentColor,
      bodyColor: spec.bodyColor,
      trimColor: spec.trimColor,
      scale: spec.scale,
      isBoss: true,
    });
  }

  private startFight(index: number, resetProgression: boolean): void {
    this.clearCombatFx();
    this.fightIndex = index;
    const hero = HERO_ROSTER[this.selectedHeroId];

    if (resetProgression) {
      this.p1.level = 1;
      this.p1.xp = 0;
      this.p1.xpNeed = 50;
      this.p1.meter = 35;
      this.p1.maxHp = hero.maxHp;
    } else {
      this.p1.meter = Math.max(35, this.p1.meter);
    }

    this.p1.hp = this.p1.maxHp;
    this.p1.shield = 0;
    this.p1.shieldMs = 0;
    this.p1.x = 310;
    this.p1.y = FLOOR_Y;
    this.p1.vx = 0;
    this.p1.vy = 0;
    this.p1.facing = 1;
    this.p1.state = 'idle';
    this.p1.hitstunMs = 0;
    this.p1.dashMs = 0;
    this.p1.invulnMs = 0;
    this.p1.jumpsLeft = 2;

    this.loadBossIntoActor(index);
    this.boss.x = 760;
    this.boss.y = FLOOR_Y;
    this.boss.facing = -1;

    this.comboHits = 0;
    this.ui.showCombo(0);
    this.roundEnding = false;
    this.fightActive = true;

    const boss = BOSS_LADDER[index];
    this.ui.showBanner(`FIGHT ${index + 1}: ${boss.name}`, `${boss.title.toUpperCase()} — FIGHT!`, boss.accentColor, 1750);
    trackFunnel(3, 'fight_started');
    trackEvent('fight_started', { fight: index + 1, hero: this.selectedHeroId, boss: boss.id });
    this.refreshHud();
  }

  private clearCombatFx(): void {
    for (const p of this.projectiles) p.gfx.destroy();
    this.projectiles = [];
    for (const pl of this.pillars) pl.gfx.destroy();
    this.pillars = [];
    if (this.wraith) {
      this.wraith.gfx.destroy();
      this.wraith = null;
    }
    this.slashGfx.clear();
  }

  private isGuarding(): boolean {
    if (!this.fightActive || this.roundEnding) return false;
    if (this.p1.y < FLOOR_Y - 4 || this.p1.hitstunMs > 0 || this.p1.dashMs > 0) return false;
    return this.holdGuard || Boolean(this.keys?.s.isDown || this.cursors?.down.isDown);
  }

  private tryJump(): void {
    if (this.p1.hitstunMs > 0 || this.p1.jumpsLeft <= 0) return;
    this.p1.vy = JUMP_VEL;
    this.p1.jumpsLeft -= 1;
    this.p1.state = 'jump';
    sound.jump();
    this.spawnSparks(this.p1.x, FLOOR_Y, COLORS.cyan, 6);
  }

  private tryDash(): void {
    if (this.p1.dashCooldownMs > 0 || this.p1.hitstunMs > 0) return;
    let dir = this.p1.facing;
    if (this.holdLeft || this.keys?.a.isDown || this.cursors?.left.isDown) dir = -1;
    else if (this.holdRight || this.keys?.d.isDown || this.cursors?.right.isDown) dir = 1;

    this.p1.facing = dir;
    this.p1.dashMs = 175;
    this.p1.dashCooldownMs = 820;
    this.p1.invulnMs = 230;
    this.p1.vx = dir * 880;
    this.p1.state = 'dash';
    sound.dash();
    this.spawnSparks(this.p1.x, this.p1.y - 50, HERO_ROSTER[this.selectedHeroId].accentColor, 10);
  }

  private tryPlayerAttack(): void {
    if (this.p1.cooldownMs > 0 || this.p1.hitstunMs > 0 || this.p1.dashMs > 0) return;

    const hero = HERO_ROSTER[this.selectedHeroId];
    const airborne = this.p1.y < FLOOR_Y - 8;
    const combo = airborne ? 2 : this.p1.comboStep;
    this.p1.comboStep = (this.p1.comboStep + 1) % 3;
    this.p1.comboResetMs = 760;
    this.p1.cooldownMs = hero.attackCooldownMs;
    this.p1.state = 'attack';
    this.p1.stateTimerMs = 190;
    this.p1.facing = this.boss.x >= this.p1.x ? 1 : -1;

    sound.slash(combo);
    const dmgScale = 1 + (this.p1.level - 1) * 0.18;

    // Ranged Mage (LYRA)
    if (hero.id === 'lyra') {
      const angle = Math.atan2(this.boss.y - this.p1.y, this.boss.x - this.p1.x);
      const count = combo === 2 ? [-0.14, 0, 0.14] : [0];
      for (const offset of count) {
        const a = angle + offset;
        const orb = this.add.circle(this.p1.x + this.p1.facing * 28, this.p1.y - 58, 11, hero.accentColor, 1).setDepth(55);
        orb.setStrokeStyle(2.5, 0xfef08a, 1);
        this.projectiles.push({
          x: orb.x,
          y: orb.y,
          vx: Math.cos(a) * 760,
          vy: Math.sin(a) * 760,
          radius: 15,
          damage: Math.round(hero.attackDamage * dmgScale * (combo === 2 ? 0.8 : 1)),
          fromPlayer: true,
          piercing: false,
          hitBoss: false,
          color: hero.accentColor,
          ttlMs: 1300,
          gfx: orb,
        });
      }
      return;
    }

    // Melee strikes (KAIRO / BREN / VEX)
    this.p1.vx = this.p1.facing * (combo === 2 ? 260 : 120);
    this.drawSlashArc(this.p1.x, this.p1.y - 58, this.p1.facing, hero.attackRange, hero.accentColor, combo === 2);

    const distX = Math.abs(this.boss.x - this.p1.x);
    const distY = Math.abs(this.boss.y - this.p1.y);
    if (distX <= hero.attackRange + 36 && distY <= 115) {
      const isHeavy = combo === 2;
      const dmg = Math.round(hero.attackDamage * dmgScale * (isHeavy ? 1.48 : 1 + combo * 0.12));
      const launchX = isHeavy ? this.p1.facing * (hero.id === 'bren' ? 620 : 500) : this.p1.facing * 150;
      const launchY = isHeavy ? -350 : airborne ? -180 : 0;
      this.hitBoss(dmg, isHeavy, launchX, launchY);
    }
  }

  private trySpecial(): void {
    const hero = HERO_ROSTER[this.selectedHeroId];
    if (this.p1.skillCooldownMs > 0 || this.p1.hitstunMs > 0) return;
    if (this.p1.meter < hero.specialCost) {
      this.spawnPopup(this.p1.x, this.p1.y - 120, 'NEED AURA', '#38bdf8', 15);
      return;
    }

    this.p1.meter -= hero.specialCost;
    this.p1.skillCooldownMs = 3400;
    this.p1.state = 'skill';
    this.p1.stateTimerMs = 240;
    sound.special();
    triggerHaptic('medium');
    const dmgScale = 1 + (this.p1.level - 1) * 0.18;

    if (hero.id === 'kairo') {
      // Shadow Blink behind opponent & Cross Slash
      const behindX = Phaser.Math.Clamp(this.boss.x + (this.boss.x > this.p1.x ? 78 : -78), STAGE_LEFT + 30, STAGE_RIGHT - 30);
      this.spawnSparks(this.p1.x, this.p1.y - 54, hero.accentColor, 14);
      this.p1.x = behindX;
      this.p1.y = this.boss.y;
      this.p1.facing = this.boss.x >= this.p1.x ? 1 : -1;
      this.p1.invulnMs = 280;
      this.drawSlashArc(this.p1.x, this.p1.y - 58, this.p1.facing, 150, 0xc084fc, true);
      if (Math.abs(this.boss.x - this.p1.x) <= 165) {
        this.hitBoss(Math.round(36 * dmgScale), true, this.p1.facing * 420, -260);
      }
    } else if (hero.id === 'bren') {
      // Armored Shield Bash + Barrier
      this.p1.shield = 55;
      this.p1.shieldMs = 6000;
      this.p1.invulnMs = 360;
      this.p1.facing = this.boss.x >= this.p1.x ? 1 : -1;
      this.p1.vx = this.p1.facing * 560;
      this.spawnPopup(this.p1.x, this.p1.y - 125, '+55 SHIELD', '#34d399', 16);
      if (Math.abs(this.boss.x - this.p1.x) <= 185) {
        this.hitBoss(Math.round(40 * dmgScale), true, this.p1.facing * 600, -300);
      }
    } else if (hero.id === 'lyra') {
      // Gravity Orb Trap: pulls boss and blasts
      const orbX = Phaser.Math.Clamp(this.boss.x, STAGE_LEFT + 70, STAGE_RIGHT - 70);
      const ring = this.add.circle(orbX, FLOOR_Y - 58, 28, 0xf43f5e, 0.3).setDepth(50);
      ring.setStrokeStyle(4, 0xfbbf24, 1);
      this.tweens.add({ targets: ring, radius: 145, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
      this.boss.vx = 0;
      this.boss.vy = -420;
      this.hitBoss(Math.round(38 * dmgScale), true, 0, -340);
    } else {
      // Vex: Summon Spectral Wraith Ally
      this.spawnWraith();
      this.spawnPopup(this.p1.x, this.p1.y - 125, 'WRAITH SUMMONED', '#c084fc', 16);
    }
  }

  private tryUltimate(): void {
    const hero = HERO_ROSTER[this.selectedHeroId];
    if (this.p1.meter < 100 || this.p1.hitstunMs > 0) {
      this.spawnPopup(this.p1.x, this.p1.y - 120, 'NEED 100 AURA', '#f59e0b', 15);
      return;
    }

    this.p1.meter = 0;
    this.p1.state = 'ultimate';
    this.p1.stateTimerMs = 460;
    this.p1.invulnMs = 750;
    this.hitstopMs = 150;
    sound.ultimate();
    triggerHaptic('heavy');
    this.cameras.main.shake(220, 0.008);

    const dmgScale = 1 + (this.p1.level - 1) * 0.2;
    this.ui.showBanner(`[ ${hero.ultName} ]`, `${hero.name} UNLEASHED AWAKENING!`, hero.accentColor, 1300);

    if (hero.id === 'kairo') {
      this.p1.x = Phaser.Math.Clamp(this.boss.x - this.p1.facing * 65, STAGE_LEFT + 35, STAGE_RIGHT - 35);
      this.p1.y = this.boss.y;
      for (let i = 0; i < 4; i++) {
        this.time.delayedCall(i * 70, () => {
          if (!this.fightActive || this.roundEnding) return;
          this.drawSlashArc(this.boss.x, this.boss.y - 60, i % 2 === 0 ? 1 : -1, 165, 0x38bdf8, true);
          this.hitBoss(Math.round(24 * dmgScale), i === 3, i === 3 ? this.p1.facing * 620 : 0, i === 3 ? -380 : -90);
        });
      }
    } else if (hero.id === 'bren') {
      this.p1.shield = 80;
      this.p1.shieldMs = 7000;
      this.addSkyPillar(this.boss.x, true, Math.round(92 * dmgScale), 0x10b981, 140);
    } else if (hero.id === 'lyra') {
      this.addSkyPillar(this.boss.x, true, Math.round(98 * dmgScale), 0xf43f5e, 140);
    } else {
      // Vex: Reaper's Eclipse lifesteal cleave
      this.drawSlashArc(this.p1.x, this.p1.y - 58, this.p1.facing, 230, 0xa855f7, true);
      if (Math.abs(this.boss.x - this.p1.x) <= 270) {
        this.hitBoss(Math.round(86 * dmgScale), true, this.p1.facing * 520, -340);
        this.p1.hp = Math.min(this.p1.maxHp, this.p1.hp + 38);
        this.spawnPopup(this.p1.x, this.p1.y - 120, '+38 HP', '#4ade80', 18);
      }
    }
  }

  private spawnWraith(): void {
    if (this.wraith) {
      this.wraith.gfx.destroy();
    }
    const wx = Phaser.Math.Clamp(this.p1.x + this.p1.facing * 60, STAGE_LEFT + 30, STAGE_RIGHT - 30);
    const wy = FLOOR_Y - 56;
    const body = this.add.circle(0, 0, 22, 0x1e1b4b, 0.92).setStrokeStyle(2.5, 0xc084fc, 1);
    const core = this.add.circle(0, 0, 9, 0x38bdf8, 1);
    const gfx = this.add.container(wx, wy, [body, core]).setDepth(42);
    this.wraith = { x: wx, y: wy, ttlMs: 11000, cooldownMs: 400, gfx };
  }

  private addSkyPillar(x: number, fromPlayer: boolean, damage: number, color: number, delayMs: number): void {
    const gfx = this.add.graphics().setDepth(48);
    this.pillars.push({ x, timerMs: delayMs, totalMs: delayMs, fromPlayer, damage, color, gfx });
  }

  private drawSlashArc(x: number, y: number, facing: 1 | -1, reach: number, color: number, heavy: boolean): void {
    this.slashGfx.clear();
    const startA = facing === 1 ? -1.1 : Math.PI - 1.1;
    const endA = facing === 1 ? 1.1 : Math.PI + 1.1;
    this.slashGfx.lineStyle(heavy ? 16 : 10, color, 0.95);
    this.slashGfx.beginPath();
    this.slashGfx.arc(x, y, reach * 0.78, startA, endA, false);
    this.slashGfx.strokePath();
    this.slashGfx.lineStyle(4, 0xffffff, 0.95);
    this.slashGfx.beginPath();
    this.slashGfx.arc(x, y, reach * 0.82, startA + 0.25, endA - 0.25, false);
    this.slashGfx.strokePath();
    this.slashGfx.setAlpha(1);
    this.tweens.killTweensOf(this.slashGfx);
    this.tweens.add({ targets: this.slashGfx, alpha: 0, duration: 150 });
  }

  private hitBoss(dmg: number, isHeavy: boolean, pushX: number, launchY: number): void {
    if (this.roundEnding || this.boss.hp <= 0) return;

    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlashMs = 95;
    this.boss.hitstunMs = isHeavy ? 380 : 210;
    this.boss.state = 'hitstun';
    this.boss.vx = pushX;
    if (launchY !== 0) {
      this.boss.vy = launchY;
    }

    this.comboHits += 1;
    this.comboDecayMs = 1550;
    this.maxComboRun = Math.max(this.maxComboRun, this.comboHits);
    this.ui.showCombo(this.comboHits);

    this.p1.meter = Math.min(100, this.p1.meter + (isHeavy ? 14 : 9));
    this.gainPlayerXp(isHeavy ? 16 : 10);
    this.score += dmg * (1 + Math.floor(this.comboHits / 3));

    // Boss builds evolution charge under pressure!
    this.boss.evoCharge = Math.min(100, this.boss.evoCharge + (isHeavy ? 8 : 5));
    if (this.boss.evoCharge >= 100 && this.boss.evolutions < 2 && this.boss.hp > 0) {
      this.evolveBoss();
    }

    this.hitstopMs = isHeavy ? 72 : 34;
    sound.hit(isHeavy);
    triggerHaptic(isHeavy ? 'medium' : 'light');
    if (isHeavy) {
      this.cameras.main.shake(110, 0.0055);
    }

    this.spawnSparks(this.boss.x, this.boss.y - 58, isHeavy ? COLORS.gold : COLORS.cyan, isHeavy ? 14 : 7);
    this.spawnPopup(
      this.boss.x + Phaser.Math.Between(-18, 18),
      this.boss.y - 122,
      isHeavy ? `${dmg}!` : `${dmg}`,
      isHeavy ? '#fbbf24' : '#f8fafc',
      isHeavy ? 25 : 19,
    );

    if (this.boss.hp <= 0) {
      this.handleRoundWin();
    }
    this.refreshHud();
  }

  private gainPlayerXp(amount: number): void {
    this.p1.xp += amount;
    while (this.p1.xp >= this.p1.xpNeed) {
      this.p1.xp -= this.p1.xpNeed;
      this.p1.level += 1;
      this.p1.xpNeed = Math.round(this.p1.xpNeed * 1.45);
      const heal = Math.round(this.p1.maxHp * 0.28);
      this.p1.hp = Math.min(this.p1.maxHp, this.p1.hp + heal);
      sound.levelUp();
      triggerHaptic('success');
      this.spawnPopup(this.p1.x, this.p1.y - 135, `LEVEL UP! LV.${this.p1.level}`, '#38bdf8', 22);
      this.spawnSparks(this.p1.x, this.p1.y - 60, COLORS.cyan, 18);
      this.ui.showBanner('[ AWAKENED LEVEL UP! ]', `P1 LV.${this.p1.level} · +18% ATK & +${heal} HP`, COLORS.cyan, 1400);
    }
  }

  private evolveBoss(): void {
    this.boss.evolutions += 1;
    this.boss.level += 1;
    this.boss.evoCharge = 0;
    const heal = Math.round(this.boss.maxHp * 0.16);
    this.boss.hp = Math.min(this.boss.maxHp, this.boss.hp + heal);
    this.boss.state = 'idle';
    this.boss.hitstunMs = 0;
    this.boss.invulnMs = 450;
    this.hitstopMs = 220;

    sound.foeLevelUp();
    this.cameras.main.shake(170, 0.007);
    this.spawnSparks(this.boss.x, this.boss.y - 64, COLORS.crimson, 22);
    this.spawnPopup(this.boss.x, this.boss.y - 140, `LEVEL UP! LV.${this.boss.level}`, '#ff2e63', 24);
    this.ui.showBanner(
      `[ FOE LEVEL UP! LV.${this.boss.level} ]`,
      `${this.boss.spec.name} AWAKENED! (+SPEED & SUPER MOVES)`,
      COLORS.crimson,
      1900,
    );
  }

  private hitPlayer(dmg: number, pushX: number): void {
    if (this.roundEnding || this.p1.invulnMs > 0 || this.p1.hp <= 0) return;

    if (this.isGuarding()) {
      const elapsed = this.time.now - this.p1.guardStartAt;
      if (elapsed <= 245) {
        // PERFECT PARRY!
        sound.parry();
        triggerHaptic('success');
        this.hitstopMs = 110;
        this.p1.invulnMs = 350;
        this.p1.meter = Math.min(100, this.p1.meter + 30);
        this.gainPlayerXp(24);
        this.score += 250;

        this.boss.hitstunMs = 1200;
        this.boss.state = 'hitstun';
        this.boss.vx = -this.boss.facing * 240;

        this.spawnSparks(this.p1.x + this.p1.facing * 26, this.p1.y - 58, COLORS.gold, 18);
        this.spawnPopup(this.p1.x, this.p1.y - 135, 'PERFECT PARRY!', '#fbbf24', 24);
        this.refreshHud();
        return;
      }

      // Standard Guard block (80% reduced)
      const chip = Math.max(1, Math.round(dmg * 0.2));
      this.p1.hp = Math.max(0, this.p1.hp - chip);
      this.p1.vx = pushX * 0.35;
      this.p1.meter = Math.min(100, this.p1.meter + 6);
      sound.guardBlock();
      this.spawnSparks(this.p1.x + this.p1.facing * 24, this.p1.y - 58, COLORS.cyan, 6);
      this.spawnPopup(this.p1.x, this.p1.y - 115, `BLOCK -${chip}`, '#38bdf8', 15);
      if (this.p1.hp <= 0) this.handleRoundLoss();
      this.refreshHud();
      return;
    }

    let remaining = dmg;
    if (this.p1.shield > 0) {
      const absorbed = Math.min(this.p1.shield, remaining);
      this.p1.shield -= absorbed;
      remaining -= absorbed;
    }

    if (remaining > 0) {
      this.p1.hp = Math.max(0, this.p1.hp - remaining);
      this.p1.hitstunMs = 260;
      this.p1.state = 'hitstun';
      this.p1.vx = pushX;
      this.comboHits = 0;
      this.ui.showCombo(0);
      this.spawnPopup(this.p1.x, this.p1.y - 122, `-${remaining}`, '#fb7185', 22);
    } else {
      this.spawnPopup(this.p1.x, this.p1.y - 122, 'SHIELDED', '#34d399', 16);
    }

    this.p1.invulnMs = 420;
    this.p1.hitFlashMs = 100;
    this.boss.evoCharge = Math.min(100, this.boss.evoCharge + 10);
    if (this.boss.evoCharge >= 100 && this.boss.evolutions < 2) {
      this.evolveBoss();
    }

    sound.hit(true);
    triggerHaptic('warning');
    this.cameras.main.shake(120, 0.006);

    if (this.p1.hp <= 0) {
      this.handleRoundLoss();
    }
    this.refreshHud();
  }

  private handleRoundWin(): void {
    this.roundEnding = true;
    this.fightActive = false;
    this.hitstopMs = 240;
    sound.ko();
    this.cameras.main.shake(260, 0.009);

    const boss = BOSS_LADDER[this.fightIndex];
    this.score += 600 + this.fightIndex * 350;
    const isFinal = this.fightIndex >= BOSS_LADDER.length - 1;

    this.persistProgress(isFinal);
    trackEvent('fight_won', { fight: this.fightIndex + 1, boss: boss.id, score: this.score });

    this.time.delayedCall(650, () => {
      if (isFinal) {
        this.ui.showEndOverlay(
          'champion',
          'ARENA CHAMPION!',
          `ALL 4 BOSSES DEFEATED\nHERO: ${HERO_ROSTER[this.selectedHeroId].name} [${HERO_ROSTER[this.selectedHeroId].role}]\nFINAL LEVEL: LV.${this.p1.level} · MAX COMBO: ${this.maxComboRun}\nSCORE: ${this.score}`,
          '#fbbf24',
        );
      } else {
        this.ui.showEndOverlay(
          'next',
          'K.O. — VICTORY!',
          `DEFEATED ${boss.name} (LV.${this.boss.level})\nCURRENT LEVEL: LV.${this.p1.level} · MAX COMBO: ${this.maxComboRun}\nSCORE: ${this.score}`,
          '#38bdf8',
        );
      }
    });
  }

  private handleRoundLoss(): void {
    this.roundEnding = true;
    this.fightActive = false;
    this.hitstopMs = 240;
    sound.ko();
    this.cameras.main.shake(260, 0.009);

    this.persistProgress(false);
    trackEvent('fight_lost', { fight: this.fightIndex + 1, boss: this.boss.spec.id, score: this.score });

    this.time.delayedCall(650, () => {
      this.ui.showEndOverlay(
        'retry',
        'DEFEATED!',
        `FELL TO ${this.boss.spec.name} (LV.${this.boss.level})\nMAX COMBO: ${this.maxComboRun}\nSCORE: ${this.score}`,
        '#fb7185',
      );
    });
  }

  private persistProgress(wonTournament: boolean): void {
    const next: SaveProgress = {
      wins: this.progress.wins + (wonTournament ? 1 : 0),
      bestCombo: Math.max(this.progress.bestCombo, this.maxComboRun),
      bestScore: Math.max(this.progress.bestScore, this.score),
      lastHeroId: this.selectedHeroId,
    };
    this.progress = next;
    this.ui.setRecord(next);
    void saveProgress(next);
  }

  private spawnSparks(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = Phaser.Math.Between(28, 86);
      const s = this.add.circle(x, y, Phaser.Math.FloatBetween(3, 5.5), color, 1).setDepth(70);
      this.tweens.add({
        targets: s,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        alpha: 0,
        scaleX: 0.1,
        scaleY: 0.1,
        duration: Phaser.Math.Between(180, 340),
        onComplete: () => s.destroy(),
      });
    }
  }

  private spawnPopup(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add.text(x, y, text, {
      fontFamily: 'monospace',
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      stroke: '#020617',
      strokeThickness: 5,
    }).setOrigin(0.5).setDepth(160);
    this.tweens.add({
      targets: t,
      y: y - 48,
      alpha: 0,
      duration: 720,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private refreshHud(): void {
    this.ui?.updateHud({
      heroId: this.selectedHeroId,
      p1Level: this.p1.level,
      p1Hp: this.p1.hp,
      p1MaxHp: this.p1.maxHp,
      p1Shield: this.p1.shield,
      p1Xp: this.p1.xp,
      p1XpNeed: this.p1.xpNeed,
      p1Meter: this.p1.meter,
      fightIndex: this.fightIndex,
      foeLevel: this.boss.level,
      foeHp: this.boss.hp,
      foeMaxHp: this.boss.maxHp,
      foeEvo: this.boss.evoCharge,
      score: this.score,
      muted: sound.isMuted(),
    });
  }

  update(time: number, rawDelta: number): void {
    const dtMs = Math.min(45, rawDelta);
    const dtSec = dtMs / 1000;
    const timeSec = time / 1000;

    for (const e of this.stageEmbers) {
      e.dot.y -= e.speed * dtSec;
      if (e.dot.y < 300) {
        e.dot.y = FLOOR_Y;
        e.dot.x = Phaser.Math.Between(STAGE_LEFT, STAGE_RIGHT);
      }
    }

    if (this.hitstopMs > 0) {
      this.hitstopMs -= dtMs;
      this.renderRigs(timeSec);
      return;
    }

    if (this.fightActive && !this.roundEnding) {
      this.updatePlayer(dtMs, dtSec);
      this.updateBoss(dtMs, dtSec);
      this.updateProjectiles(dtMs, dtSec);
      this.updatePillars(dtMs);
      this.updateWraith(dtMs, dtSec);
      this.updateButtons();
      this.refreshHud();
    }

    // Smooth camera tracking between P1 & Boss
    const midX = (this.p1.x + this.boss.x) * 0.5;
    const desiredScrollX = Phaser.Math.Clamp(midX - GAME_WIDTH * 0.5, 0, STAGE_WIDTH - GAME_WIDTH);
    this.cameras.main.scrollX = Phaser.Math.Linear(this.cameras.main.scrollX, desiredScrollX, 0.12);

    this.renderRigs(timeSec);
  }

  private renderRigs(timeSec: number): void {
    this.p1.rig.render({
      x: this.p1.x,
      y: this.p1.y,
      groundY: FLOOR_Y,
      facing: this.p1.facing,
      state: this.p1.state,
      timeSec,
      comboStep: this.p1.comboStep,
      level: this.p1.level,
      hitFlash: this.p1.hitFlashMs > 0,
      shield: this.p1.shield,
      windupProgress: 0,
    });

    const windupProgress =
      this.boss.state === 'windup'
        ? 1 - Phaser.Math.Clamp(this.boss.stateTimerMs / Math.max(1, this.boss.windupTotalMs), 0, 1)
        : 0;
    this.boss.rig.render({
      x: this.boss.x,
      y: this.boss.y,
      groundY: FLOOR_Y,
      facing: this.boss.facing,
      state: this.boss.state,
      timeSec,
      comboStep: this.boss.comboStep,
      level: this.boss.level,
      hitFlash: this.boss.hitFlashMs > 0,
      shield: 0,
      windupProgress,
    });
  }

  private updatePlayer(dtMs: number, dtSec: number): void {
    const hero = HERO_ROSTER[this.selectedHeroId];
    const p = this.p1;

    p.cooldownMs = Math.max(0, p.cooldownMs - dtMs);
    p.dashCooldownMs = Math.max(0, p.dashCooldownMs - dtMs);
    p.skillCooldownMs = Math.max(0, p.skillCooldownMs - dtMs);
    p.invulnMs = Math.max(0, p.invulnMs - dtMs);
    p.hitstunMs = Math.max(0, p.hitstunMs - dtMs);
    p.hitFlashMs = Math.max(0, p.hitFlashMs - dtMs);
    p.stateTimerMs = Math.max(0, p.stateTimerMs - dtMs);

    if (p.shieldMs > 0) {
      p.shieldMs -= dtMs;
      if (p.shieldMs <= 0) p.shield = 0;
    }

    if (p.comboResetMs > 0) {
      p.comboResetMs -= dtMs;
      if (p.comboResetMs <= 0) p.comboStep = 0;
    }

    if (this.comboDecayMs > 0) {
      this.comboDecayMs -= dtMs;
      if (this.comboDecayMs <= 0) {
        this.comboHits = 0;
        this.ui.showCombo(0);
      }
    }

    p.meter = Math.min(100, p.meter + 3.2 * dtSec);

    if (p.dashMs > 0) {
      p.dashMs -= dtMs;
    } else if (p.hitstunMs > 0) {
      p.vx *= 0.88;
    } else if (this.isGuarding()) {
      p.state = 'guard';
      p.vx = 0;
    } else {
      let moveDir = 0;
      if (this.holdLeft || this.keys?.a.isDown || this.cursors?.left.isDown) moveDir -= 1;
      if (this.holdRight || this.keys?.d.isDown || this.cursors?.right.isDown) moveDir += 1;

      if (p.stateTimerMs <= 0) {
        p.vx = moveDir * hero.moveSpeed;
        if (moveDir !== 0) {
          p.facing = moveDir > 0 ? 1 : -1;
          p.state = p.y < FLOOR_Y - 4 ? 'jump' : 'walk';
        } else {
          p.state = p.y < FLOOR_Y - 4 ? 'jump' : 'idle';
        }
      } else {
        p.vx *= 0.9;
      }
    }

    p.vy += GRAVITY * dtSec;
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;

    if (p.y >= FLOOR_Y) {
      p.y = FLOOR_Y;
      p.vy = 0;
      p.jumpsLeft = 2;
    }
    p.x = Phaser.Math.Clamp(p.x, STAGE_LEFT, STAGE_RIGHT);

    if (this.holdStrike && p.cooldownMs <= 0) {
      this.tryPlayerAttack();
    }
  }

  private updateBoss(dtMs: number, dtSec: number): void {
    const b = this.boss;
    const spec = b.spec;

    b.cooldownMs = Math.max(0, b.cooldownMs - dtMs);
    b.invulnMs = Math.max(0, b.invulnMs - dtMs);
    b.hitstunMs = Math.max(0, b.hitstunMs - dtMs);
    b.hitFlashMs = Math.max(0, b.hitFlashMs - dtMs);

    // Steady mid-fight boss level-up buildup
    if (b.evolutions < 2) {
      b.evoCharge += 3.5 * dtSec;
      if (b.evoCharge >= 100) {
        this.evolveBoss();
      }
    }

    if (b.hitstunMs > 0) {
      b.state = 'hitstun';
      b.vx *= 0.9;
    } else if (b.state === 'windup') {
      b.vx = 0;
      b.stateTimerMs -= dtMs;
      if (b.stateTimerMs <= 0) {
        this.executeBossAttack();
      }
    } else {
      const dist = Math.abs(this.p1.x - b.x);
      b.facing = this.p1.x >= b.x ? 1 : -1;
      const speedMult = 1 + (b.level - 1) * 0.14;

      if (b.stateTimerMs > 0) {
        b.stateTimerMs -= dtMs;
        b.vx *= 0.9;
      } else if (dist > spec.attackRange * 0.85) {
        b.state = 'walk';
        b.vx = b.facing * spec.moveSpeed * speedMult;
      } else {
        b.state = 'idle';
        b.vx = 0;
      }

      // Boss attacks on cooldown
      if (b.cooldownMs <= 0 && b.stateTimerMs <= 0) {
        const fastWindup = Math.round(spec.windupMs * Math.max(0.65, 1 - (b.level - 1) * 0.12));
        if (spec.id === 'orin' && dist > 140) {
          b.windupKind = Math.random() < 0.45 ? 'pillar' : 'ranged';
          b.windupTotalMs = fastWindup;
          b.stateTimerMs = fastWindup;
          b.state = 'windup';
          b.targetX = this.p1.x;
        } else if (spec.id === 'vorath' && dist > 180 && b.level >= 2) {
          b.windupKind = Math.random() < 0.5 ? 'ranged' : 'pillar';
          b.windupTotalMs = fastWindup;
          b.stateTimerMs = fastWindup;
          b.state = 'windup';
          b.targetX = this.p1.x;
        } else if (dist <= spec.attackRange + 35) {
          b.windupKind = b.level >= 2 && Math.random() < 0.42 ? 'heavy' : 'strike';
          b.windupTotalMs = fastWindup;
          b.stateTimerMs = fastWindup;
          b.state = 'windup';
          b.targetX = this.p1.x;
        }
      }
    }

    b.vy += GRAVITY * dtSec;
    b.x += b.vx * dtSec;
    b.y += b.vy * dtSec;

    // Wall Bounce on heavy knockback!
    if ((b.x <= STAGE_LEFT + 2 || b.x >= STAGE_RIGHT - 2) && Math.abs(b.vx) > 360 && b.hitstunMs > 0) {
      b.vx = -b.vx * 0.55;
      b.vy = -260;
      b.hp = Math.max(0, b.hp - 14);
      this.cameras.main.shake(90, 0.005);
      this.spawnPopup(b.x, b.y - 110, 'WALL BOUNCE! -14', '#fbbf24', 17);
      if (b.hp <= 0) this.handleRoundWin();
    }

    if (b.y >= FLOOR_Y) {
      b.y = FLOOR_Y;
      b.vy = 0;
    }
    b.x = Phaser.Math.Clamp(b.x, STAGE_LEFT, STAGE_RIGHT);
  }

  private executeBossAttack(): void {
    const b = this.boss;
    const spec = b.spec;
    const dmgScale = 1 + (b.level - 1) * 0.22;

    b.state = 'attack';
    b.stateTimerMs = 220;
    b.comboStep = b.windupKind === 'heavy' ? 2 : 0;
    b.cooldownMs = Math.max(580, 1250 - (b.level - 1) * 180);

    if (b.windupKind === 'ranged') {
      sound.slash(1);
      const count = b.level >= 2 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const orb = this.add.circle(b.x + b.facing * 42, b.y - 62 - i * 28, 13, spec.accentColor, 1).setDepth(55);
        orb.setStrokeStyle(2.5, 0xfef08a, 1);
        this.projectiles.push({
          x: orb.x,
          y: orb.y,
          vx: b.facing * (460 + i * 70),
          vy: 0,
          radius: 17,
          damage: Math.round(spec.baseDamage * 0.9 * dmgScale),
          fromPlayer: false,
          piercing: false,
          hitBoss: false,
          color: spec.accentColor,
          ttlMs: 2100,
          gfx: orb,
        });
      }
      return;
    }

    if (b.windupKind === 'pillar') {
      sound.special();
      this.addSkyPillar(b.targetX, false, Math.round(spec.baseDamage * 1.15 * dmgScale), spec.accentColor, 580);
      return;
    }

    // Melee or Heavy Dash Strike
    const heavy = b.windupKind === 'heavy';
    b.vx = b.facing * (heavy ? 360 : 180);
    sound.slash(heavy ? 2 : 0);
    this.drawSlashArc(b.x, b.y - 62, b.facing, spec.attackRange, spec.accentColor, heavy);

    const distX = Math.abs(this.p1.x - b.x);
    const distY = Math.abs(this.p1.y - b.y);
    if (distX <= spec.attackRange + 30 && distY <= 110) {
      const dmg = Math.round(spec.baseDamage * (heavy ? 1.38 : 1) * dmgScale);
      this.hitPlayer(dmg, b.facing * (heavy ? 440 : 220));
    }
  }

  private updateProjectiles(dtMs: number, dtSec: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ttlMs -= dtMs;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.gfx.setPosition(p.x, p.y);

      let remove = p.ttlMs <= 0 || p.x < STAGE_LEFT - 20 || p.x > STAGE_RIGHT + 20;

      if (!remove && p.fromPlayer && !p.hitBoss) {
        if (Math.abs(p.x - this.boss.x) <= p.radius + 30 && Math.abs(p.y - (this.boss.y - 56)) <= 68) {
          p.hitBoss = true;
          this.hitBoss(p.damage, false, (p.vx >= 0 ? 1 : -1) * 140, 0);
          if (!p.piercing) remove = true;
        }
      } else if (!remove && !p.fromPlayer) {
        if (Math.abs(p.x - this.p1.x) <= p.radius + 22 && Math.abs(p.y - (this.p1.y - 56)) <= 62) {
          this.hitPlayer(p.damage, (p.vx >= 0 ? 1 : -1) * 200);
          remove = true;
        }
      }

      if (remove) {
        p.gfx.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updatePillars(dtMs: number): void {
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const pl = this.pillars[i];
      pl.timerMs -= dtMs;
      const ratio = 1 - Math.max(0, pl.timerMs / Math.max(1, pl.totalMs));
      pl.gfx.clear();
      pl.gfx.fillStyle(pl.color, 0.2 + ratio * 0.25);
      pl.gfx.fillRect(pl.x - 42, FLOOR_Y - 12, 84, 14);
      pl.gfx.lineStyle(2, pl.color, 0.85);
      pl.gfx.strokeRect(pl.x - 42, FLOOR_Y - 12, 84, 14);

      if (pl.timerMs <= 0) {
        const beam = this.add.rectangle(pl.x, FLOOR_Y - 260, 88, 520, pl.color, 0.85).setDepth(58);
        this.tweens.add({ targets: beam, alpha: 0, scaleX: 1.35, duration: 280, onComplete: () => beam.destroy() });
        this.spawnSparks(pl.x, FLOOR_Y - 60, pl.color, 18);
        this.cameras.main.shake(150, 0.007);

        if (pl.fromPlayer) {
          if (Math.abs(this.boss.x - pl.x) <= 95) {
            this.hitBoss(pl.damage, true, this.p1.facing * 420, -400);
          }
        } else {
          if (Math.abs(this.p1.x - pl.x) <= 68 && this.p1.y >= FLOOR_Y - 260) {
            this.hitPlayer(pl.damage, (this.p1.x >= pl.x ? 1 : -1) * 320);
          }
        }

        pl.gfx.destroy();
        this.pillars.splice(i, 1);
      }
    }
  }

  private updateWraith(dtMs: number, dtSec: number): void {
    const w = this.wraith;
    if (!w) return;
    w.ttlMs -= dtMs;
    w.cooldownMs -= dtMs;

    const targetX = this.boss.x - (this.boss.x > w.x ? 62 : -62);
    const targetY = this.boss.y - 68 + Math.sin(this.time.now * 0.007) * 14;
    w.x = Phaser.Math.Linear(w.x, targetX, Math.min(1, dtSec * 4.5));
    w.y = Phaser.Math.Linear(w.y, targetY, Math.min(1, dtSec * 4.5));
    w.gfx.setPosition(w.x, w.y);

    if (w.cooldownMs <= 0 && Math.abs(this.boss.x - w.x) <= 135) {
      w.cooldownMs = 780;
      const dmg = Math.round(13 + (this.p1.level - 1) * 3);
      this.hitBoss(dmg, false, (this.boss.x >= w.x ? 1 : -1) * 80, 0);
    }

    if (w.ttlMs <= 0) {
      this.spawnSparks(w.x, w.y, COLORS.violet, 10);
      w.gfx.destroy();
      this.wraith = null;
    }
  }

  private updateButtons(): void {
    const hero = HERO_ROSTER[this.selectedHeroId];
    const isFinisher = this.p1.comboStep === 2 && this.p1.comboResetMs > 0;
    this.strikeBtn.bg.setFillStyle(isFinisher ? 0x6d28d9 : 0x0284c7, 0.94);
    this.strikeBtn.bg.setStrokeStyle(2.5, isFinisher ? 0xe879f9 : hero.accentColor, 0.95);
    this.strikeBtn.label.setText(isFinisher ? 'FINISHER' : 'STRIKE');

    this.dashBtn.overlay.setVisible(this.p1.dashCooldownMs > 0);
    this.dashBtn.sub.setText(this.p1.dashCooldownMs > 0 ? `${(this.p1.dashCooldownMs / 1000).toFixed(1)}s` : '[SHF]');

    const noSkill = this.p1.skillCooldownMs > 0 || this.p1.meter < hero.specialCost;
    this.skillBtn.overlay.setVisible(noSkill);
    this.skillBtn.sub.setText(
      this.p1.skillCooldownMs > 0 ? `${(this.p1.skillCooldownMs / 1000).toFixed(1)}s` : `${hero.specialCost} AURA`,
    );

    const ultReady = this.p1.meter >= 100;
    this.ultBtn.overlay.setVisible(!ultReady);
    this.ultBtn.bg.setFillStyle(ultReady ? 0x7c3aed : 0x1e1038, 0.94);
    this.ultBtn.bg.setStrokeStyle(ultReady ? 3 : 2, ultReady ? 0xfbbf24 : 0x6b21a8, 1);
    this.ultBtn.sub.setText(ultReady ? 'READY [R]' : `${Math.floor(this.p1.meter)}%`);
  }
}
