export type HeroId = 'kairo' | 'bren' | 'lyra' | 'vex';

export type FighterRole = 'ASSASSIN' | 'VANGUARD' | 'MAGE' | 'SUMMONER';

export type WeaponVisual = 'daggers' | 'gauntlet' | 'staff' | 'scythe' | 'halberd' | 'rapier' | 'greatsword';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'attack'
  | 'guard'
  | 'dash'
  | 'hitstun'
  | 'windup'
  | 'skill'
  | 'ultimate';

export interface HeroSpec {
  id: HeroId;
  name: string;
  title: string;
  role: FighterRole;
  weapon: WeaponVisual;
  accentHex: string;
  accentColor: number;
  bodyColor: number;
  trimColor: number;
  maxHp: number;
  moveSpeed: number;
  attackDamage: number;
  attackRange: number;
  attackCooldownMs: number;
  specialName: string;
  specialCost: number;
  ultName: string;
  passiveDesc: string;
  summary: string;
}

export interface BossSpec {
  id: string;
  name: string;
  title: string;
  role: string;
  weapon: WeaponVisual;
  accentHex: string;
  accentColor: number;
  bodyColor: number;
  trimColor: number;
  maxHp: number;
  moveSpeed: number;
  baseDamage: number;
  attackRange: number;
  windupMs: number;
  scale: number;
}

export interface SaveProgress {
  wins: number;
  bestCombo: number;
  bestScore: number;
  lastHeroId: HeroId;
}
