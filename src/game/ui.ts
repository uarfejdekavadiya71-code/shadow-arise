import Phaser from 'phaser';
import { BOSS_LADDER, COLORS, GAME_HEIGHT, GAME_WIDTH, HERO_LIST, HERO_ROSTER } from './constants';
import { sound } from './sound';
import type { HeroId, SaveProgress } from './types';

export interface FightUICallbacks {
  onToggleMute: () => void;
  onSelectHero: (heroId: HeroId) => void;
  onStartFight: (heroId: HeroId) => void;
  onNextFight: () => void;
  onRetryFight: () => void;
  onOpenRoster: () => void;
}

interface RosterCard {
  id: HeroId;
  bg: Phaser.GameObjects.Rectangle;
  accentColor: number;
}

export class FightUI {
  private readonly scene: Phaser.Scene;
  private readonly cb: FightUICallbacks;
  private readonly hudTop: number;
  private selectedHeroId: HeroId = 'kairo';

  // VS Top Bar
  private p1NameText!: Phaser.GameObjects.Text;
  private p1LvlText!: Phaser.GameObjects.Text;
  private p1HpFill!: Phaser.GameObjects.Rectangle;
  private p1HpText!: Phaser.GameObjects.Text;
  private p1XpFill!: Phaser.GameObjects.Rectangle;
  private p1MeterFill!: Phaser.GameObjects.Rectangle;

  private foeNameText!: Phaser.GameObjects.Text;
  private foeLvlText!: Phaser.GameObjects.Text;
  private foeHpFill!: Phaser.GameObjects.Rectangle;
  private foeHpText!: Phaser.GameObjects.Text;
  private foeEvoFill!: Phaser.GameObjects.Rectangle;

  private roundText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;

  // Dynamic Combat Callouts
  private comboContainer!: Phaser.GameObjects.Container;
  private comboCountText!: Phaser.GameObjects.Text;
  private comboSubText!: Phaser.GameObjects.Text;

  private bannerContainer!: Phaser.GameObjects.Container;
  private bannerBg!: Phaser.GameObjects.Rectangle;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerTimer?: Phaser.Time.TimerEvent;

  // Overlays
  private startOverlay!: Phaser.GameObjects.Container;
  private rosterCards: RosterCard[] = [];
  private detailText!: Phaser.GameObjects.Text;
  private recordText!: Phaser.GameObjects.Text;

  private endOverlay!: Phaser.GameObjects.Container;
  private endTitle!: Phaser.GameObjects.Text;
  private endBody!: Phaser.GameObjects.Text;
  private endPrimaryBg!: Phaser.GameObjects.Rectangle;
  private endPrimaryLabel!: Phaser.GameObjects.Text;
  private endMode: 'next' | 'retry' | 'champion' = 'retry';

  constructor(scene: Phaser.Scene, hudTop: number, callbacks: FightUICallbacks) {
    this.scene = scene;
    this.hudTop = hudTop;
    this.cb = callbacks;

    this.buildVsHud();
    this.buildComboBadge();
    this.buildBanner();
    this.buildStartOverlay();
    this.buildEndOverlay();
  }

