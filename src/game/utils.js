import { BULLET_CHIP_HITS, EXPLOSION_IMPACT_FALLOFF, WALL_COLOR } from './constants';

export function darkenColor(color, amount) {
  const ratio = 1 - Math.max(0, Math.min(0.95, amount));
  const red = Math.round(((color >> 16) & 0xff) * ratio);
  const green = Math.round(((color >> 8) & 0xff) * ratio);
  const blue = Math.round((color & 0xff) * ratio);

  return (red << 16) | (green << 8) | blue;
}

export function getWallColorForDamage(damageHits) {
  const damageRatio = Math.max(0, Math.min(1, damageHits / BULLET_CHIP_HITS));

  return darkenColor(WALL_COLOR, damageRatio * 0.3);
}

export function getExplosionImpactScale(distance, radius) {
  if (radius <= 0) {
    return 0;
  }

  const ratio = Math.max(0, 1 - Math.min(1, distance / radius));

  return Math.pow(ratio, EXPLOSION_IMPACT_FALLOFF);
}

export function destroyMember(group, member) {
  if (!member || !member.active) {
    return;
  }

  if (member.crackGraphic) {
    member.crackGraphic.destroy();
    member.crackGraphic = null;
  }

  if (member.visual) {
    member.visual.destroy();
    member.visual = null;
  }

  group.remove(member, true, true);
}