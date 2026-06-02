 import Phaser from 'phaser';
import './style.css';
import { MainScene } from './game/MainScene';
import { GAME_HEIGHT, GAME_WIDTH, SCENE_BACKGROUND_STYLE } from './game/constants';

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  disableContextMenu: true,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: SCENE_BACKGROUND_STYLE,
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 0 },
      debug: false
    }
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: MainScene
};

new Phaser.Game(config);