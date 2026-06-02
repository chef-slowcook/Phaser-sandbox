import Phaser from 'phaser';
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  PLAYER_BLAST_DECAY,
  PLAYER_BLAST_MAX_SPEED,
  PLAYER_SIZE,
  PLAYER_SPEED,
  PLAYER_START_X,
  PLAYER_START_Y,
  SCENE_BACKGROUND_COLOR,
  STREAM_SPAWN_AHEAD_DISTANCE
} from './constants';
import {
  fireProjectile,
  getMovementDirection,
  handleGrenadeHitWall,
  handlePointerDown,
  handleProjectileHitWall,
  throwGrenade,
  updateAimDirection,
  updateGrenades,
  updatePlayerBlastVelocity,
  updateProjectiles
} from './combat';
import { updateDebris } from './debris';
import { cleanupStreamedObjects, ensureWallStreamAhead, initializeWallStream, updateCameraFollow } from './world';
import {
  getSelectedBulletWeapon,
  getSelectedExplosiveWeapon,
  getWeaponSelectionLabel,
  initializeWeaponState,
  scrollWeaponSelection
} from './weapons';
import { initializeScoreState, updateScoreHud } from './score';

function createHud(scene) {
  [
    { y: 20, text: 'Move with WASD or the arrow keys', size: '18px', color: '#e2e8f0' },
    { y: 46, text: 'The camera only advances right after you cross mid-screen', size: '14px', color: '#94a3b8' },
    { y: 66, text: 'Left click fires bullets, right click fires explosives', size: '14px', color: '#94a3b8' },
    { y: 86, text: 'Space toggles auto-walk right, middle click swaps wheel focus', size: '14px', color: '#94a3b8' }
  ].forEach(({ y, text, size, color }) => {
    scene.add
      .text(24, y, text, {
        fontFamily: 'Courier New',
        fontSize: size,
        color
      })
      .setDepth(10)
      .setScrollFactor(0);
  });

  scene.hud = {
    bulletWeaponText: scene.add
      .text(24, 112, '', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#bfdbfe'
      })
      .setDepth(10)
      .setScrollFactor(0),
    explosiveWeaponText: scene.add
      .text(24, 132, '', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#fecaca'
      })
      .setDepth(10)
      .setScrollFactor(0),
    selectionText: scene.add
      .text(24, 152, '', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#fcd34d'
      })
      .setDepth(10)
      .setScrollFactor(0),
    movementText: scene.add
      .text(24, 172, '', {
        fontFamily: 'Courier New',
        fontSize: '14px',
        color: '#86efac'
      })
      .setDepth(10)
      .setScrollFactor(0)
  };

  scene.refreshHud();
}

function refreshHud(scene) {
  scene.hud.bulletWeaponText.setText(`Left click weapon: ${getSelectedBulletWeapon(scene).name}`);
  scene.hud.explosiveWeaponText.setText(`Right click weapon: ${getSelectedExplosiveWeapon(scene).name}`);
  scene.hud.selectionText.setText(`Wheel edits: ${getWeaponSelectionLabel(scene)} | Press L to restart`);

  let movementLabel = `Auto-walk right: ${scene.autoMoveRight ? 'On' : 'Off'}`;

  if (scene.moveTarget) {
    movementLabel = scene.resumeAutoMoveAfterTarget
      ? 'Click move active: Auto-walk resumes after arrival'
      : 'Click move active: Traveling to middle-click target';
  }

  scene.hud.movementText.setText(movementLabel);
}

