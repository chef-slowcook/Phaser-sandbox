import Phaser from 'phaser';
import {
  BULLET_CHIP_FORCE,
  BULLET_CHIP_HITS,
  BULLET_CHIP_STEP,
  CAMERA_FOLLOW_EPSILON,
  CAMERA_FOLLOW_LERP,
  CAMERA_FOLLOW_TRIGGER_RATIO,
  DEBRIS_MIN_SIZE,
  GAME_HEIGHT,
  GAME_WIDTH,
  GRENADE_BLAST_RADIUS,
  MIN_WALL_CHUNK_SIZE,
  SCENE_BACKGROUND_COLOR,
  STREAM_BOUNDARY_HEIGHT,
  STREAM_CLEANUP_DISTANCE,
  STREAM_SAFE_START_SEGMENTS,
  STREAM_SEGMENT_COLUMNS,
  STREAM_SEGMENT_WIDTH,
  WALL_CHUNK_SIZE,
  WALL_COLOR,
  WALL_CRACK_COLOR,
  WORLD_RIGHT_PADDING
} from './constants';
import { createDebrisFragments, spawnDebris } from './debris';
import { awardWallBreakScore, awardWallChipScore } from './score';
import { darkenColor, destroyMember, getExplosionImpactScale, getWallColorForDamage } from './utils';

export function initializeWallStream(scene) {
  scene.nextSegmentIndex = 0;
  scene.nextSegmentStartX = 0;
  scene.cameraTargetX = 0;

  ensureWallStreamAhead(scene, GAME_WIDTH + STREAM_SEGMENT_WIDTH * 2);
  syncWorldBounds(scene);
}

export function ensureWallStreamAhead(scene, targetX) {
  while (scene.nextSegmentStartX < targetX) {
    generateWallSegment(scene, scene.nextSegmentStartX, scene.nextSegmentIndex);
    scene.nextSegmentStartX += STREAM_SEGMENT_WIDTH;
    scene.nextSegmentIndex += 1;
  }

  syncWorldBounds(scene);
}

function generateWallSegment(scene, segmentStartX, segmentIndex) {
  const segmentCenterX = segmentStartX + STREAM_SEGMENT_WIDTH / 2;

  createWall(scene, segmentCenterX, STREAM_BOUNDARY_HEIGHT / 2, STREAM_SEGMENT_WIDTH, STREAM_BOUNDARY_HEIGHT);
  createWall(scene, segmentCenterX, GAME_HEIGHT - STREAM_BOUNDARY_HEIGHT / 2, STREAM_SEGMENT_WIDTH, STREAM_BOUNDARY_HEIGHT);

  if (segmentIndex < STREAM_SAFE_START_SEGMENTS) {
    return;
  }

  const obstacleCount = Phaser.Math.Between(1, 2);

  for (let index = 0; index < obstacleCount; index += 1) {
    createSegmentObstacle(scene, segmentStartX);
  }
}

function createSegmentObstacle(scene, segmentStartX) {
  const anchored = Math.random() < 0.75;
  const obstacleColumns = Phaser.Math.Between(1, anchored ? 2 : 3);
  const obstacleRows = Phaser.Math.Between(anchored ? 4 : 2, anchored ? 8 : 5);
  const obstacleWidth = obstacleColumns * WALL_CHUNK_SIZE;
  const obstacleHeight = obstacleRows * WALL_CHUNK_SIZE;
  const maxColumnStart = Math.max(1, STREAM_SEGMENT_COLUMNS - obstacleColumns - 1);
  const columnStart = Phaser.Math.Between(1, maxColumnStart);
  const x = segmentStartX + columnStart * WALL_CHUNK_SIZE + obstacleWidth / 2;

  let y;

  if (anchored) {
    const anchorToTop = Math.random() < 0.5;

    y = anchorToTop
      ? STREAM_BOUNDARY_HEIGHT + obstacleHeight / 2
      : GAME_HEIGHT - STREAM_BOUNDARY_HEIGHT - obstacleHeight / 2;
  } else {
    const minY = STREAM_BOUNDARY_HEIGHT + WALL_CHUNK_SIZE + obstacleHeight / 2;
    const maxY = GAME_HEIGHT - STREAM_BOUNDARY_HEIGHT - WALL_CHUNK_SIZE - obstacleHeight / 2;

    y = Phaser.Math.FloatBetween(minY, maxY);
  }

  createWall(scene, x, y, obstacleWidth, obstacleHeight);
}

