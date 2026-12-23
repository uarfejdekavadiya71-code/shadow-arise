import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { HeroId, SaveProgress } from './types';

const SAVE_KEY = 'eclipse_duel_progress_v1';

const VALID_HEROES: ReadonlySet<string> = new Set(['kairo', 'bren', 'lyra', 'vex']);

const DEFAULT_PROGRESS: SaveProgress = {
  wins: 0,
  bestCombo: 0,
  bestScore: 0,
  lastHeroId: 'kairo',
};

let memoryProgress: SaveProgress = { ...DEFAULT_PROGRESS };

type HapticArg = Parameters<typeof RundotGameAPI.triggerHapticAsync>[0];

export function triggerHaptic(style: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error'): void {
  try {
    void RundotGameAPI.triggerHapticAsync(style as unknown as HapticArg).catch(() => {});
  } catch {
    // Ignore outside RUN host
  }
}

export function trackEvent(name: string, payload?: Record<string, unknown>): void {
  try {
    void RundotGameAPI.analytics.recordCustomEvent(name, payload).catch(() => {});
  } catch {
    // Ignore outside RUN host
  }
}

export function trackFunnel(step: number, name: string): void {
  try {
    void RundotGameAPI.analytics.trackFunnelStep(step, name, 'gameplay', 1).catch(() => {});
  } catch {
    // Ignore outside RUN host
  }
}

export function getSafeAreaInsets(): { top: number; bottom: number; left: number; right: number } {
  try {
    const area = RundotGameAPI.system.getSafeArea();
    return {
      top: Math.max(0, Number(area?.top) || 0),
      bottom: Math.max(0, Number(area?.bottom) || 0),
      left: Math.max(0, Number(area?.left) || 0),
      right: Math.max(0, Number(area?.right) || 0),
    };
  } catch {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

export async function loadProgress(): Promise<SaveProgress> {
  try {
    const raw = await RundotGameAPI.appStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveProgress>;
      const heroId =
        typeof parsed.lastHeroId === 'string' && VALID_HEROES.has(parsed.lastHeroId)
          ? (parsed.lastHeroId as HeroId)
          : 'kairo';
      memoryProgress = {
        wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
        bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
        bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
        lastHeroId: heroId,
      };
    }
  } catch {
    // Fallback to default
  }
  return { ...memoryProgress };
}

export async function saveProgress(next: SaveProgress): Promise<void> {
  memoryProgress = { ...next };
  try {
    await RundotGameAPI.appStorage.setItem(SAVE_KEY, JSON.stringify(memoryProgress));
  } catch {
    // Ignore outside host
  }
}
