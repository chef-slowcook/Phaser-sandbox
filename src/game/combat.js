import Phaser from 'phaser';
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  PLAYER_BLAST_FORCE_MULTIPLIER,
  PLAYER_BLAST_MAX_SPEED,
  PLAYER_SIZE,
  STREAM_CLEANUP_DISTANCE,
  STREAM_SPAWN_AHEAD_DISTANCE
} from './constants';
import { pushDebrisFromExplosion } from './debris';
import { destroyMember, getExplosionImpactScale } from './utils';
import { blastWallAt, chipWallChunk, getImpactSide } from './world';
import {
  cycleWeaponSelection,
  getSelectedBulletWeapon,
  getSelectedExplosiveWeapon
} from './weapons';

const MOVE_TARGET_REACHED_DISTANCE = PLAYER_SIZE * 0.45;

function clearMoveTarget(scene) {
  const shouldResumeAutoMove = scene.resumeAutoMoveAfterTarget;

  scene.moveTarget = null;
  scene.resumeAutoMoveAfterTarget = false;

  if (shouldResumeAutoMove) {
    scene.autoMoveRight = true;
  }

  scene.refreshHud?.();
}

function setMoveTarget(scene, pointer) {
  pointer.updateWorldPoint(scene.cameras.main);

  const worldBounds = scene.physics.world.bounds;
  const halfSize = PLAYER_SIZE / 2;

  scene.moveTarget = new Phaser.Math.Vector2(
    Phaser.Math.Clamp(pointer.worldX, worldBounds.x + halfSize, worldBounds.right - halfSize),
    Phaser.Math.Clamp(pointer.worldY, worldBounds.y + halfSize, worldBounds.bottom - halfSize)
  );
  scene.resumeAutoMoveAfterTarget = scene.resumeAutoMoveAfterTarget || scene.autoMoveRight;
  scene.autoMoveRight = false;
}

function getMoveTargetDirection(scene) {
  if (!scene.moveTarget) {
    return null;
  }

  const delta = new Phaser.Math.Vector2(scene.moveTarget.x - scene.player.x, scene.moveTarget.y - scene.player.y);

  if (delta.lengthSq() <= MOVE_TARGET_REACHED_DISTANCE * MOVE_TARGET_REACHED_DISTANCE) {
    clearMoveTarget(scene);

    return new Phaser.Math.Vector2();
  }

  return delta.normalize();
}

function pushPlayerFromExplosion(scene, x, y, radius, force) {
  const distance = Phaser.Math.Distance.Between(x, y, scene.player.x, scene.player.y);

  if (distance > radius) {
    return;
  }

  const direction = new Phaser.Math.Vector2(scene.player.x - x, scene.player.y - y);

  if (direction.lengthSq() === 0) {
    direction.setToPolar(Phaser.Math.FloatBetween(0, Math.PI * 2), 1);
  } else {
    direction.normalize();
  }

  const blast = force * PLAYER_BLAST_FORCE_MULTIPLIER * getExplosionImpactScale(distance, radius);

  scene.playerBlastVelocity.add(direction.scale(blast));

  if (scene.playerBlastVelocity.length() > PLAYER_BLAST_MAX_SPEED) {
    scene.playerBlastVelocity.setLength(PLAYER_BLAST_MAX_SPEED);
  }
}

function hasActiveManualCharge(scene, weaponId) {
  return scene.grenades
    .getChildren()
    .some((grenade) => grenade.active && grenade.weapon?.id === weaponId);
}

function detonateStuckManualCharge(scene, weaponId) {
  const stuckCharge = scene.grenades
    .getChildren()
    .find((grenade) => grenade.active && grenade.weapon?.id === weaponId && grenade.isStuck);

  if (!stuckCharge) {
    return false;
  }

  explodeGrenade(scene, stuckCharge);

  return true;
}

