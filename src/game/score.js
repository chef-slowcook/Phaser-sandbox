import Phaser from 'phaser';
import {
  BREAKER_COMBO_REQUIRED_BREAKS,
  BREAKER_COMBO_WINDOW,
  BREAKER_SCORE_MULTIPLIER,
  GAME_WIDTH,
  SCORE_BREAK_POINTS,
  SCORE_CHIP_POINTS
} from './constants';

const POPUP_MERGE_DISTANCE = 92;
const POPUP_MERGE_BOUNDS_WIDTH = 180;
const POPUP_MERGE_BOUNDS_HEIGHT = 112;

function formatScore(value) {
  return Math.round(value).toLocaleString('en-US');
}

function pruneBreakerHistory(scene, now) {
  scene.scoreState.recentBreakTimes = scene.scoreState.recentBreakTimes.filter(
    (timestamp) => now - timestamp <= BREAKER_COMBO_WINDOW
  );
}

function setCounterPulse(scene, strength = 1) {
  scene.scoreState.counterPulse = Math.max(scene.scoreState.counterPulse, strength);
}

function removePopupEntry(scene, popupEntry) {
  scene.scoreState.activePopups = scene.scoreState.activePopups.filter((entry) => entry !== popupEntry);

  if (popupEntry.tween) {
    popupEntry.tween.remove();
    popupEntry.tween = null;
  }

  popupEntry.text.destroy();
}

function getPopupTier(totalScore, stackCount) {
  if (totalScore >= 2400 || stackCount >= 7) {
    return {
      label: 'CATASTROPHIC',
      fontSize: '42px',
      color: '#fff1f2',
      stroke: '#881337',
      shadow: '#fb7185',
      strokeThickness: 10,
      lineSpacing: -8,
      startScale: 0.96,
      endScale: 1.48,
      rise: 116,
      duration: 1380,
      angleRange: 12
    };
  }

  if (totalScore >= 1200 || stackCount >= 4) {
    return {
      label: 'ULTRA BREAK',
      fontSize: '35px',
      color: '#fde68a',
      stroke: '#7c2d12',
      shadow: '#f97316',
      strokeThickness: 9,
      lineSpacing: -6,
      startScale: 0.82,
      endScale: 1.28,
      rise: 94,
      duration: 1180,
      angleRange: 9
    };
  }

  if (totalScore >= 400 || stackCount >= 2) {
    return {
      label: 'MEGA TOTAL',
      fontSize: '30px',
      color: '#bfdbfe',
      stroke: '#0f172a',
      shadow: '#38bdf8',
      strokeThickness: 8,
      lineSpacing: -5,
      startScale: 0.7,
      endScale: 1.14,
      rise: 78,
      duration: 980,
      angleRange: 7
    };
  }

  return {
    label: 'WALL BREAK',
    fontSize: '24px',
    color: '#f8fafc',
    stroke: '#0f172a',
    shadow: '#38bdf8',
    strokeThickness: 7,
    lineSpacing: -4,
    startScale: 0.55,
    endScale: 1.06,
    rise: 46,
    duration: 820,
    angleRange: 7
  };
}

function formatPopupText(popupEntry, tier) {
  if (popupEntry.stackCount <= 1) {
    return `+${formatScore(popupEntry.totalScore)}\n${tier.label}`;
  }

  return `+${formatScore(popupEntry.totalScore)}\n${tier.label} x${popupEntry.stackCount}`;
}

function stylePopupText(popupEntry) {
  const tier = getPopupTier(popupEntry.totalScore, popupEntry.stackCount);
  const comboAccent = popupEntry.comboActive && popupEntry.stackCount >= 2;
  const color = comboAccent ? '#fef08a' : tier.color;
  const stroke = comboAccent ? '#7f1d1d' : tier.stroke;
  const shadow = comboAccent ? '#fb7185' : tier.shadow;

  popupEntry.text.setStyle({
    fontFamily: 'Arial Black',
    fontSize: tier.fontSize,
    fontStyle: 'bold italic',
    align: 'center',
    color,
    stroke,
    strokeThickness: tier.strokeThickness,
    lineSpacing: tier.lineSpacing
  });
  popupEntry.text.setText(formatPopupText(popupEntry, tier));
  popupEntry.text.setShadow(0, 8, shadow, 14, false, true);

  return tier;
}

