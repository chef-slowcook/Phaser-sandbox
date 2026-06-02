import Phaser from 'phaser';
import { DEBRIS_LIFETIME, DEBRIS_MIN_SIZE, STREAM_CLEANUP_DISTANCE } from './constants';
import { darkenColor, destroyMember, getExplosionImpactScale } from './utils';

export function createDebrisFragments(sourceWidth, sourceHeight, splitBudget) {
  const fragments = [{ width: sourceWidth, height: sourceHeight, offsetX: 0, offsetY: 0 }];

  for (let index = 0; index < Math.max(0, splitBudget - 1); index += 1) {
    if (!splitDebrisFragment(fragments)) {
      break;
    }
  }

  const randomExtraSplits = Phaser.Math.Between(0, splitBudget);

  for (let index = 0; index < randomExtraSplits; index += 1) {
    if (Math.random() > 0.48) {
      continue;
    }

    if (!splitDebrisFragment(fragments)) {
      break;
    }
  }

  return fragments;
}

function splitDebrisFragment(fragments) {
  const candidateIndex = fragments.reduce((bestIndex, fragment, index, source) => {
    const canSplitWidth = fragment.width >= DEBRIS_MIN_SIZE * 2;
    const canSplitHeight = fragment.height >= DEBRIS_MIN_SIZE * 2;

    if (!canSplitWidth && !canSplitHeight) {
      return bestIndex;
    }

    if (bestIndex === -1) {
      return index;
    }

    const currentArea = fragment.width * fragment.height;
    const bestArea = source[bestIndex].width * source[bestIndex].height;

    return currentArea > bestArea ? index : bestIndex;
  }, -1);

  if (candidateIndex === -1) {
    return false;
  }

  const fragment = fragments[candidateIndex];
  const canSplitWidth = fragment.width >= DEBRIS_MIN_SIZE * 2;
  const canSplitHeight = fragment.height >= DEBRIS_MIN_SIZE * 2;
  const splitVertically = canSplitWidth && (!canSplitHeight || fragment.width >= fragment.height);
  const nextFragments = [];

  if (splitVertically) {
    const leftWidth = Phaser.Math.FloatBetween(DEBRIS_MIN_SIZE, fragment.width - DEBRIS_MIN_SIZE);
    const rightWidth = fragment.width - leftWidth;
    const leftEdge = fragment.offsetX - fragment.width / 2;

    nextFragments.push(
      {
        width: leftWidth,
        height: fragment.height,
        offsetX: leftEdge + leftWidth / 2,
        offsetY: fragment.offsetY
      },
      {
        width: rightWidth,
        height: fragment.height,
        offsetX: leftEdge + leftWidth + rightWidth / 2,
        offsetY: fragment.offsetY
      }
    );
  } else {
    const topHeight = Phaser.Math.FloatBetween(DEBRIS_MIN_SIZE, fragment.height - DEBRIS_MIN_SIZE);
    const bottomHeight = fragment.height - topHeight;
    const topEdge = fragment.offsetY - fragment.height / 2;

    nextFragments.push(
      {
        width: fragment.width,
        height: topHeight,
        offsetX: fragment.offsetX,
        offsetY: topEdge + topHeight / 2
      },
      {
        width: fragment.width,
        height: bottomHeight,
        offsetX: fragment.offsetX,
        offsetY: topEdge + topHeight + bottomHeight / 2
      }
    );
  }

  fragments.splice(candidateIndex, 1, ...nextFragments);

  return true;
}