function stickGrenadeToWall(grenade, wallChunk) {
  const impactSide = getImpactSide(grenade, wallChunk);
  const radius = grenade.displayWidth / 2;
  const bounds = {
    left: wallChunk.x - wallChunk.width / 2,
    right: wallChunk.x + wallChunk.width / 2,
    top: wallChunk.y - wallChunk.height / 2,
    bottom: wallChunk.y + wallChunk.height / 2
  };

  let stuckX = grenade.x;
  let stuckY = grenade.y;

  switch (impactSide) {
    case 'left':
      stuckX = bounds.left - radius + 1;
      stuckY = Phaser.Math.Clamp(grenade.y, bounds.top + radius, bounds.bottom - radius);
      break;
    case 'right':
      stuckX = bounds.right + radius - 1;
      stuckY = Phaser.Math.Clamp(grenade.y, bounds.top + radius, bounds.bottom - radius);
      break;
    case 'top':
      stuckX = Phaser.Math.Clamp(grenade.x, bounds.left + radius, bounds.right - radius);
      stuckY = bounds.top - radius + 1;
      break;
    default:
      stuckX = Phaser.Math.Clamp(grenade.x, bounds.left + radius, bounds.right - radius);
      stuckY = bounds.bottom + radius - 1;
      break;
  }

  grenade.setPosition(stuckX, stuckY);
  grenade.isStuck = true;
  grenade.stuckWall = wallChunk;
  grenade.stuckOffsetX = stuckX - wallChunk.x;
  grenade.stuckOffsetY = stuckY - wallChunk.y;
  grenade.setFillStyle(grenade.weapon?.warningColor ?? grenade.weapon?.color ?? 0xffffff);

  const body = grenade.body;

  body.stop();
  body.moves = false;
  body.enable = false;
}

export function handlePointerDown(scene, pointer) {
  if (pointer.button === 1 || pointer.middleButtonDown()) {
    setMoveTarget(scene, pointer);
    cycleWeaponSelection(scene);
    scene.refreshHud?.();

    return;
  }

  if (pointer.button === 2 || pointer.rightButtonDown()) {
    throwGrenade(scene, scene.time.now, pointer);

    return;
  }

  if (pointer.button === 0 || pointer.leftButtonDown()) {
    fireProjectile(scene, scene.time.now, pointer);
  }
}

export function getMovementDirection(scene) {
  const moveTargetDirection = getMoveTargetDirection(scene);

  if (moveTargetDirection) {
    return moveTargetDirection;
  }

  let horizontal = 0;
  let vertical = 0;

  if (scene.autoMoveRight) {
    horizontal += 1;
  }

  if (scene.cursors.left.isDown || scene.wasd.left.isDown) {
    horizontal -= 1;
  }

  if (scene.cursors.right.isDown || scene.wasd.right.isDown) {
    horizontal += 1;
  }

  if (scene.cursors.up.isDown || scene.wasd.up.isDown) {
    vertical -= 1;
  }

  if (scene.cursors.down.isDown || scene.wasd.down.isDown) {
    vertical += 1;
  }

  return new Phaser.Math.Vector2(horizontal, vertical);
}

export function getAimDirection(scene, pointer = scene.input.activePointer, allowFallback = true) {
  if (pointer && (pointer.x !== 0 || pointer.y !== 0 || pointer.isDown)) {
    pointer.updateWorldPoint(scene.cameras.main);

    const aim = new Phaser.Math.Vector2(pointer.worldX - scene.player.x, pointer.worldY - scene.player.y);

    if (aim.lengthSq() > 100) {
      return aim.normalize();
    }
  }

  return allowFallback ? scene.lastAim.clone() : null;
}

export function updateAimDirection(scene, movement) {
  const pointerAim = getAimDirection(scene, scene.input.activePointer, false);

  if (pointerAim) {
    scene.lastAim.copy(pointerAim);

    return;
  }

  if (movement.lengthSq() > 0) {
    scene.lastAim.copy(movement.clone().normalize());
  }
}