function syncWorldBounds(scene) {
  const worldWidth = Math.max(GAME_WIDTH, scene.nextSegmentStartX + WORLD_RIGHT_PADDING);

  scene.physics.world.setBounds(0, 0, worldWidth, GAME_HEIGHT, true, true, true, true);
  scene.cameras.main.setBounds(0, 0, worldWidth, GAME_HEIGHT);
}

function createWall(scene, x, y, width, height) {
  const startX = x - width / 2 + WALL_CHUNK_SIZE / 2;
  const startY = y - height / 2 + WALL_CHUNK_SIZE / 2;
  const cols = Math.floor(width / WALL_CHUNK_SIZE);
  const rows = Math.floor(height / WALL_CHUNK_SIZE);

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      createWallChunk(scene, startX + col * WALL_CHUNK_SIZE, startY + row * WALL_CHUNK_SIZE);
    }
  }
}

function createWallChunk(scene, x, y) {
  const wall = scene.add.rectangle(x, y, WALL_CHUNK_SIZE, WALL_CHUNK_SIZE, WALL_COLOR);

  wall.baseX = x;
  wall.baseY = y;
  wall.damageHits = 0;
  wall.inset = {
    left: 0,
    right: 0,
    top: 0,
    bottom: 0
  };
  wall.crackMarks = [];
  wall.scoreEarned = 0;

  scene.physics.add.existing(wall, true);
  scene.wallChunks.add(wall);
  wall.crackGraphic = scene.add.graphics().setDepth(wall.depth + 1);
  refreshWallChunk(scene, wall);
}

function getWallBounds(chunk) {
  return {
    left: chunk.x - chunk.width / 2,
    right: chunk.x + chunk.width / 2,
    top: chunk.y - chunk.height / 2,
    bottom: chunk.y + chunk.height / 2,
    width: chunk.width,
    height: chunk.height
  };
}

function refreshWallChunk(scene, chunk) {
  const width = WALL_CHUNK_SIZE - chunk.inset.left - chunk.inset.right;
  const height = WALL_CHUNK_SIZE - chunk.inset.top - chunk.inset.bottom;
  const displayWidth = Math.max(MIN_WALL_CHUNK_SIZE, width);
  const displayHeight = Math.max(MIN_WALL_CHUNK_SIZE, height);

  chunk.setPosition(
    chunk.baseX + (chunk.inset.left - chunk.inset.right) / 2,
    chunk.baseY + (chunk.inset.top - chunk.inset.bottom) / 2
  );
  chunk.setSize(displayWidth, displayHeight);
  chunk.setFillStyle(getWallColorForDamage(chunk.damageHits));
  chunk.body.updateFromGameObject();

  drawWallCracks(scene, chunk);
}

function createCrackMark(chunk, side, impactX, impactY) {
  const bounds = getWallBounds(chunk);
  const ratio = side === 'left' || side === 'right'
    ? Phaser.Math.Clamp((impactY - bounds.top) / Math.max(bounds.height, 1), 0.16, 0.84)
    : Phaser.Math.Clamp((impactX - bounds.left) / Math.max(bounds.width, 1), 0.16, 0.84);

  return {
    side,
    ratio,
    level: chunk.damageHits,
    spanScale: Phaser.Math.FloatBetween(0.16, 0.28),
    teeth: [
      Phaser.Math.FloatBetween(0.45, 0.95),
      Phaser.Math.FloatBetween(0.3, 1),
      Phaser.Math.FloatBetween(0.4, 0.88)
    ],
    bends: [
      Phaser.Math.FloatBetween(-0.85, 0.85),
      Phaser.Math.FloatBetween(-1, 1),
      Phaser.Math.FloatBetween(-0.65, 0.65)
    ]
  };
}