function createJaggedDebrisPoints(width, height) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const insetX = Math.max(0.8, Math.min(halfWidth * 0.45, 3.2));
  const insetY = Math.max(0.8, Math.min(halfHeight * 0.45, 3.2));

  return [
    { x: -halfWidth + Phaser.Math.FloatBetween(0, insetX), y: -halfHeight + Phaser.Math.FloatBetween(0, insetY) },
    { x: -halfWidth * 0.22 + Phaser.Math.FloatBetween(-halfWidth * 0.18, halfWidth * 0.08), y: -halfHeight + Phaser.Math.FloatBetween(0, insetY * 0.9) },
    { x: halfWidth - Phaser.Math.FloatBetween(0, insetX * 0.8), y: -halfHeight + Phaser.Math.FloatBetween(0, insetY * 1.1) },
    { x: halfWidth - Phaser.Math.FloatBetween(0, insetX * 0.4), y: -halfHeight * 0.16 + Phaser.Math.FloatBetween(-halfHeight * 0.22, halfHeight * 0.22) },
    { x: halfWidth - Phaser.Math.FloatBetween(0, insetX), y: halfHeight - Phaser.Math.FloatBetween(0, insetY * 0.8) },
    { x: halfWidth * 0.14 + Phaser.Math.FloatBetween(-halfWidth * 0.24, halfWidth * 0.12), y: halfHeight - Phaser.Math.FloatBetween(0, insetY) },
    { x: -halfWidth + Phaser.Math.FloatBetween(0, insetX * 1.05), y: halfHeight - Phaser.Math.FloatBetween(0, insetY * 0.7) },
    { x: -halfWidth + Phaser.Math.FloatBetween(0, insetX * 0.35), y: halfHeight * 0.08 + Phaser.Math.FloatBetween(-halfHeight * 0.2, halfHeight * 0.2) }
  ];
}

function createDebrisVisual(scene, width, height, color) {
  const visual = scene.add.graphics();
  const points = createJaggedDebrisPoints(width, height);
  const outlineColor = darkenColor(color, 0.18);
  const crackColor = darkenColor(color, 0.3);

  visual.fillStyle(color, 1);
  visual.lineStyle(1, outlineColor, 0.95);
  visual.beginPath();
  visual.moveTo(points[0].x, points[0].y);

  for (let index = 1; index < points.length; index += 1) {
    visual.lineTo(points[index].x, points[index].y);
  }

  visual.closePath();
  visual.fillPath();
  visual.strokePath();

  visual.lineStyle(1, crackColor, 0.7);
  visual.beginPath();
  visual.moveTo(-width * 0.24, -height * 0.18);
  visual.lineTo(width * 0.02, -height * 0.02);
  visual.lineTo(width * 0.2, height * 0.18);
  visual.strokePath();

  return visual;
}

function syncDebrisVisual(piece) {
  if (!piece.visual) {
    return;
  }

  piece.visual.setPosition(piece.x, piece.y);
  piece.visual.setRotation(piece.rotation);
  piece.visual.setAlpha(piece.alpha);
}

export function spawnDebris(scene, x, y, width, height, direction, force, color) {
  const debris = scene.add.rectangle(x, y, width, height, color, 0);

  debris.expiresAt = scene.time.now + DEBRIS_LIFETIME + Phaser.Math.Between(0, 700);
  debris.visual = createDebrisVisual(scene, width, height, color).setDepth(debris.depth + 1);

  scene.physics.add.existing(debris);

  const body = debris.body;

  body.setAllowGravity(false);
  body.setBounce(0.24, 0.24);
  body.setCollideWorldBounds(true);
  body.setDrag(140, 140);
  body.setMaxVelocity(480, 480);
  body.setAngularVelocity(Phaser.Math.Between(-240, 240));
  body.setVelocity(direction.x * force, direction.y * force);

  scene.debris.add(debris);
  syncDebrisVisual(debris);
}

export function pushDebrisFromExplosion(scene, x, y, radius, force) {
  scene.debris.getChildren().forEach((piece) => {
    if (!piece.active) {
      return;
    }

    const distance = Phaser.Math.Distance.Between(x, y, piece.x, piece.y);

    if (distance > radius) {
      return;
    }

    const direction = new Phaser.Math.Vector2(piece.x - x, piece.y - y);

    if (direction.lengthSq() === 0) {
      direction.setToPolar(Phaser.Math.FloatBetween(0, Math.PI * 2), 1);
    } else {
      direction.normalize();
    }

    const blast = force * getExplosionImpactScale(distance, radius);

    piece.body.velocity.x += direction.x * blast;
    piece.body.velocity.y += direction.y * blast;
    piece.body.angularVelocity += Phaser.Math.Between(-120, 120);
  });
}

export function updateDebris(scene, now) {
  scene.debris.getChildren().forEach((piece) => {
    if (!piece.active) {
      return;
    }

    if (piece.x < scene.cameras.main.scrollX - STREAM_CLEANUP_DISTANCE) {
      destroyMember(scene.debris, piece);

      return;
    }

    const remaining = piece.expiresAt - now;

    if (remaining <= 0) {
      destroyMember(scene.debris, piece);

      return;
    }

    if (remaining < 500) {
      piece.setAlpha(remaining / 500);
    }

    syncDebrisVisual(piece);
  });
}