function playPopupTween(scene, popupEntry, tier, merged) {
  if (popupEntry.tween) {
    popupEntry.tween.remove();
  }

  popupEntry.text.setAlpha(0.98);
  popupEntry.text.setScale(merged ? tier.startScale * 1.16 : tier.startScale);
  popupEntry.text.setAngle(Phaser.Math.Between(-tier.angleRange, tier.angleRange));

  popupEntry.tween = scene.tweens.add({
    targets: popupEntry.text,
    y: popupEntry.text.y - tier.rise,
    alpha: 0,
    angle: 0,
    scaleX: tier.endScale,
    scaleY: tier.endScale,
    duration: tier.duration,
    ease: 'Cubic.Out',
    onComplete: () => {
      removePopupEntry(scene, popupEntry);
    }
  });
}

function findMergePopup(scene, x, y) {
  const targetBounds = new Phaser.Geom.Rectangle(
    x - POPUP_MERGE_BOUNDS_WIDTH / 2,
    y - POPUP_MERGE_BOUNDS_HEIGHT / 2,
    POPUP_MERGE_BOUNDS_WIDTH,
    POPUP_MERGE_BOUNDS_HEIGHT
  );

  return scene.scoreState.activePopups.find((popupEntry) => {
    if (!popupEntry.text.active) {
      return false;
    }

    const distance = Phaser.Math.Distance.Between(popupEntry.text.x, popupEntry.text.y, x, y);

    if (distance <= POPUP_MERGE_DISTANCE) {
      return true;
    }

    return Phaser.Geom.Intersects.RectangleToRectangle(popupEntry.text.getBounds(), targetBounds);
  });
}

function isBreakerComboActive(scene, now = scene.time.now) {
  return (scene.scoreState?.comboExpiresAt ?? 0) > now;
}

function applyScoreAward(scene, points, now = scene.time.now) {
  const multiplier = isBreakerComboActive(scene, now) ? BREAKER_SCORE_MULTIPLIER : 1;
  const awarded = points * multiplier;

  scene.scoreState.total += awarded;
  setCounterPulse(scene, Phaser.Math.Clamp(awarded / SCORE_BREAK_POINTS, 0.45, 1.35));

  return awarded;
}

function activateBreakerCombo(scene, now) {
  scene.scoreState.comboExpiresAt = now + BREAKER_COMBO_WINDOW;
  scene.scoreState.comboPulse = 1;
}

function spawnBreakPopup(scene, x, y, earnedScore, comboActive) {
  const targetY = y - 8;
  const mergedPopup = findMergePopup(scene, x, targetY);

  if (mergedPopup) {
    mergedPopup.totalScore += earnedScore;
    mergedPopup.stackCount += 1;
    mergedPopup.comboActive = mergedPopup.comboActive || comboActive;
    mergedPopup.text.setPosition(
      Phaser.Math.Linear(mergedPopup.text.x, x, 0.34),
      Phaser.Math.Linear(mergedPopup.text.y, targetY, 0.3)
    );

    const mergedTier = stylePopupText(mergedPopup);

    playPopupTween(scene, mergedPopup, mergedTier, true);

    return;
  }

  const popupEntry = {
    text: scene.add
      .text(x, targetY, '', {})
      .setOrigin(0.5)
      .setDepth(30)
      .setScrollFactor(1),
    totalScore: earnedScore,
    stackCount: 1,
    comboActive,
    tween: null
  };

  scene.scoreState.activePopups.push(popupEntry);

  const tier = stylePopupText(popupEntry);

  playPopupTween(scene, popupEntry, tier, false);
}

