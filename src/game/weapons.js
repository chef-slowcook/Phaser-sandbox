export const BULLET_WEAPONS = [
  {
    id: 'pistol',
    name: 'Pistol',
    cooldown: 140,
    projectileSpeed: 560,
    projectileSize: 10,
    projectileLifetime: 1200,
    projectileColor: 0xf8fafc,
    pellets: 1,
    spreadAngle: 0,
    chipDamage: 1,
    impactPulseRadius: 16,
    impactDuration: 110,
    impactColor: 0xe2e8f0
  },
  {
    id: 'machinegun',
    name: 'Machine Gun',
    cooldown: 55,
    projectileSpeed: 640,
    projectileSize: 7,
    projectileLifetime: 950,
    projectileColor: 0x86efac,
    pellets: 1,
    spreadAngle: 0,
    chipDamage: 1,
    impactPulseRadius: 12,
    impactDuration: 80,
    impactColor: 0xbbf7d0,
    autoFire: true
  },
  {
    id: 'burst',
    name: 'Burst Carbine',
    cooldown: 220,
    projectileSpeed: 620,
    projectileSize: 8,
    projectileLifetime: 1000,
    projectileColor: 0x93c5fd,
    pellets: 3,
    spreadAngle: 9,
    chipDamage: 1,
    impactPulseRadius: 14,
    impactDuration: 95,
    impactColor: 0xbfdbfe
  },
  {
    id: 'slug',
    name: 'Heavy Slug',
    cooldown: 280,
    projectileSpeed: 720,
    projectileSize: 13,
    projectileLifetime: 1500,
    projectileColor: 0xfca5a5,
    pellets: 1,
    spreadAngle: 0,
    chipDamage: 2,
    impactPulseRadius: 22,
    impactDuration: 140,
    impactColor: 0xfda4af
  }
];

export const EXPLOSIVE_WEAPONS = [
  {
    id: 'frag',
    name: 'Frag Grenade',
    detonationMode: 'timed',
    cooldown: 700,
    speed: 320,
    fuse: 900,
    blastRadius: 94,
    maxChunks: 18,
    force: 380,
    debrisPushRadiusMultiplier: 1.4,
    debrisPushForce: 260,
    radiusPulse: 94,
    pulseDuration: 220,
    color: 0xfb923c,
    warningColor: 0xfacc15,
    size: 11,
    bounce: 0.7,
    drag: 90,
    shakeDuration: 110,
    shakeIntensity: 0.006
  },
  {
    id: 'impact',
    name: 'Impact Bomb',
    detonationMode: 'impact',
    cooldown: 560,
    speed: 460,
    fuse: 0,
    blastRadius: 76,
    maxChunks: 12,
    force: 320,
    debrisPushRadiusMultiplier: 1.2,
    debrisPushForce: 210,
    radiusPulse: 76,
    pulseDuration: 170,
    color: 0xf59e0b,
    warningColor: 0xfef08a,
    size: 10,
    bounce: 0,
    drag: 0,
    shakeDuration: 90,
    shakeIntensity: 0.0045
  },
  {
    id: 'heavy',
    name: 'Heavy Charge',
    detonationMode: 'manual-sticky',
    cooldown: 1100,
    speed: 180,
    fuse: 0,
    blastRadius: 128,
    maxChunks: 26,
    force: 460,
    debrisPushRadiusMultiplier: 1.7,
    debrisPushForce: 340,
    radiusPulse: 128,
    pulseDuration: 260,
    color: 0xef4444,
    warningColor: 0xfca5a5,
    size: 14,
    bounce: 0,
    drag: 0,
    shakeDuration: 145,
    shakeIntensity: 0.008
  }
];

function wrapIndex(value, total) {
  return ((value % total) + total) % total;
}

export function initializeWeaponState(scene) {
  scene.weaponSelectionMode = 'bullet';
  scene.weaponIndices = {
    bullet: 0,
    explosive: 0
  };
  scene.nextBulletAt = 0;
  scene.nextExplosiveAt = 0;
}

export function cycleWeaponSelection(scene) {
  scene.weaponSelectionMode = scene.weaponSelectionMode === 'bullet' ? 'explosive' : 'bullet';
}

export function scrollWeaponSelection(scene, deltaY) {
  if (deltaY === 0) {
    return false;
  }

  const category = scene.weaponSelectionMode ?? 'bullet';
  const collection = category === 'bullet' ? BULLET_WEAPONS : EXPLOSIVE_WEAPONS;
  const direction = deltaY > 0 ? 1 : -1;

  scene.weaponIndices[category] = wrapIndex(scene.weaponIndices[category] + direction, collection.length);

  return true;
}

export function getSelectedBulletWeapon(scene) {
  return BULLET_WEAPONS[scene.weaponIndices?.bullet ?? 0];
}

export function getSelectedExplosiveWeapon(scene) {
  return EXPLOSIVE_WEAPONS[scene.weaponIndices?.explosive ?? 0];
}

export function getWeaponSelectionLabel(scene) {
  return scene.weaponSelectionMode === 'explosive' ? 'Explosive slot' : 'Bullet slot';
}