export function fireProjectile(scene, now, pointer = scene.input.activePointer) {
  const weapon = getSelectedBulletWeapon(scene);

  if (now < scene.nextBulletAt) {
    return;
  }

  const direction = getAimDirection(scene, pointer);

  if (direction.lengthSq() === 0) {
    return;
  }

  scene.nextBulletAt = now + weapon.cooldown;

  const pelletCount = weapon.pellets ?? 1;
  const spreadAngle = weapon.spreadAngle ?? 0;
  const angleStep = pelletCount > 1 ? spreadAngle / (pelletCount - 1) : 0;
  const startAngle = pelletCount > 1 ? -spreadAngle / 2 : 0;

  for (let index = 0; index < pelletCount; index += 1) {
    const shotDirection = direction.clone().rotate(Phaser.Math.DegToRad(startAngle + angleStep * index));
    const offset = shotDirection.clone().scale(PLAYER_SIZE * 0.7);
    const projectile = scene.add.rectangle(
      scene.player.x + offset.x,
      scene.player.y + offset.y,
      weapon.projectileSize,
      weapon.projectileSize,
      weapon.projectileColor
    );

    projectile.expiresAt = now + weapon.projectileLifetime;
    projectile.weapon = weapon;

    scene.physics.add.existing(projectile);

    const body = projectile.body;

    body.setAllowGravity(false);
    body.setVelocity(shotDirection.x * weapon.projectileSpeed, shotDirection.y * weapon.projectileSpeed);

    scene.projectiles.add(projectile);
  }
}

export function throwGrenade(scene, now, pointer = scene.input.activePointer) {
  const weapon = getSelectedExplosiveWeapon(scene);

  if (weapon.detonationMode === 'manual-sticky') {
    if (detonateStuckManualCharge(scene, weapon.id)) {
      return;
    }

    if (hasActiveManualCharge(scene, weapon.id)) {
      return;
    }
  }

  if (now < scene.nextExplosiveAt) {
    return;
  }

  const direction = getAimDirection(scene, pointer);

  if (direction.lengthSq() === 0) {
    return;
  }

  scene.nextExplosiveAt = now + weapon.cooldown;

  const offset = direction.clone().scale(PLAYER_SIZE * 0.8);
  const grenade = scene.add.circle(scene.player.x + offset.x, scene.player.y + offset.y, weapon.size, weapon.color);

  grenade.fuseAt = weapon.detonationMode === 'timed' ? now + weapon.fuse : Number.POSITIVE_INFINITY;
  grenade.isStuck = false;
  grenade.stuckWall = null;
  grenade.stuckOffsetX = 0;
  grenade.stuckOffsetY = 0;
  grenade.weapon = weapon;

  scene.physics.add.existing(grenade);

  const body = grenade.body;

  body.setAllowGravity(false);
  body.setBounce(weapon.bounce, weapon.bounce);
  body.setCollideWorldBounds(weapon.detonationMode === 'timed');
  body.setDrag(weapon.drag, weapon.drag);
  body.setVelocity(direction.x * weapon.speed, direction.y * weapon.speed);

  scene.grenades.add(grenade);
}

export function handleGrenadeHitWall(scene, grenade, wallChunk) {
  if (!grenade.active || !wallChunk.active || grenade.isStuck) {
    return;
  }

  const weapon = grenade.weapon ?? getSelectedExplosiveWeapon(scene);

  if (weapon.detonationMode === 'impact') {
    explodeGrenade(scene, grenade);

    return;
  }

  if (weapon.detonationMode === 'manual-sticky') {
    stickGrenadeToWall(grenade, wallChunk);
  }
}

export function handleProjectileHitWall(scene, projectile, wallChunk) {
  if (!projectile.active || !wallChunk.active) {
    return;
  }

  const impactX = projectile.x;
  const impactY = projectile.y;
  const impactSide = getImpactSide(projectile, wallChunk);
  const weapon = projectile.weapon ?? getSelectedBulletWeapon(scene);

  destroyMember(scene.projectiles, projectile);
  spawnExplosionPulse(scene, impactX, impactY, weapon.impactPulseRadius, weapon.impactColor, weapon.impactDuration);

  for (let hit = 0; hit < weapon.chipDamage && wallChunk.active; hit += 1) {
    chipWallChunk(scene, wallChunk, impactSide, impactX, impactY);
  }
}