function drawWallCracks(scene, chunk) {
  const graphics = chunk.crackGraphic;

  if (!graphics) {
    return;
  }

  graphics.clear();

  if (!chunk.crackMarks.length) {
    return;
  }

  const bounds = getWallBounds(chunk);

  graphics.fillStyle(SCENE_BACKGROUND_COLOR, 1);
  graphics.lineStyle(1.4, WALL_CRACK_COLOR, 0.95);

  chunk.crackMarks.forEach((mark) => {
    drawCrackMark(graphics, bounds, mark);
  });
}

function drawCrackMark(graphics, bounds, mark) {
  const edgeLength = mark.side === 'left' || mark.side === 'right' ? bounds.height : bounds.width;
  const depthLimit = mark.side === 'left' || mark.side === 'right' ? bounds.width : bounds.height;
  const edgePosition = mark.side === 'left' || mark.side === 'right'
    ? Phaser.Math.Linear(bounds.top + 2, bounds.bottom - 2, mark.ratio)
    : Phaser.Math.Linear(bounds.left + 2, bounds.right - 2, mark.ratio);
  const span = Math.max(4, Math.min(edgeLength * mark.spanScale + mark.level * 1.35, edgeLength * 0.42));
  const depth = Math.max(2.5, Math.min(depthLimit * 0.58, 2 + mark.level * 1.7));
  const notchPoints = getNotchPoints(bounds, mark, depth, span, edgePosition);
  const crackPoints = getCrackPoints(bounds, mark, depth, span, edgePosition);

  graphics.beginPath();
  graphics.moveTo(notchPoints[0].x, notchPoints[0].y);

  for (let index = 1; index < notchPoints.length; index += 1) {
    graphics.lineTo(notchPoints[index].x, notchPoints[index].y);
  }

  graphics.closePath();
  graphics.fillPath();

  graphics.beginPath();
  graphics.moveTo(crackPoints[0].x, crackPoints[0].y);

  for (let index = 1; index < crackPoints.length; index += 1) {
    graphics.lineTo(crackPoints[index].x, crackPoints[index].y);
  }

  graphics.strokePath();
}

function getNotchPoints(bounds, mark, depth, span, edgePosition) {
  switch (mark.side) {
    case 'left':
      return [
        { x: bounds.left, y: edgePosition - span },
        { x: bounds.left + depth * mark.teeth[0], y: edgePosition - span * 0.46 },
        { x: bounds.left + depth * mark.teeth[1], y: edgePosition - span * 0.08 },
        { x: bounds.left + depth * mark.teeth[2], y: edgePosition + span * 0.42 },
        { x: bounds.left, y: edgePosition + span }
      ];

    case 'right':
      return [
        { x: bounds.right, y: edgePosition - span },
        { x: bounds.right - depth * mark.teeth[0], y: edgePosition - span * 0.52 },
        { x: bounds.right - depth * mark.teeth[1], y: edgePosition - span * 0.04 },
        { x: bounds.right - depth * mark.teeth[2], y: edgePosition + span * 0.36 },
        { x: bounds.right, y: edgePosition + span }
      ];

    case 'top':
      return [
        { x: edgePosition - span, y: bounds.top },
        { x: edgePosition - span * 0.5, y: bounds.top + depth * mark.teeth[0] },
        { x: edgePosition - span * 0.08, y: bounds.top + depth * mark.teeth[1] },
        { x: edgePosition + span * 0.34, y: bounds.top + depth * mark.teeth[2] },
        { x: edgePosition + span, y: bounds.top }
      ];

    default:
      return [
        { x: edgePosition - span, y: bounds.bottom },
        { x: edgePosition - span * 0.46, y: bounds.bottom - depth * mark.teeth[0] },
        { x: edgePosition + span * 0.04, y: bounds.bottom - depth * mark.teeth[1] },
        { x: edgePosition + span * 0.42, y: bounds.bottom - depth * mark.teeth[2] },
        { x: edgePosition + span, y: bounds.bottom }
      ];
  }
}

