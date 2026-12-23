import Phaser from 'phaser';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { GAME_HEIGHT, GAME_WIDTH } from './game/constants';
import { sound } from './game/sound';
import BootScene from './scenes/BootScene';
import FightScene from './scenes/FightScene';
import './style.css';

let bootStep1Fired = false;

RundotGameAPI.lifecycles.onPause(() => {
  sound.suspend();
  RundotGameAPI.analytics.recordCustomEvent('game_paused');
});
RundotGameAPI.lifecycles.onResume(() => {
  sound.resume();
  RundotGameAPI.analytics.recordCustomEvent('game_resumed');
});
RundotGameAPI.lifecycles.onSleep(() => {
  sound.suspend();
  RundotGameAPI.analytics.recordCustomEvent('game_sleep');
});
RundotGameAPI.lifecycles.onQuit(() => {
  sound.suspend();
  RundotGameAPI.analytics.recordCustomEvent('game_quit');
});

function bootstrap(): void {
  try {
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      parent: 'app',
      backgroundColor: '#070811',
      scene: [BootScene, FightScene],
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
    };

    new Phaser.Game(config);
    RundotGameAPI.analytics.recordCustomEvent('game_loaded');
    if (!bootStep1Fired) {
      bootStep1Fired = true;
      RundotGameAPI.analytics.trackFunnelStep(1, 'game_loaded', 'boot', 1);
    }
  } catch (error) {
    console.error('[Main] Bootstrap error:', error);
  }
}

bootstrap();