  private buildVsHud(): void {
    const y = this.hudTop;

    // P1 Panel (left)
    const p1Panel = this.scene.add.rectangle(154, y + 66, 282, 128, 0x0b1020, 0.92).setScrollFactor(0).setDepth(200);
    p1Panel.setStrokeStyle(1.5, COLORS.cyan, 0.7);

    this.p1NameText = this.scene.add.text(24, y + 12, 'KAIRO [ASSASSIN]', {
      fontFamily: 'monospace',
      fontSize: '13.5px',
      fontStyle: 'bold',
      color: '#38bdf8',
    }).setScrollFactor(0).setDepth(201);

    this.p1LvlText = this.scene.add.text(284, y + 12, 'LV.1', {
      fontFamily: 'monospace',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#fef08a',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(201);

    this.scene.add.rectangle(154, y + 52, 258, 22, 0x1e293b, 1).setScrollFactor(0).setDepth(201);
    this.p1HpFill = this.scene.add.rectangle(25, y + 52, 258, 20, COLORS.emerald, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(202);
    this.p1HpText = this.scene.add.text(154, y + 52, '210 / 210', {
      fontFamily: 'monospace',
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(203);

    this.scene.add.rectangle(154, y + 81, 258, 12, 0x0f172a, 1).setScrollFactor(0).setDepth(201);
    this.p1XpFill = this.scene.add.rectangle(25, y + 81, 0, 10, COLORS.cyan, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(202);
    this.scene.add.text(27, y + 81, 'EXP', {
      fontFamily: 'monospace',
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#e0f2fe',
    }).setOrigin(0, 0.5).setScrollFactor(0).setDepth(203);

    this.scene.add.rectangle(154, y + 104, 258, 14, 0x1a102d, 1).setScrollFactor(0).setDepth(201);
    this.p1MeterFill = this.scene.add.rectangle(25, y + 104, 0, 12, COLORS.violet, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(202);
    this.scene.add.text(27, y + 104, 'AURA', {
      fontFamily: 'monospace',
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#f5d0fe',
    }).setOrigin(0, 0.5).setScrollFactor(0).setDepth(203);

    // Center Round / VS Card
    const midCard = this.scene.add.rectangle(360, y + 66, 110, 128, 0x0e1326, 0.94).setScrollFactor(0).setDepth(200);
    midCard.setStrokeStyle(1.5, 0x475569, 0.9);

    this.roundText = this.scene.add.text(360, y + 20, 'FIGHT 1/4', {
      fontFamily: 'monospace',
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#fbbf24',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(201);

    this.scene.add.text(360, y + 46, 'VS', {
      fontFamily: 'sans-serif',
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#f8fafc',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(201);

    this.scoreText = this.scene.add.text(360, y + 74, '0 PTS', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#94a3b8',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(201);

    const muteBg = this.scene.add.rectangle(360, y + 106, 82, 30, 0x172036, 1).setScrollFactor(0).setDepth(201);
    muteBg.setStrokeStyle(1.2, 0x475569, 0.9).setInteractive({ useHandCursor: true });
    muteBg.on('pointerdown', () => this.cb.onToggleMute());
    this.muteText = this.scene.add.text(360, y + 106, 'SFX ON', {
      fontFamily: 'monospace',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#e2e8f0',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(202);

    // FOE Panel (right)
    const foePanel = this.scene.add.rectangle(566, y + 66, 282, 128, 0x160b14, 0.92).setScrollFactor(0).setDepth(200);
    foePanel.setStrokeStyle(1.5, COLORS.crimson, 0.75);

    this.foeLvlText = this.scene.add.text(436, y + 12, 'LV.1', {
      fontFamily: 'monospace',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#fda4af',
    }).setScrollFactor(0).setDepth(201);

    this.foeNameText = this.scene.add.text(696, y + 12, 'GARRICK [TANK]', {
      fontFamily: 'monospace',
      fontSize: '13.5px',
      fontStyle: 'bold',
      color: '#fbbf24',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(201);

    this.scene.add.rectangle(566, y + 52, 258, 22, 0x2d101d, 1).setScrollFactor(0).setDepth(201);
    this.foeHpFill = this.scene.add.rectangle(437, y + 52, 258, 20, COLORS.crimson, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(202);
    this.foeHpText = this.scene.add.text(566, y + 52, '320 / 320', {
      fontFamily: 'monospace',
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(203);

    this.scene.add.rectangle(566, y + 84, 258, 14, 0x1f0d16, 1).setScrollFactor(0).setDepth(201);
    this.foeEvoFill = this.scene.add.rectangle(437, y + 84, 258, 12, COLORS.gold, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(202);
    this.foeEvoFill.scaleX = 0;
    this.scene.add.text(692, y + 84, 'FOE LVL-UP', {
      fontFamily: 'monospace',
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#fef08a',
    }).setOrigin(1, 0.5).setScrollFactor(0).setDepth(203);

    this.scene.add.text(566, y + 108, 'PARRY WITH TIMED GUARD!', {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#cbd5e1',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(202);
  }

  private buildComboBadge(): void {
    this.comboContainer = this.scene.add.container(36, this.hudTop + 175).setScrollFactor(0).setDepth(220).setVisible(false);
    this.comboCountText = this.scene.add.text(0, 0, '2 HIT', {
      fontFamily: 'sans-serif',
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#38bdf8',
      stroke: '#020617',
      strokeThickness: 6,
    });
    this.comboSubText = this.scene.add.text(4, 42, 'COMBO!', {
      fontFamily: 'monospace',
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#fef08a',
      stroke: '#020617',
      strokeThickness: 4,
    });
    this.comboContainer.add([this.comboCountText, this.comboSubText]);
  }

  private buildBanner(): void {
    this.bannerContainer = this.scene.add.container(GAME_WIDTH / 2, this.hudTop + 260).setScrollFactor(0).setDepth(300).setVisible(false);
    this.bannerBg = this.scene.add.rectangle(0, 0, 580, 96, 0x071022, 0.94);
    this.bannerBg.setStrokeStyle(2.5, COLORS.cyan, 0.95);
    this.bannerTitle = this.scene.add.text(0, -18, 'FIGHT 1', {
      fontFamily: 'sans-serif',
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#f8fafc',
    }).setOrigin(0.5);
    this.bannerSub = this.scene.add.text(0, 20, '', {
      fontFamily: 'monospace',
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#38bdf8',
    }).setOrigin(0.5);
    this.bannerContainer.add([this.bannerBg, this.bannerTitle, this.bannerSub]);
  }

  private buildStartOverlay(): void {
    this.startOverlay = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setScrollFactor(0).setDepth(500);
    const scrim = this.scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x04060d, 0.84).setInteractive();
    const card = this.scene.add.rectangle(0, 0, 660, 1060, 0x081020, 0.96);
    card.setStrokeStyle(2.5, COLORS.cyan, 0.95);

    const kicker = this.scene.add.text(0, -486, '[ ORIGINAL 2D ANIME FIGHTER ]', {
      fontFamily: 'monospace',
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#38bdf8',
    }).setOrigin(0.5);

    const title = this.scene.add.text(0, -434, 'ECLIPSE DUEL', {
      fontFamily: 'sans-serif',
      fontSize: '50px',
      fontStyle: 'bold',
      color: '#f8fafc',
    }).setOrigin(0.5);

    const sub = this.scene.add.text(
      0,
      -380,
      'Pick your Fighter & Role. Clash with Bosses that LEVEL UP mid-fight!',
      {
        fontFamily: 'sans-serif',
        fontSize: '16px',
        color: '#cbd5e1',
      },
    ).setOrigin(0.5);

    this.startOverlay.add([scrim, card, kicker, title, sub]);

    this.rosterCards = [];
    HERO_LIST.forEach((hero, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = col === 0 ? -156 : 156;
      const cy = row === 0 ? -240 : -36;

      const bg = this.scene.add.rectangle(cx, cy, 294, 186, 0x0e182e, 0.96);
      bg.setStrokeStyle(2, 0x334155, 0.9).setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => {
        sound.unlock();
        sound.click();
        this.selectHero(hero.id);
      });

      const nameTxt = this.scene.add.text(cx, cy - 56, hero.name, {
        fontFamily: 'sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#f8fafc',
      }).setOrigin(0.5);

      const roleTxt = this.scene.add.text(cx, cy - 26, `${hero.title.toUpperCase()} · [${hero.role}]`, {
        fontFamily: 'monospace',
        fontSize: '13.5px',
        fontStyle: 'bold',
        color: hero.accentHex,
      }).setOrigin(0.5);

      const kitTxt = this.scene.add.text(
        cx,
        cy + 16,
        `HP ${hero.maxHp} · ATK ${hero.attackDamage}\n[E] ${hero.specialName} · [R] ${hero.ultName}`,
        {
          fontFamily: 'monospace',
          fontSize: '13px',
          color: '#e2e8f0',
          align: 'center',
          lineSpacing: 6,
        },
      ).setOrigin(0.5);

      const descTxt = this.scene.add.text(cx, cy + 64, hero.passiveDesc, {
        fontFamily: 'sans-serif',
        fontSize: '12px',
        color: '#94a3b8',
        align: 'center',
        wordWrap: { width: 266 },
      }).setOrigin(0.5);

      this.rosterCards.push({ id: hero.id, bg, accentColor: hero.accentColor });
      this.startOverlay.add([bg, nameTxt, roleTxt, kitTxt, descTxt]);
    });

    const infoBox = this.scene.add.rectangle(0, 162, 608, 174, 0x0b1528, 0.96).setStrokeStyle(1.4, 0x1e3a5f, 0.9);
    this.detailText = this.scene.add.text(0, 162, '', {
      fontFamily: 'monospace',
      fontSize: '13.5px',
      color: '#e2e8f0',
      align: 'center',
      lineSpacing: 8,
    }).setOrigin(0.5);

    this.recordText = this.scene.add.text(0, 280, '', {
      fontFamily: 'monospace',
      fontSize: '14.5px',
      color: '#fbbf24',
    }).setOrigin(0.5);

    const fightBtn = this.scene.add.rectangle(0, 382, 340, 78, 0x0284c7, 1);
    fightBtn.setStrokeStyle(2.5, 0x7dd3fc, 1).setInteractive({ useHandCursor: true });
    fightBtn.on('pointerdown', () => {
      sound.unlock();
      sound.levelUp();
      this.startOverlay.setVisible(false);
      this.cb.onStartFight(this.selectedHeroId);
    });

    const fightLabel = this.scene.add.text(0, 382, '[ ENTER THE RING ]', {
      fontFamily: 'monospace',
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5);

    this.startOverlay.add([infoBox, this.detailText, this.recordText, fightBtn, fightLabel]);
    this.selectHero('kairo', false);
  }

  private buildEndOverlay(): void {
    this.endOverlay = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setScrollFactor(0).setDepth(520).setVisible(false);
    const scrim = this.scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x030409, 0.85).setInteractive();
    const card = this.scene.add.rectangle(0, 0, 590, 520, 0x0b1222, 0.97);
    card.setStrokeStyle(2.5, COLORS.cyan, 0.95);

    this.endTitle = this.scene.add.text(0, -175, 'VICTORY!', {
      fontFamily: 'sans-serif',
      fontSize: '46px',
      fontStyle: 'bold',
      color: '#38bdf8',
    }).setOrigin(0.5);

    this.endBody = this.scene.add.text(0, -35, '', {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#e2e8f0',
      align: 'center',
      lineSpacing: 12,
    }).setOrigin(0.5);

    this.endPrimaryBg = this.scene.add.rectangle(-128, 155, 236, 72, 0x0284c7, 1);
    this.endPrimaryBg.setStrokeStyle(2.5, 0x7dd3fc, 1).setInteractive({ useHandCursor: true });
    this.endPrimaryBg.on('pointerdown', () => {
      sound.click();
      this.endOverlay.setVisible(false);
      if (this.endMode === 'next') this.cb.onNextFight();
      else this.cb.onRetryFight();
    });
    this.endPrimaryLabel = this.scene.add.text(-128, 155, '[ NEXT BOSS ]', {
      fontFamily: 'monospace',
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5);

    const rosterBtn = this.scene.add.rectangle(128, 155, 236, 72, 0x1e293b, 1);
    rosterBtn.setStrokeStyle(2, 0x64748b, 1).setInteractive({ useHandCursor: true });
    rosterBtn.on('pointerdown', () => {
      sound.click();
      this.endOverlay.setVisible(false);
      this.cb.onOpenRoster();
    });
    const rosterLabel = this.scene.add.text(128, 155, '[ FIGHTERS ]', {
      fontFamily: 'monospace',
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#e2e8f0',
    }).setOrigin(0.5);

    this.endOverlay.add([scrim, card, this.endTitle, this.endBody, this.endPrimaryBg, this.endPrimaryLabel, rosterBtn, rosterLabel]);
  }

  public selectHero(heroId: HeroId, notify = true): void {
    this.selectedHeroId = heroId;
    const hero = HERO_ROSTER[heroId];

    for (const c of this.rosterCards) {
      const picked = c.id === heroId;
      c.bg.setFillStyle(picked ? 0x142646 : 0x0e182e, 0.96);
      c.bg.setStrokeStyle(picked ? 3 : 1.5, picked ? c.accentColor : 0x334155, picked ? 1 : 0.85);
    }

    this.detailText.setText(
      `SELECTED: ${hero.name}, ${hero.title} [${hero.role}]\n` +
        `${hero.summary}\n\n` +
        `MOVE: Left/Right (A/D) · JUMP: W · GUARD/PARRY: S\n` +
        `STRIKE: Space/J · DASH: Shift/K · SKILL: E · ULT: R`,
    );

    if (notify) {
      this.cb.onSelectHero(heroId);
    }
  }

  public showStartOverlay(): void {
    this.startOverlay.setVisible(true);
  }

  public setRecord(progress: SaveProgress): void {
    if (progress.bestScore > 0 || progress.wins > 0) {
      this.recordText.setText(
        `CAREER WINS: ${progress.wins} · MAX COMBO: ${progress.bestCombo} · BEST: ${progress.bestScore} PTS`,
      );
    } else {
      this.recordText.setText('4 EVOLVING CHALLENGERS AWAIT IN THE ARENA');
    }
  }

  public updateHud(opts: {
    heroId: HeroId;
    p1Level: number;
    p1Hp: number;
    p1MaxHp: number;
    p1Shield: number;
    p1Xp: number;
    p1XpNeed: number;
    p1Meter: number;
    fightIndex: number;
    foeLevel: number;
    foeHp: number;
    foeMaxHp: number;
    foeEvo: number;
    score: number;
    muted: boolean;
  }): void {
    const hero = HERO_ROSTER[opts.heroId];
    const boss = BOSS_LADDER[opts.fightIndex];

    this.p1NameText.setText(`${hero.name} [${hero.role}]`).setColor(hero.accentHex);
    this.p1LvlText.setText(`LV.${opts.p1Level}`);
    this.p1HpFill.width = 258 * Phaser.Math.Clamp(opts.p1Hp / Math.max(1, opts.p1MaxHp), 0, 1);
    const shieldStr = opts.p1Shield > 0 ? `+${Math.ceil(opts.p1Shield)}` : '';
    this.p1HpText.setText(`${Math.ceil(opts.p1Hp)}${shieldStr} / ${opts.p1MaxHp}`);
    this.p1XpFill.width = 258 * Phaser.Math.Clamp(opts.p1Xp / Math.max(1, opts.p1XpNeed), 0, 1);
    this.p1MeterFill.width = 258 * Phaser.Math.Clamp(opts.p1Meter / 100, 0, 1);
    this.p1MeterFill.setFillStyle(opts.p1Meter >= 100 ? COLORS.gold : COLORS.violet, 1);

    this.foeNameText.setText(`${boss.name} [${boss.role.split(' ')[0]}]`).setColor(boss.accentHex);
    this.foeLvlText.setText(`LV.${opts.foeLevel}`);
    this.foeHpFill.scaleX = Phaser.Math.Clamp(opts.foeHp / Math.max(1, opts.foeMaxHp), 0, 1);
    this.foeHpText.setText(`${Math.ceil(opts.foeHp)} / ${opts.foeMaxHp}`);
    this.foeEvoFill.scaleX = Phaser.Math.Clamp(opts.foeEvo / 100, 0, 1);

    this.roundText.setText(`FIGHT ${opts.fightIndex + 1}/${BOSS_LADDER.length}`);
    this.scoreText.setText(`${opts.score} PTS`);
    this.muteText.setText(opts.muted ? 'MUTED' : 'SFX ON').setColor(opts.muted ? '#f87171' : '#e2e8f0');
  }

  public showCombo(hits: number): void {
    if (hits < 2) {
      this.comboContainer.setVisible(false);
      return;
    }
    this.comboContainer.setVisible(true);
    this.comboCountText.setText(`${hits} HIT`);
    this.comboCountText.setColor(hits >= 8 ? '#fbbf24' : hits >= 5 ? '#c084fc' : '#38bdf8');
    this.scene.tweens.killTweensOf(this.comboContainer);
    this.comboContainer.setScale(1.22);
    this.scene.tweens.add({ targets: this.comboContainer, scaleX: 1, scaleY: 1, duration: 140 });
  }

  public showBanner(title: string, sub: string, accentColor = COLORS.cyan, durationMs = 1500): void {
    this.bannerTitle.setText(title);
    this.bannerSub.setText(sub).setColor(`#${accentColor.toString(16).padStart(6, '0')}`);
    this.bannerBg.setStrokeStyle(2.5, accentColor, 0.95);
    this.bannerContainer.setVisible(true).setAlpha(0).setScale(0.9);
    this.scene.tweens.killTweensOf(this.bannerContainer);
    this.scene.tweens.add({
      targets: this.bannerContainer,
      alpha: 1,
      scaleX: 1,
      scaleY: 1,
      duration: 160,
      ease: 'Back.easeOut',
    });

    this.bannerTimer?.remove();
    this.bannerTimer = this.scene.time.delayedCall(durationMs, () => {
      this.scene.tweens.add({
        targets: this.bannerContainer,
        alpha: 0,
        duration: 220,
        onComplete: () => this.bannerContainer.setVisible(false),
      });
    });
  }

  public showEndOverlay(mode: 'next' | 'retry' | 'champion', title: string, body: string, accentHex: string): void {
    this.endMode = mode;
    this.endTitle.setText(title).setColor(accentHex);
    this.endBody.setText(body);
    this.endPrimaryLabel.setText(mode === 'next' ? '[ NEXT FIGHT ]' : '[ REMATCH ]');
    this.endOverlay.setVisible(true);
  }
}