export function initializeScoreState(scene) {
  scene.scoreState = {
    total: 0,
    displayedTotal: 0,
    recentBreakTimes: [],
    comboExpiresAt: 0,
    counterPulse: 0,
    comboPulse: 0,
    activePopups: []
  };

  scene.scoreHud = {
    panel: scene.add
      .rectangle(GAME_WIDTH / 2, 34, 324, 74, 0x08111f, 0.72)
      .setStrokeStyle(2, 0x38bdf8, 0.34)
      .setDepth(12)
      .setScrollFactor(0),
    label: scene.add
      .text(GAME_WIDTH / 2, 15, 'SCORE', {
        fontFamily: 'Arial Black',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#7dd3fc'
      })
      .setOrigin(0.5)
      .setDepth(13)
      .setScrollFactor(0),
    value: scene.add
      .text(GAME_WIDTH / 2, 37, '0', {
        fontFamily: 'Arial Black',
        fontSize: '34px',
        fontStyle: 'bold italic',
        color: '#f8fafc',
        stroke: '#020617',
        strokeThickness: 8
      })
      .setOrigin(0.5)
      .setDepth(13)
      .setScrollFactor(0),
    combo: scene.add
      .text(GAME_WIDTH / 2, 60, '', {
        fontFamily: 'Arial Black',
        fontSize: '14px',
        fontStyle: 'bold italic',
        color: '#facc15',
        stroke: '#7c2d12',
        strokeThickness: 5
      })
      .setOrigin(0.5)
      .setDepth(13)
      .setScrollFactor(0)
  };

  scene.scoreHud.value.setShadow(0, 6, '#38bdf8', 12, false, true);
  scene.scoreHud.combo.setVisible(false);
}

export function awardWallChipScore(scene, chunk) {
  const awarded = applyScoreAward(scene, SCORE_CHIP_POINTS);

  chunk.scoreEarned = (chunk.scoreEarned ?? 0) + awarded;

  return awarded;
}

export function awardWallBreakScore(scene, chunk, x, y) {
  const now = scene.time.now;

  pruneBreakerHistory(scene, now);
  scene.scoreState.recentBreakTimes.push(now);

  if (scene.scoreState.recentBreakTimes.length >= BREAKER_COMBO_REQUIRED_BREAKS) {
    activateBreakerCombo(scene, now);
  }

  const awarded = applyScoreAward(scene, SCORE_BREAK_POINTS, now);
  const totalEarned = (chunk.scoreEarned ?? 0) + awarded;

  chunk.scoreEarned = totalEarned;
  spawnBreakPopup(scene, x, y, totalEarned, isBreakerComboActive(scene, now));

  return awarded;
}

export function updateScoreHud(scene, now, delta) {
  if (!scene.scoreState || !scene.scoreHud) {
    return;
  }

  const displayStep = 1 - Math.exp(-delta * 0.014);

  scene.scoreState.displayedTotal = Phaser.Math.Linear(
    scene.scoreState.displayedTotal,
    scene.scoreState.total,
    displayStep
  );

  if (Math.abs(scene.scoreState.total - scene.scoreState.displayedTotal) < 0.5) {
    scene.scoreState.displayedTotal = scene.scoreState.total;
  }

  scene.scoreState.counterPulse = Math.max(0, scene.scoreState.counterPulse - delta * 0.0065);

  const panelScale = 1 + scene.scoreState.counterPulse * 0.05;
  const labelScale = 1 + scene.scoreState.counterPulse * 0.07;
  const valueScale = 1 + scene.scoreState.counterPulse * 0.16;

  scene.scoreHud.panel.setScale(panelScale, panelScale);
  scene.scoreHud.label.setScale(labelScale);
  scene.scoreHud.value.setScale(valueScale);
  scene.scoreHud.value.setText(formatScore(scene.scoreState.displayedTotal));

  const comboActive = isBreakerComboActive(scene, now);

  if (!comboActive) {
    scene.scoreHud.combo.setVisible(false);

    return;
  }

  scene.scoreState.comboPulse = Math.max(0, scene.scoreState.comboPulse - delta * 0.0045);

  const comboSeconds = Math.max(0, (scene.scoreState.comboExpiresAt - now) / 1000);
  const comboWave = 1 + Math.sin(now * 0.02) * 0.03 + scene.scoreState.comboPulse * 0.18;

  scene.scoreHud.combo
    .setVisible(true)
    .setScale(comboWave)
    .setAlpha(0.78 + Math.sin(now * 0.02) * 0.12)
    .setText(`BREAKER x${BREAKER_SCORE_MULTIPLIER} ${comboSeconds.toFixed(1)}s`);
}