export function spawnExplosionPulse(scene, x, y, radius, color, duration) {
  const pulse = scene.add.circle(x, y, 8, color, 0.28);

  scene.tweens.add({
    targets: pulse,
    radius,
    alpha: 0,
    duration,
    onComplete: () => {
      pulse.destroy();
    }
  });
}

export function explodeGrenade(scene, grenade) {
  if (!grenade.active) {
    return;
  }

  const weapon = grenade.weapon ?? getSelectedExplosiveWeapon(scene);
  const explosionX = grenade.x;
  const explosionY = grenade.y;

  destroyMember(scene.grenades, grenade);
  spawnExplosionPulse(scene, explosionX, explosionY, weapon.radiusPulse, weapon.color, weapon.pulseDuration);
  scene.cameras.main.shake(weapon.shakeDuration, weapon.shakeIntensity);
  blastWallAt(scene, explosionX, explosionY, weapon.blastRadius, weapon.maxChunks, weapon.force);
  pushDebrisFromExplosion(
    scene,
    explosionX,
    explosionY,
    weapon.blastRadius * weapon.debrisPushRadiusMultiplier,
    weapon.debrisPushForce
  );
  pushPlayerFromExplosion(scene, explosionX, explosionY, weapon.blastRadius, weapon.force);
}

export function updatePlayerBlastVelocity(scene, delta) {
  if (!scene.playerBlastVelocity || scene.playerBlastVelocity.lengthSq() === 0) {
    return;
  }

  const damping = Math.exp(-scene.playerBlastDecay * delta);

  scene.playerBlastVelocity.scale(damping);

  if (scene.playerBlastVelocity.lengthSq() < 16) {
    scene.playerBlastVelocity.set(0, 0);
  }
}

export function updateProjectiles(scene, now) {
  const leftLimit = scene.cameras.main.scrollX - 60;
  const rightLimit = scene.cameras.main.scrollX + GAME_WIDTH + STREAM_SPAWN_AHEAD_DISTANCE;

  scene.projectiles.getChildren().forEach((projectile) => {
    if (!projectile.active) {
      return;
    }

    if (
      now >= projectile.expiresAt ||
      projectile.x < leftLimit ||
      projectile.x > rightLimit ||
      projectile.y < -30 ||
      projectile.y > GAME_HEIGHT + 30
    ) {
      destroyMember(scene.projectiles, projectile);
    }
  });
}

export function updateGrenades(scene, now) {
  scene.grenades.getChildren().forEach((grenade) => {
    if (!grenade.active) {
      return;
    }

    const weapon = grenade.weapon ?? getSelectedExplosiveWeapon(scene);

    if (grenade.x < scene.cameras.main.scrollX - STREAM_CLEANUP_DISTANCE) {
      destroyMember(scene.grenades, grenade);

      return;
    }

    if (grenade.isStuck) {
      if (grenade.stuckWall?.active) {
        grenade.setPosition(grenade.stuckWall.x + grenade.stuckOffsetX, grenade.stuckWall.y + grenade.stuckOffsetY);
      } else {
        grenade.stuckWall = null;
      }

      grenade.setFillStyle(weapon.warningColor ?? weapon.color);

      return;
    }

    if (weapon.detonationMode !== 'timed') {
      grenade.setFillStyle(weapon.color);

      return;
    }

    const timeLeft = grenade.fuseAt - now;

    grenade.setFillStyle(timeLeft < Math.min(220, weapon.fuse * 0.3) ? weapon.warningColor : weapon.color);

    if (timeLeft <= 0) {
      explodeGrenade(scene, grenade);
    }
  });
}