function getCrackPoints(bounds, mark, depth, span, edgePosition) {
  switch (mark.side) {
    case 'left':
      return [
        { x: bounds.left + depth * 0.18, y: edgePosition },
        { x: bounds.left + depth * 0.68, y: edgePosition + mark.bends[0] * span * 0.45 },
        { x: bounds.left + depth * 1.12, y: edgePosition + mark.bends[1] * span * 0.72 },
        { x: bounds.left + depth * 1.48, y: edgePosition + mark.bends[2] * span * 0.32 }
      ];

    case 'right':
      return [
        { x: bounds.right - depth * 0.18, y: edgePosition },
        { x: bounds.right - depth * 0.68, y: edgePosition + mark.bends[0] * span * 0.45 },
        { x: bounds.right - depth * 1.12, y: edgePosition + mark.bends[1] * span * 0.72 },
        { x: bounds.right - depth * 1.48, y: edgePosition + mark.bends[2] * span * 0.32 }
      ];

    case 'top':
      return [
        { x: edgePosition, y: bounds.top + depth * 0.18 },
        { x: edgePosition + mark.bends[0] * span * 0.45, y: bounds.top + depth * 0.68 },
        { x: edgePosition + mark.bends[1] * span * 0.72, y: bounds.top + depth * 1.12 },
        { x: edgePosition + mark.bends[2] * span * 0.32, y: bounds.top + depth * 1.48 }
      ];

    default:
      return [
        { x: edgePosition, y: bounds.bottom - depth * 0.18 },
        { x: edgePosition + mark.bends[0] * span * 0.45, y: bounds.bottom - depth * 0.68 },
        { x: edgePosition + mark.bends[1] * span * 0.72, y: bounds.bottom - depth * 1.12 },
        { x: edgePosition + mark.bends[2] * span * 0.32, y: bounds.bottom - depth * 1.48 }
      ];
  }
}

export function getImpactSide(projectile, wallChunk) {
  const velocity = projectile.body?.velocity;

  if (velocity) {
    if (Math.abs(velocity.x) > Math.abs(velocity.y)) {
      return velocity.x > 0 ? 'left' : 'right';
    }

    if (Math.abs(velocity.y) > 0) {
      return velocity.y > 0 ? 'top' : 'bottom';
    }
  }

  const deltaX = projectile.x - wallChunk.x;
  const deltaY = projectile.y - wallChunk.y;

  if (Math.abs(deltaX) > Math.abs(deltaY)) {
    return deltaX < 0 ? 'left' : 'right';
  }

  return deltaY < 0 ? 'top' : 'bottom';
}

export function chipWallChunk(scene, chunk, side, impactX, impactY) {
  chunk.damageHits += 1;
  chunk.crackMarks.push(createCrackMark(chunk, side, impactX, impactY));
  chunk.inset[side] = Math.min(chunk.inset[side] + BULLET_CHIP_STEP, WALL_CHUNK_SIZE);
  awardWallChipScore(scene, chunk);

  const remainingWidth = WALL_CHUNK_SIZE - chunk.inset.left - chunk.inset.right;
  const remainingHeight = WALL_CHUNK_SIZE - chunk.inset.top - chunk.inset.bottom;

  if (
    chunk.damageHits >= BULLET_CHIP_HITS ||
    remainingWidth <= MIN_WALL_CHUNK_SIZE ||
    remainingHeight <= MIN_WALL_CHUNK_SIZE
  ) {
    breakWallChunk(scene, chunk, impactX, impactY, WALL_CHUNK_SIZE, BULLET_CHIP_FORCE, 0);

    return;
  }

  refreshWallChunk(scene, chunk);
}

export function blastWallAt(scene, x, y, radius, maxChunks, force) {
  const targets = scene.wallChunks
    .getChildren()
    .filter((chunk) => chunk.active)
    .map((chunk) => ({
      chunk,
      distance: Phaser.Math.Distance.Between(x, y, chunk.x, chunk.y)
    }))
    .filter(({ distance }) => distance <= radius)
    .sort((left, right) => left.distance - right.distance)
    .slice(0, maxChunks);

  targets.forEach(({ chunk, distance }) => {
    breakWallChunk(scene, chunk, x, y, radius, force, distance);
  });

  return targets.length;
}