function setupInputs(scene) {
  scene.input.keyboard.addCapture('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,G,L');

  scene.cursors = scene.input.keyboard.createCursorKeys();
  scene.wasd = scene.input.keyboard.addKeys({
    up: Phaser.Input.Keyboard.KeyCodes.W,
    down: Phaser.Input.Keyboard.KeyCodes.S,
    left: Phaser.Input.Keyboard.KeyCodes.A,
    right: Phaser.Input.Keyboard.KeyCodes.D
  });

  scene.autoMoveKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
  scene.grenadeKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.G);
  scene.restartKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);

  if (scene.pointerHandler) {
    scene.input.off('pointerdown', scene.pointerHandler);
  }

  scene.pointerHandler = (pointer) => handlePointerDown(scene, pointer);
  scene.input.on('pointerdown', scene.pointerHandler);

  if (scene.wheelHandler) {
    scene.input.off('wheel', scene.wheelHandler);
  }

  scene.wheelHandler = (pointer, currentlyOver, deltaX, deltaY) => {
    if (scrollWeaponSelection(scene, deltaY)) {
      scene.refreshHud();
    }
  };
  scene.input.on('wheel', scene.wheelHandler);
}

export class MainScene extends Phaser.Scene {
  constructor() {
    super('main');
  }

  create() {
    this.cameras.main.setBackgroundColor(SCENE_BACKGROUND_COLOR);
    initializeWeaponState(this);
    this.autoMoveRight = false;
    this.moveTarget = null;
    this.resumeAutoMoveAfterTarget = false;
    this.playerBlastVelocity = new Phaser.Math.Vector2();
    this.playerBlastDecay = PLAYER_BLAST_DECAY;
    this.refreshHud = () => refreshHud(this);
    createHud(this);
    initializeScoreState(this);
    setupInputs(this);

    this.lastAim = new Phaser.Math.Vector2(1, 0);

    this.wallChunks = this.add.group();
    this.projectiles = this.add.group();
    this.grenades = this.add.group();
    this.debris = this.add.group();

    this.player = this.add.rectangle(PLAYER_START_X, PLAYER_START_Y, PLAYER_SIZE, PLAYER_SIZE, 0x38bdf8);
    this.physics.add.existing(this.player);

    const playerBody = this.player.body;

    playerBody.setAllowGravity(false);
    playerBody.setMaxVelocity(PLAYER_SPEED + PLAYER_BLAST_MAX_SPEED, PLAYER_SPEED + PLAYER_BLAST_MAX_SPEED);
    playerBody.setCollideWorldBounds(true);

    initializeWallStream(this);

    this.physics.add.collider(this.player, this.wallChunks);
    this.physics.add.collider(this.grenades, this.wallChunks, (grenade, wallChunk) => {
      handleGrenadeHitWall(this, grenade, wallChunk);
    });
    this.physics.add.collider(this.debris, this.wallChunks);
    this.physics.add.overlap(this.projectiles, this.wallChunks, (projectile, wallChunk) => {
      handleProjectileHitWall(this, projectile, wallChunk);
    });
  }

  update(now, delta) {
    if (Phaser.Input.Keyboard.JustDown(this.restartKey)) {
      this.scene.restart();

      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.autoMoveKey)) {
      this.autoMoveRight = !this.autoMoveRight;
      this.refreshHud();
    }

    const direction = getMovementDirection(this);

    if (direction.lengthSq() > 0) {
      direction.normalize().scale(PLAYER_SPEED);
    }

    updateAimDirection(this, direction);

    if (this.input.activePointer.leftButtonDown()) {
      fireProjectile(this, now);
    }

    if (Phaser.Input.Keyboard.JustDown(this.grenadeKey)) {
      throwGrenade(this, now);
    }

    updatePlayerBlastVelocity(this, delta);

    direction.x += this.playerBlastVelocity.x;
    direction.y += this.playerBlastVelocity.y;

    this.player.body.setVelocity(direction.x, direction.y);
    updateCameraFollow(this);
    ensureWallStreamAhead(
      this,
      Math.max(
        this.player.x + STREAM_SPAWN_AHEAD_DISTANCE,
        this.cameras.main.scrollX + GAME_WIDTH + STREAM_SPAWN_AHEAD_DISTANCE
      )
    );
    updateProjectiles(this, now);
    updateGrenades(this, now);
    updateDebris(this, now);
    updateScoreHud(this, now, delta);
    cleanupStreamedObjects(this);
  }
}