export function breakWallChunk(scene, chunk, originX, originY, radius, force, distance) {
  const chunkX = chunk.x;
  const chunkY = chunk.y;
  const chunkWidth = Math.max(DEBRIS_MIN_SIZE, chunk.width);
  const chunkHeight = Math.max(DEBRIS_MIN_SIZE, chunk.height);
  const chunkColor = getWallColorForDamage(chunk.damageHits);
  const fragmentCount = radius >= GRENADE_BLAST_RADIUS ? Phaser.Math.Between(2, 4) : Phaser.Math.Between(1, 2);
  const direction = new Phaser.Math.Vector2(chunkX - originX, chunkY - originY);

  if (direction.lengthSq() === 0) {
    direction.setToPolar(Phaser.Math.FloatBetween(0, Math.PI * 2), 1);
  } else {
    direction.normalize();
  }

  destroyMember(scene.wallChunks, chunk);
  awardWallBreakScore(scene, chunk, chunkX, chunkY);

  const forceScale = getExplosionImpactScale(distance, radius);
  const fragments = createDebrisFragments(chunkWidth, chunkHeight, fragmentCount);

  fragments.forEach((fragment) => {
    const spread = new Phaser.Math.Vector2(
      Phaser.Math.FloatBetween(-0.5, 0.5),
      Phaser.Math.FloatBetween(-0.5, 0.5)
    );

    const velocity = direction.clone().add(spread);

    if (velocity.lengthSq() === 0) {
      velocity.setToPolar(Phaser.Math.FloatBetween(0, Math.PI * 2), 1);
    } else {
      velocity.normalize();
    }

    spawnDebris(
      scene,
      chunkX + fragment.offsetX,
      chunkY + fragment.offsetY,
      fragment.width,
      fragment.height,
      velocity,
      force * forceScale * Phaser.Math.FloatBetween(0.75, 1.1),
      darkenColor(chunkColor, Phaser.Math.FloatBetween(0.05, 0.18))
    );
  });
}

export function updateCameraFollow(scene) {
  const camera = scene.cameras.main;
  const followTriggerX = camera.scrollX + GAME_WIDTH * CAMERA_FOLLOW_TRIGGER_RATIO;

  if (scene.player.x > followTriggerX) {
    scene.cameraTargetX = Math.max(
      scene.cameraTargetX,
      scene.player.x - GAME_WIDTH * CAMERA_FOLLOW_TRIGGER_RATIO
    );
  }

  if (scene.cameraTargetX <= camera.scrollX) {
    return;
  }

  const nextScrollX = Phaser.Math.Linear(camera.scrollX, scene.cameraTargetX, CAMERA_FOLLOW_LERP);
  const resolvedScrollX = scene.cameraTargetX - nextScrollX <= CAMERA_FOLLOW_EPSILON
    ? scene.cameraTargetX
    : nextScrollX;

  camera.setScroll(Math.max(camera.scrollX, resolvedScrollX), 0);
}

export function cleanupStreamedObjects(scene) {
  const cleanupX = scene.cameras.main.scrollX - STREAM_CLEANUP_DISTANCE;

  scene.wallChunks.getChildren().slice().forEach((chunk) => {
    if (chunk.x < cleanupX) {
      destroyMember(scene.wallChunks, chunk);
    }
  });

  scene.projectiles.getChildren().slice().forEach((projectile) => {
    if (projectile.x < cleanupX - 60) {
      destroyMember(scene.projectiles, projectile);
    }
  });

  scene.grenades.getChildren().slice().forEach((grenade) => {
    if (grenade.x < cleanupX - 80) {
      destroyMember(scene.grenades, grenade);
    }
  });

  scene.debris.getChildren().slice().forEach((piece) => {
    if (piece.x < cleanupX - 120) {
      destroyMember(scene.debris, piece);
    }
  });
}