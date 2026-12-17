import { EVOLTO_BOSS_HEIGHT, EVOLTO_BOSS_SPRITE, EVOLTO_BOSS_WIDTH } from '../data/bossSprites';
import { MONSTER_SPRITES, MonsterModelId } from '../data/monsterSprites';
import { MYTHIC_SPRITES } from '../data/mythicEventData';
import { REIWA_SPRITES } from '../data/reiwaSprites';
import { RIDER_FINAL_SPRITES } from '../data/riderFinalSprites';
import { getRiderFormDef } from '../data/riderForms';
import { RIDER_SPRITE_HEIGHT, RIDER_SPRITE_WIDTH, RIDER_SPRITES } from '../data/riderSprites';
import { BUILD_ANIM_SPRITES, BuildAnimPose } from '../data/buildAnimSprites';
import { EX_AID_ANIM_SPRITES, ExAidAnimPose } from '../data/exAidAnimSprites';
import { OOO_ANIM_SPRITES, OooAnimPose } from '../data/oooAnimSprites';
import { ZEZTZ_ANIM_SPRITES, ZeztzAnimPose } from '../data/zeztzAnimSprites';
import { AnimState, CharacterDefinition, EnemyDefinition, RiderFormMode, SpriteMode } from '../types/game';
import { drawHyperMutekiPixelFrame } from './mutekiSpriteRenderer';

function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase();
}

function blendHex(baseHex: string, targetHex: string, ratio: number): string {
  const b = baseHex.replace('#', '');
  const t = targetHex.replace('#', '');
  if (b.length !== 6 || t.length !== 6) return targetHex;
  const br = parseInt(b.slice(0, 2), 16);
  const bg = parseInt(b.slice(2, 4), 16);
  const bb = parseInt(b.slice(4, 6), 16);
  const tr = parseInt(t.slice(0, 2), 16);
  const tg = parseInt(t.slice(2, 4), 16);
  const tb = parseInt(t.slice(4, 6), 16);
  const r = Math.round(br + (tr - br) * ratio);
  const g = Math.round(bg + (tg - bg) * ratio);
  const bl = Math.round(bb + (tb - bb) * ratio);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

interface CachedSpritePair {
  normal: HTMLCanvasElement;
  flash: HTMLCanvasElement;
  tint: HTMLCanvasElement;
  width: number;
  height: number;
  bottomGapPx?: number;
}

const monsterCanvasCache = new Map<string, CachedSpritePair>();
const riderCanvasCache = new Map<string, CachedSpritePair>();
const zeztzAnimCache = new Map<ZeztzAnimPose, CachedSpritePair>();
const exAidAnimCache = new Map<ExAidAnimPose, CachedSpritePair>();
const buildAnimCache = new Map<BuildAnimPose, CachedSpritePair>();
const oooAnimCache = new Map<OooAnimPose, CachedSpritePair>();

const NORMAL_FALLBACK_IDS: MonsterModelId[] = [
  'shocker-combatman',
  'gurongi-monster',
  'worm-monster',
  'orphnoch-monster',
  'shocker-combatman-variant',
  'jyamato-monster',
  'deadman-monster',
  'smash-monster',
  'dopant-monster',
  'ghost-cloak-monster',
];

function buildCanvasPair(
  matrix: string[][],
  width: number,
  height: number,
  tintHex = '#38BDF8',
  bottomGapPx = 0
): CachedSpritePair | null {
  if (typeof document === 'undefined') return null;
  const normal = document.createElement('canvas');
  normal.width = width;
  normal.height = height;
  const nCtx = normal.getContext('2d');

  const flash = document.createElement('canvas');
  flash.width = width;
  flash.height = height;
  const fCtx = flash.getContext('2d');

  const tint = document.createElement('canvas');
  tint.width = width;
  tint.height = height;
  const tCtx = tint.getContext('2d');

  if (!nCtx || !fCtx || !tCtx) return null;

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const hex = matrix[r]?.[c];
      if (!hex) continue;
      nCtx.fillStyle = hex;
      nCtx.fillRect(c, r, 1, 1);

      fCtx.fillStyle = hex === '#0B0C10' ? '#EF4444' : '#FFFFFF';
      fCtx.fillRect(c, r, 1, 1);

      tCtx.fillStyle = hex === '#0B0C10' ? '#0F172A' : tintHex;
      tCtx.fillRect(c, r, 1, 1);
    }
  }

  return { normal, flash, tint, width, height, bottomGapPx };
}

function resolveMonsterSpriteKey(enemy: EnemyDefinition): string {
  if (enemy.spriteId === 'evolto-ultimate') return 'evolto-ultimate';
  if (enemy.spriteId && (enemy.spriteId in MONSTER_SPRITES || enemy.spriteId in MYTHIC_SPRITES)) return enemy.spriteId;
  if (enemy.isBoss) return 'evolto-ultimate';

  let hash = 0;
  for (let i = 0; i < enemy.id.length; i++) {
    hash = (hash * 31 + enemy.id.charCodeAt(i)) >>> 0;
  }
  return NORMAL_FALLBACK_IDS[hash % NORMAL_FALLBACK_IDS.length];
}

function getMonsterCanvases(key: string): CachedSpritePair | null {
  const existing = monsterCanvasCache.get(key);
  if (existing) return existing;

  let built: CachedSpritePair | null = null;
  if (key === 'evolto-ultimate') {
    built = buildCanvasPair(EVOLTO_BOSS_SPRITE, EVOLTO_BOSS_WIDTH, EVOLTO_BOSS_HEIGHT);
  } else if (key in MYTHIC_SPRITES) {
    const s = MYTHIC_SPRITES[key];
    built = buildCanvasPair(s.matrix, s.width, s.height);
  } else {
    const sprite = MONSTER_SPRITES[key as MonsterModelId];
    if (sprite) {
      built = buildCanvasPair(sprite.matrix, sprite.width, sprite.height);
    }
  }

  if (built) monsterCanvasCache.set(key, built);
  return built;
}

function getZeztzAnimCanvases(pose: ZeztzAnimPose): CachedSpritePair | null {
  const existing = zeztzAnimCache.get(pose);
  if (existing) return existing;
  const s = ZEZTZ_ANIM_SPRITES[pose];
  if (!s) return null;
  const built = buildCanvasPair(s.matrix, s.width, s.height, '#2DD4BF', s.bottomGapPx);
  if (built) zeztzAnimCache.set(pose, built);
  return built;
}

function getBuildAnimCanvases(pose: BuildAnimPose): CachedSpritePair | null {
  const existing = buildAnimCache.get(pose);
  if (existing) return existing;
  const s = BUILD_ANIM_SPRITES[pose];
  if (!s) return null;
  const built = buildCanvasPair(s.matrix, s.width, s.height, '#38BDF8', s.bottomGapPx);
  if (built) buildAnimCache.set(pose, built);
  return built;
}

function getOooAnimCanvases(pose: OooAnimPose): CachedSpritePair | null {
  const existing = oooAnimCache.get(pose);
  if (existing) return existing;
  const s = OOO_ANIM_SPRITES[pose];
  if (!s) return null;
  const built = buildCanvasPair(s.matrix, s.width, s.height, '#22C55E', s.bottomGapPx);
  if (built) oooAnimCache.set(pose, built);
  return built;
}

export function drawBuildPosePixelFrame(
  ctx: CanvasRenderingContext2D,
  pose: BuildAnimPose,
  frame: number,
  width: number,
  height: number
): void {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  const canvases = getBuildAnimCanvases(pose);
  if (!canvases) return;

  const f = frame % 4;
  const unitScale = (height * 0.84) / 64;
  let drawW = Math.max(12, Math.round(canvases.width * unitScale));
  let drawH = Math.max(12, Math.round(canvases.height * unitScale));
  const maxW = width * 0.94;
  const maxH = height * 0.94;
  if (drawW > maxW || drawH > maxH) {
    const shrink = Math.min(maxW / drawW, maxH / drawH);
    drawW = Math.round(drawW * shrink);
    drawH = Math.round(drawH * shrink);
  }

  const groundY = Math.round(height * 0.92);
  const bobY =
    pose === 'FINISHER' || pose === 'ULT_APEX' || pose === 'ULT_LAUNCH'
      ? (f % 2 === 0 ? -2 : 1)
      : pose === 'PREP' || pose === 'ULT_READY'
        ? (f === 1 || f === 2 ? -1 : 0)
        : 0;
  const drawX = Math.round((width - drawW) / 2);
  const gapOffset = Math.round((canvases.bottomGapPx || 0) * unitScale);
  const drawY = Math.max(1, groundY - drawH - gapOffset + bobY);

  // Crisp Ex-Aid-style ground shadow (not for airborne poses)
  if (pose !== 'FINISHER' && pose !== 'ULT_APEX' && pose !== 'ULT_LAUNCH') {
    const px = Math.max(1, Math.floor(Math.min(width / 34, height / 38)));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    const shadowW = Math.round(Math.min(width * 0.68, Math.max(drawW * 0.62, width * 0.34)));
    ctx.fillRect(
      Math.round((width - shadowW) / 2),
      groundY - Math.max(2, Math.round(px * 0.8)),
      shadowW,
      Math.max(3, Math.round(px * 1.1))
    );
  }

  ctx.drawImage(canvases.normal, drawX, drawY, drawW, drawH);
}

export function drawOooPosePixelFrame(
  ctx: CanvasRenderingContext2D,
  pose: OooAnimPose,
  frame: number,
  width: number,
  height: number
): void {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  const canvases = getOooAnimCanvases(pose);
  if (!canvases) return;

  const f = frame % 4;
  const unitScale = (height * 0.84) / 64;
  let drawW = Math.max(12, Math.round(canvases.width * unitScale));
  let drawH = Math.max(12, Math.round(canvases.height * unitScale));
  const maxW = width * 0.94;
  const maxH = height * 0.94;
  if (drawW > maxW || drawH > maxH) {
    const shrink = Math.min(maxW / drawW, maxH / drawH);
    drawW = Math.round(drawW * shrink);
    drawH = Math.round(drawH * shrink);
  }

  const isAirborne =
    pose === 'ULT_JUMP' ||
    pose === 'ULT_AIM' ||
    pose === 'ULT_DIVE' ||
    pose === 'ULT_KICK' ||
    pose === 'FINISHER';

  const groundY = Math.round(height * 0.92);
  const bobY =
    pose === 'ULT_DIVE' || pose === 'ULT_KICK' || pose === 'FINISHER'
      ? f % 2 === 0
        ? -2
        : 1
      : pose === 'ULT_READY' || pose === 'ULT_SCAN' || pose === 'ULT_CHARGE'
        ? f === 1 || f === 2
          ? -1
          : 0
        : 0;
  const drawX = Math.round((width - drawW) / 2);
  const gapOffset = Math.round((canvases.bottomGapPx || 0) * unitScale);
  const drawY = Math.max(1, groundY - drawH - gapOffset + bobY);

  if (!isAirborne) {
    const px = Math.max(1, Math.floor(Math.min(width / 34, height / 38)));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    const shadowW = Math.round(Math.min(width * 0.68, Math.max(drawW * 0.62, width * 0.34)));
    ctx.fillRect(
      Math.round((width - shadowW) / 2),
      groundY - Math.max(2, Math.round(px * 0.8)),
      shadowW,
      Math.max(3, Math.round(px * 1.1))
    );
  }

  ctx.drawImage(canvases.normal, drawX, drawY, drawW, drawH);
}

function getExAidAnimCanvases(pose: ExAidAnimPose): CachedSpritePair | null {
  const existing = exAidAnimCache.get(pose);
  if (existing) return existing;
  const s = EX_AID_ANIM_SPRITES[pose];
  if (!s) return null;
  const built = buildCanvasPair(s.matrix, s.width, s.height, '#EC4899', s.bottomGapPx);
  if (built) exAidAnimCache.set(pose, built);
  return built;
}

function getRiderRenderedCanvases(char: CharacterDefinition, formMode: RiderFormMode): CachedSpritePair | null {
  const cacheKey = `${char.id}_${formMode}`;
  const existing = riderCanvasCache.get(cacheKey);
  if (existing) return existing;

  const formDef = formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
  const auraTint = formDef ? formDef.paletteOverride.aura : char.palette.aura;

  if (formMode === 'FINAL') {
    const finalSprite = RIDER_FINAL_SPRITES[char.id];
    if (finalSprite) {
      const built = buildCanvasPair(finalSprite.matrix, finalSprite.width, finalSprite.height, auraTint);
      if (built) riderCanvasCache.set(cacheKey, built);
      return built;
    }
  }

  if (char.id in MYTHIC_SPRITES) {
    const s = MYTHIC_SPRITES[char.id];
    const built = buildCanvasPair(s.matrix, s.width, s.height, auraTint);
    if (built) riderCanvasCache.set(cacheKey, built);
    return built;
  }

  if (char.id in REIWA_SPRITES) {
    const s = REIWA_SPRITES[char.id];
    const built = buildCanvasPair(s.matrix, s.width, s.height, auraTint);
    if (built) riderCanvasCache.set(cacheKey, built);
    return built;
  }

  const baseMatrix = RIDER_SPRITES[char.id];
  if (!baseMatrix) return null;

  const pPrimary = normalizeHex(char.palette.armorPrimary);
  const pSecondary = normalizeHex(char.palette.armorSecondary);
  const pTrim = normalizeHex(char.palette.trim);
  const pVisor = normalizeHex(char.palette.visor);

  const effTrim = formDef ? formDef.paletteOverride.trim : char.palette.trim;
  const effCrest = formDef ? formDef.paletteOverride.crest : char.palette.trim;
  const effVisor = formDef ? formDef.paletteOverride.visor : char.palette.visor;

  const spriteH = baseMatrix.length || RIDER_SPRITE_HEIGHT;
  const spriteW = baseMatrix[0]?.length || RIDER_SPRITE_WIDTH;

  const transformed: string[][] = baseMatrix.map((row, r) =>
    row.map((hex, c) => {
      if (!hex) return '';
      if (!formDef || hex === '#0B0C10') return hex;
      const norm = normalizeHex(hex);
      if (norm === pVisor) return effVisor;
      if (norm === pTrim) return effTrim;
      if (norm === pPrimary) return blendHex(hex, formDef.paletteOverride.armorTint, 0.78);
      if (norm === pSecondary) return blendHex(hex, formDef.paletteOverride.trim, 0.55);
      if (
        r >= Math.round(spriteH * 0.28) &&
        r <= Math.round(spriteH * 0.56) &&
        c >= Math.round(spriteW * 0.32) &&
        c <= Math.round(spriteW * 0.65) &&
        (norm === '#FFFFFF' || norm === '#F8FAFC')
      ) {
        return effCrest;
      }
      return hex;
    })
  );

  const built = buildCanvasPair(transformed, spriteW, spriteH, auraTint);
  if (built) riderCanvasCache.set(cacheKey, built);
  return built;
}

/** Draw a crisp pixelated curved crescent slash arc (matching ATK 2 SLASH) */
function drawCrescentSlashArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pxSize: number,
  outerColor: string,
  midColor: string,
  progress: number
) {
  const startDeg = -78 + progress * 14;
  const endDeg = 68 + progress * 12;
  const stepDeg = 5;
  const block = Math.max(2, Math.round(pxSize));

  for (let deg = startDeg; deg <= endDeg; deg += stepDeg) {
    const rad = (deg * Math.PI) / 180;
    const t = (deg - startDeg) / Math.max(1, endDeg - startDeg);
    const taper = Math.sin(t * Math.PI); // thick in middle, razor sharp at tips
    if (taper < 0.15) continue;

    // Outer colored aura trail
    const rOuter = radius + block * 1.4;
    const ox = Math.round(cx + Math.cos(rad) * rOuter);
    const oy = Math.round(cy + Math.sin(rad) * rOuter);
    ctx.fillStyle = outerColor;
    ctx.fillRect(ox - block, oy - block, Math.max(2, Math.round(block * 1.8 * taper)), Math.max(2, Math.round(block * 1.6 * taper)));

    // Mid accent slash arc
    const rMid = radius + block * 0.4;
    const mx = Math.round(cx + Math.cos(rad) * rMid);
    const my = Math.round(cy + Math.sin(rad) * rMid);
    ctx.fillStyle = midColor;
    ctx.fillRect(mx - block * 0.6, my - block * 0.6, Math.max(2, Math.round(block * 1.6 * taper)), Math.max(2, Math.round(block * 1.5 * taper)));

    // Crisp bright white cutting edge
    if (taper > 0.35) {
      const ix = Math.round(cx + Math.cos(rad) * radius);
      const iy = Math.round(cy + Math.sin(rad) * radius);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(ix - Math.round(block * 0.4), iy - Math.round(block * 0.4), Math.max(2, Math.round(block * 1.15 * taper)), Math.max(2, Math.round(block * 1.15 * taper)));
    }
  }
}

/** Draw radiating pixel shockburst around fist/belt/impact */
function drawPixelBurst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pxSize: number,
  outerColor: string,
  innerColor: string,
  f: number
) {
  const block = Math.max(2, Math.round(pxSize));
  const angles = [0, 40, 85, 135, 180, 225, 275, 320];
  const pulse = f % 2 === 0 ? 1.0 : 1.18;

  // Inner bright core
  ctx.fillStyle = innerColor;
  ctx.fillRect(Math.round(cx - block * 1.5), Math.round(cy - block * 1.5), block * 3, block * 3);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(Math.round(cx - block * 0.8), Math.round(cy - block * 0.8), Math.max(2, Math.round(block * 1.6)), Math.max(2, Math.round(block * 1.6)));

  angles.forEach((deg, idx) => {
    const rad = ((deg + f * 12) * Math.PI) / 180;
    const len = radius * pulse * (idx % 2 === 0 ? 1 : 0.72);
    for (let d = block * 1.5; d <= len; d += block * 1.1) {
      const rx = Math.round(cx + Math.cos(rad) * d);
      const ry = Math.round(cy + Math.sin(rad) * d);
      ctx.fillStyle = d < len * 0.55 ? innerColor : outerColor;
      ctx.fillRect(rx, ry, block, block);
    }
  });
}

/** Draw flowing pixel scarf / ribbon trailing behind the Rider's collar */
function drawFlowingScarf(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  pxSize: number,
  colorMain: string,
  colorShadow: string,
  f: number,
  intense = false
) {
  const b = Math.max(2, Math.round(pxSize));
  const wave = f % 2 === 0 ? -1 : 1;
  const segs = intense ? 5 : 4;
  for (let i = 0; i < segs; i++) {
    const sx = Math.round(anchorX - (i + 1) * b * 1.35);
    const sy = Math.round(anchorY - b * 0.6 + Math.sin(i * 0.9 + wave) * b * 0.9 - i * b * 0.2);
    ctx.fillStyle = i % 2 === 0 ? colorMain : colorShadow;
    ctx.fillRect(sx, sy, Math.round(b * 1.5), Math.max(2, Math.round(b * (1.1 - i * 0.12))));
  }
}

/**
 * Renders every Rider (including Zeztz's dedicated 8-pose animation sheet and universal
 * transformed poses + crescent slash / punch burst / rider kick prep / flying finisher
 * for all 31 Riders) onto an HTML5 Canvas with crisp pixel-art fidelity.
 */
export function drawCharacterPixelFrame(
  ctx: CanvasRenderingContext2D,
  char: CharacterDefinition,
  mode: SpriteMode,
  anim: AnimState,
  frame: number,
  width: number,
  height: number,
  formMode: RiderFormMode = 'BASE'
) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const f = frame % 4;
  const px = Math.max(1, Math.floor(Math.min(width / 34, height / 38)));
  const p = char.palette;
  const formDef = formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
  const prismColors = ['#F472B6', '#FACC15', '#38BDF8', '#A78BFA'];
  const effAura = formDef
    ? formDef.auraStyle === 'prism'
      ? prismColors[f % prismColors.length]
      : formDef.paletteOverride.aura
    : p.aura;
  const effTrim = formDef ? formDef.paletteOverride.trim : p.trim;
  const effCrest = formDef ? formDef.paletteOverride.crest : p.trim;
  const effSecondary = formDef ? formDef.paletteOverride.trim : p.armorSecondary;

  const isDamageFlash = anim === 'DAMAGE' && (f === 0 || f === 2);

  // =========================================================================
  // PATH A0: Authentic Hyper Muteki Gamer (PR-020M SECRET & Rider Chess 3★)
  // =========================================================================
  if (char.id === 'PR-020M' || (char.id === 'PR-020' && formMode === 'FINAL')) {
    drawHyperMutekiPixelFrame(ctx, mode, anim, frame, width, height);
    return;
  }

  // =========================================================================
  // PATH A1: Authentic 8-Pose Animation Sprites for Kamen Rider Ex-Aid (PR-020)
  // =========================================================================
  if (char.id === 'PR-020') {
    const pose: ExAidAnimPose =
      mode === 'FULL_BODY' || anim === 'IDLE' || anim === 'VICTORY'
        ? 'IDLE'
        : anim === 'RUN' || anim === 'DASH'
          ? 'RUN'
          : anim === 'ATTACK'
            ? f < 2
              ? 'PUNCH'
              : 'HAMMER'
            : anim === 'SLASH'
              ? 'BLADE'
              : anim === 'SKILL'
                ? 'PREP'
                : anim === 'FINISHER'
                  ? 'FINISHER'
                  : 'HURT';

    const exAidCanvases = getExAidAnimCanvases(pose);
    if (exAidCanvases) {
      // Scale uniformly relative to IDLE height (64 grid units)
      const unitScale = (height * (mode === 'FULL_BODY' ? 0.88 : 0.84)) / 64;
      let drawW = Math.max(12, Math.round(exAidCanvases.width * unitScale));
      let drawH = Math.max(12, Math.round(exAidCanvases.height * unitScale));
      if (drawW > width * 0.94) {
        const shrink = (width * 0.94) / drawW;
        drawW = Math.round(drawW * shrink);
        drawH = Math.round(drawH * shrink);
      }

      const groundY = Math.round(height * (mode === 'FULL_BODY' ? 0.94 : 0.92));
      const bobY =
        anim === 'IDLE'
          ? f === 1 || f === 2
            ? -Math.max(1, Math.round(px * 0.45))
            : 0
          : anim === 'RUN'
            ? f % 2 === 0
              ? -Math.max(1, Math.round(px * 0.8))
              : 0
            : anim === 'VICTORY'
              ? f % 2 === 0
                ? -Math.max(2, Math.round(px * 2))
                : 0
              : anim === 'FINISHER'
                ? -Math.max(3, Math.round(height * 0.06)) + (f % 2 === 0 ? -2 : 1)
                : 0;

      const shakeX =
        anim === 'DAMAGE'
          ? f % 2 === 0
            ? -Math.max(2, Math.round(px * 1.4))
            : Math.max(1, Math.round(px * 0.6))
          : anim === 'DASH'
            ? (f % 2 === 0 ? 3 : 1)
            : 0;

      const drawX = Math.round((width - drawW) / 2) + shakeX;
      const gapOffset = Math.round((exAidCanvases.bottomGapPx || 0) * unitScale);
      const drawY = groundY - drawH - gapOffset + bobY;

      // Ground shadow
      ctx.fillStyle = anim === 'FINISHER' ? 'rgba(0, 0, 0, 0.32)' : 'rgba(0, 0, 0, 0.52)';
      const shadowW = Math.round(Math.min(width * 0.74, Math.max(drawW * 0.62, width * 0.36)));
      ctx.fillRect(
        Math.round((width - shadowW) / 2),
        groundY - Math.max(2, Math.round(px * 0.8)),
        shadowW,
        Math.max(3, Math.round(px * 1.2))
      );

      // Dash afterimage ghost
      if (mode === 'BATTLE' && anim === 'DASH') {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(exAidCanvases.tint, drawX - Math.round(width * 0.12), drawY, drawW, drawH);
        ctx.restore();
      }

      // Back aura for SKILL / FINISHER / VICTORY
      if (mode === 'BATTLE' && (anim === 'SKILL' || anim === 'FINISHER' || anim === 'VICTORY')) {
        const shift = f % 2;
        ctx.fillStyle = '#EC4899';
        ctx.fillRect(Math.round(width * 0.2), groundY - 3, Math.round(width * 0.6), 2);
        ctx.fillStyle = '#A3E635';
        ctx.fillRect(Math.round(drawX - 2), Math.round(drawY + drawH * 0.22 - shift * 3), 2, Math.round(drawH * 0.42));
        ctx.fillRect(Math.round(drawX + drawW), Math.round(drawY + drawH * 0.22 + shift * 3), 2, Math.round(drawH * 0.42));
      }

      const src = isDamageFlash ? exAidCanvases.flash : exAidCanvases.normal;
      ctx.drawImage(src, drawX, drawY, drawW, drawH);

      if (mode === 'BATTLE' && anim === 'VICTORY') {
        const sp = f % 2 === 0 ? -3 : 0;
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(drawX - 4, drawY + 4 + sp, Math.max(3, px * 1.4), Math.max(3, px * 1.4));
        ctx.fillStyle = '#EC4899';
        ctx.fillRect(drawX + drawW + 1, drawY + 2 - sp, Math.max(3, px * 1.4), Math.max(3, px * 1.4));
      }
      return;
    }
  }

  // =========================================================================
  // PATH A2: Authentic 8-Pose Animation Sprites for Kamen Rider Zeztz (PR-L01)
  // =========================================================================
  if (char.id === 'PR-L01') {
    const pose: ZeztzAnimPose =
      mode === 'FULL_BODY' || anim === 'IDLE' || anim === 'VICTORY'
        ? 'IDLE'
        : anim === 'RUN'
          ? 'RUN'
          : anim === 'DASH'
            ? 'DASH'
            : anim === 'ATTACK'
              ? f < 2
                ? 'PUNCH'
                : 'SLASH'
              : anim === 'SLASH'
                ? 'SLASH'
                : anim === 'SKILL'
                  ? 'PREP'
                  : anim === 'FINISHER'
                    ? 'FINISHER'
                    : 'HURT';

    const zeztzCanvases = getZeztzAnimCanvases(pose);
    if (zeztzCanvases) {
      // Scale uniformly relative to Ex-Aid's 64-px IDLE reference height
      const unitScale = (height * (mode === 'FULL_BODY' ? 0.88 : 0.84)) / 64;
      let drawW = Math.max(12, Math.round(zeztzCanvases.width * unitScale));
      let drawH = Math.max(12, Math.round(zeztzCanvases.height * unitScale));
      // Clamp if wide pose slightly exceeds canvas bounds
      const maxW = width * 0.94;
      const maxH = height * 0.94;
      if (drawW > maxW || drawH > maxH) {
        const shrink = Math.min(maxW / drawW, maxH / drawH);
        drawW = Math.round(drawW * shrink);
        drawH = Math.round(drawH * shrink);
      }

      const groundY = Math.round(height * (mode === 'FULL_BODY' ? 0.94 : 0.92));
      const bobY =
        anim === 'IDLE'
          ? f === 1 || f === 2
            ? -Math.max(1, Math.round(px * 0.45))
            : 0
          : anim === 'RUN'
            ? f % 2 === 0
              ? -Math.max(1, Math.round(px * 0.8))
              : 0
            : anim === 'VICTORY'
              ? f % 2 === 0
                ? -Math.max(2, Math.round(px * 2))
                : 0
              : anim === 'FINISHER'
                ? -Math.max(3, Math.round(height * 0.06)) + (f % 2 === 0 ? -2 : 1)
                : 0;

      const shakeX =
        anim === 'DAMAGE'
          ? f % 2 === 0
            ? -Math.max(2, Math.round(px * 1.4))
            : Math.max(1, Math.round(px * 0.6))
          : anim === 'DASH'
            ? (f % 2 === 0 ? 3 : 1)
            : 0;

      const drawX = Math.round((width - drawW) / 2) + shakeX;
      const gapOffset = Math.round((zeztzCanvases.bottomGapPx || 0) * unitScale);
      const drawY = Math.max(1, groundY - drawH - gapOffset + bobY);

      // Ground shadow (identical proportion to Ex-Aid & Build)
      ctx.fillStyle = anim === 'FINISHER' ? 'rgba(0, 0, 0, 0.32)' : 'rgba(0, 0, 0, 0.52)';
      const shadowW = Math.round(Math.min(width * 0.74, Math.max(drawW * 0.62, width * 0.36)));
      ctx.fillRect(
        Math.round((width - shadowW) / 2),
        groundY - Math.max(2, Math.round(px * 0.8)),
        shadowW,
        Math.max(3, Math.round(px * 1.2))
      );

      // Back aura / Over-Vanish Final Form aura
      if (mode === 'BATTLE' && (anim === 'SKILL' || anim === 'FINISHER' || anim === 'VICTORY' || formDef)) {
        const shift = f % 2;
        ctx.fillStyle = effAura;
        ctx.fillRect(Math.round(width * 0.2), groundY - 3, Math.round(width * 0.6), 2);
        if (anim === 'SKILL' || anim === 'FINISHER' || anim === 'VICTORY') {
          ctx.fillStyle = '#F43F5E';
          ctx.fillRect(Math.max(0, drawX - 2), Math.round(drawY + drawH * 0.22 - shift * 3), 2, Math.round(drawH * 0.42));
          ctx.fillStyle = '#2DD4BF';
          ctx.fillRect(Math.min(width - 2, drawX + drawW), Math.round(drawY + drawH * 0.22 + shift * 3), 2, Math.round(drawH * 0.42));
        }
      }

      // Dash cyan afterimage ghost
      if (mode === 'BATTLE' && anim === 'DASH') {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(zeztzCanvases.tint, drawX - Math.round(width * 0.12), drawY, drawW, drawH);
        ctx.restore();
      }

      const src = isDamageFlash ? zeztzCanvases.flash : zeztzCanvases.normal;
      ctx.drawImage(src, drawX, drawY, drawW, drawH);

      // Extra kinetic spark accents on Zeztz Finisher & Victory
      if (mode === 'BATTLE') {
        if (anim === 'FINISHER') {
          const kx = Math.min(width - 5, drawX + drawW - Math.round(px * 3));
          const ky = Math.min(height - 4, drawY + drawH - Math.round(px * 3));
          ctx.fillStyle = f % 2 === 0 ? '#FFFFFF' : '#F43F5E';
          ctx.fillRect(kx, ky - 6, px + 1, px + 1);
          ctx.fillStyle = '#2DD4BF';
          ctx.fillRect(kx - 10, ky - 12, px, px);
        } else if (anim === 'VICTORY') {
          const sp = f % 2 === 0 ? -3 : 0;
          ctx.fillStyle = formDef ? effCrest : '#FDE047';
          ctx.fillRect(Math.max(1, drawX - 4), Math.max(2, drawY + 4 + sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
          ctx.fillStyle = '#2DD4BF';
          ctx.fillRect(Math.min(width - 6, drawX + drawW + 1), Math.max(2, drawY + 2 - sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
        }
      }
      return;
    }
  }

  // =========================================================================
  // PATH A3: Crisp Ex-Aid-Scale 10-Pose Sprites for Kamen Rider Build (PR-019)
  // =========================================================================
  if (char.id === 'PR-019' && formMode !== 'FINAL') {
    const pose: BuildAnimPose =
      mode === 'FULL_BODY' || anim === 'IDLE' || anim === 'VICTORY'
        ? 'IDLE'
        : anim === 'RUN'
          ? 'RUN'
          : anim === 'DASH'
            ? 'DASH'
            : anim === 'ATTACK'
              ? 'PUNCH'
              : anim === 'SLASH'
                ? f < 2
                  ? 'SLASH_1'
                  : f < 4
                    ? 'SLASH_2'
                    : 'SLASH_3'
                : anim === 'SKILL'
                  ? 'PREP'
                  : anim === 'FINISHER'
                    ? 'FINISHER'
                    : 'HURT';

    const buildCanvases = getBuildAnimCanvases(pose);
    if (buildCanvases) {
      // Scale uniformly relative to Ex-Aid's 64-px IDLE reference height
      const unitScale = (height * (mode === 'FULL_BODY' ? 0.88 : 0.84)) / 64;
      let drawW = Math.max(12, Math.round(buildCanvases.width * unitScale));
      let drawH = Math.max(12, Math.round(buildCanvases.height * unitScale));
      const maxW = width * 0.94;
      const maxH = height * 0.94;
      if (drawW > maxW || drawH > maxH) {
        const shrink = Math.min(maxW / drawW, maxH / drawH);
        drawW = Math.round(drawW * shrink);
        drawH = Math.round(drawH * shrink);
      }

      const groundY = Math.round(height * (mode === 'FULL_BODY' ? 0.94 : 0.92));
      const bobY =
        anim === 'IDLE'
          ? f === 1 || f === 2
            ? -Math.max(1, Math.round(px * 0.45))
            : 0
          : anim === 'RUN'
            ? f % 2 === 0
              ? -Math.max(1, Math.round(px * 0.8))
              : 0
            : anim === 'VICTORY'
              ? f % 2 === 0
                ? -Math.max(2, Math.round(px * 2))
                : 0
              : anim === 'FINISHER'
                ? -Math.max(3, Math.round(height * 0.06)) + (f % 2 === 0 ? -2 : 1)
                : 0;

      const shakeX =
        anim === 'DAMAGE'
          ? f % 2 === 0
            ? -Math.max(2, Math.round(px * 1.4))
            : Math.max(1, Math.round(px * 0.6))
          : anim === 'DASH'
            ? (f % 2 === 0 ? 3 : 1)
            : 0;

      const drawX = Math.round((width - drawW) / 2) + shakeX;
      const gapOffset = Math.round((buildCanvases.bottomGapPx || 0) * unitScale);
      const drawY = Math.max(1, groundY - drawH - gapOffset + bobY);

      // Ground shadow (identical proportion to Ex-Aid)
      ctx.fillStyle = anim === 'FINISHER' ? 'rgba(0, 0, 0, 0.32)' : 'rgba(0, 0, 0, 0.52)';
      const shadowW = Math.round(Math.min(width * 0.74, Math.max(drawW * 0.62, width * 0.36)));
      ctx.fillRect(
        Math.round((width - shadowW) / 2),
        groundY - Math.max(2, Math.round(px * 0.8)),
        shadowW,
        Math.max(3, Math.round(px * 1.2))
      );

      // Blue/Red aura bar & pixel vortex trail on FINISHER / SKILL / VICTORY
      if (mode === 'BATTLE' && (anim === 'SKILL' || anim === 'FINISHER' || anim === 'VICTORY')) {
        const shift = f % 2;
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(Math.round(width * 0.2), groundY - 3, Math.round(width * 0.6), 2);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(Math.round(drawX - 2), Math.round(drawY + drawH * 0.22 - shift * 3), 2, Math.round(drawH * 0.42));
        ctx.fillRect(Math.round(drawX + drawW), Math.round(drawY + drawH * 0.22 + shift * 3), 2, Math.round(drawH * 0.42));
      }

      if (mode === 'BATTLE' && anim === 'FINISHER') {
        const bootX = drawX + Math.round(drawW * 0.84);
        const bootY = drawY + Math.round(drawH * 0.86);
        for (let i = 0; i < 4; i++) {
          const rx = bootX - Math.round((i + 1) * px * 2.1);
          const ry = bootY - Math.round((i + 1) * px * 1.5);
          const rw = Math.max(3, Math.round(px * (2.4 - i * 0.35)));
          ctx.fillStyle = i % 2 === 0 ? '#38BDF8' : '#2563EB';
          ctx.fillRect(rx - rw, ry - 1, rw * 2, Math.max(2, Math.round(px * 0.9)));
        }
      }

      // Dash cyan afterimage ghost
      if (mode === 'BATTLE' && anim === 'DASH') {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(buildCanvases.tint, drawX - Math.round(width * 0.12), drawY, drawW, drawH);
        ctx.restore();
      }

      const src = isDamageFlash ? buildCanvases.flash : buildCanvases.normal;
      ctx.drawImage(src, drawX, drawY, drawW, drawH);

      if (mode === 'BATTLE') {
        if (anim === 'ATTACK' && f < 2) {
          drawPixelBurst(
            ctx,
            Math.min(width - 6, drawX + drawW),
            drawY + Math.round(drawH * 0.44),
            Math.max(8, px * 3),
            px,
            '#F97316',
            '#FDE047',
            f
          );
        } else if (anim === 'SKILL') {
          const beltX = drawX + Math.round(drawW * 0.48);
          const beltY = drawY + Math.round(drawH * 0.62);
          ctx.fillStyle = f % 2 === 0 ? '#67E8F9' : '#FACC15';
          ctx.fillRect(beltX - px, beltY - px, Math.max(2, px), Math.max(2, px));
        } else if (anim === 'FINISHER') {
          const fx = Math.min(width - 5, drawX + Math.round(drawW * 0.9));
          const fy = Math.min(height - 5, drawY + Math.round(drawH * 0.9));
          ctx.fillStyle = f % 2 === 0 ? '#FFFFFF' : '#38BDF8';
          ctx.fillRect(fx - 2, fy - 2, px + 2, px + 2);
          ctx.fillStyle = '#2563EB';
          ctx.fillRect(fx - 7, fy - 7, px + 1, px + 1);
        } else if (anim === 'VICTORY') {
          const sp = f % 2 === 0 ? -3 : 0;
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(Math.max(1, drawX - 4), Math.max(2, drawY + 4 + sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(Math.min(width - 6, drawX + drawW + 1), Math.max(2, drawY + 2 - sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
        }
      }
      return;
    }
  }

  // =========================================================================
  // PATH A4: Crisp Ex-Aid-Scale 12-Pose Sprites for Kamen Rider OOO (PR-005)
  // =========================================================================
  if (char.id === 'PR-005' && formMode !== 'FINAL') {
    const pose: OooAnimPose =
      mode === 'FULL_BODY' || anim === 'IDLE' || anim === 'VICTORY'
        ? 'IDLE'
        : anim === 'RUN'
          ? 'RUN'
          : anim === 'DASH'
            ? 'DASH'
            : anim === 'ATTACK'
              ? f === 0
                ? 'CLAW_WINDUP'
                : f === 1
                  ? 'CLAW_SWIPE'
                  : 'CLAW_BURST'
              : anim === 'SLASH'
                ? f === 0
                  ? 'SLASH_READY'
                  : f === 1
                    ? 'SLASH_DOWN'
                    : 'SLASH_FINISH'
                : anim === 'SKILL'
                  ? 'PREP'
                  : anim === 'FINISHER'
                    ? 'FINISHER'
                    : 'HURT';

    const oooCanvases = getOooAnimCanvases(pose);
    if (oooCanvases) {
      // Scale uniformly relative to Ex-Aid's 64-px IDLE reference height
      const unitScale = (height * (mode === 'FULL_BODY' ? 0.88 : 0.84)) / 64;
      let drawW = Math.max(12, Math.round(oooCanvases.width * unitScale));
      let drawH = Math.max(12, Math.round(oooCanvases.height * unitScale));
      const maxW = width * 0.94;
      const maxH = height * 0.94;
      if (drawW > maxW || drawH > maxH) {
        const shrink = Math.min(maxW / drawW, maxH / drawH);
        drawW = Math.round(drawW * shrink);
        drawH = Math.round(drawH * shrink);
      }

      const groundY = Math.round(height * (mode === 'FULL_BODY' ? 0.94 : 0.92));
      const bobY =
        anim === 'IDLE'
          ? f === 1 || f === 2
            ? -Math.max(1, Math.round(px * 0.45))
            : 0
          : anim === 'RUN'
            ? f % 2 === 0
              ? -Math.max(1, Math.round(px * 0.8))
              : 0
            : anim === 'VICTORY'
              ? f % 2 === 0
                ? -Math.max(2, Math.round(px * 2))
                : 0
              : anim === 'FINISHER'
                ? -Math.max(3, Math.round(height * 0.06)) + (f % 2 === 0 ? -2 : 1)
                : 0;

      const shakeX =
        anim === 'DAMAGE'
          ? f % 2 === 0
            ? -Math.max(2, Math.round(px * 1.4))
            : Math.max(1, Math.round(px * 0.6))
          : anim === 'DASH'
            ? f % 2 === 0
              ? 3
              : 1
            : 0;

      const drawX = Math.round((width - drawW) / 2) + shakeX;
      const gapOffset = Math.round((oooCanvases.bottomGapPx || 0) * unitScale);
      const drawY = Math.max(1, groundY - drawH - gapOffset + bobY);

      // Ground shadow (identical proportion to Ex-Aid & Build)
      ctx.fillStyle = anim === 'FINISHER' ? 'rgba(0, 0, 0, 0.32)' : 'rgba(0, 0, 0, 0.52)';
      const shadowW = Math.round(Math.min(width * 0.74, Math.max(drawW * 0.62, width * 0.36)));
      ctx.fillRect(
        Math.round((width - shadowW) / 2),
        groundY - Math.max(2, Math.round(px * 0.8)),
        shadowW,
        Math.max(3, Math.round(px * 1.2))
      );

      // TaToBa tri-medal aura bars (Red / Gold / Green) on SKILL / VICTORY
      if (mode === 'BATTLE' && (anim === 'SKILL' || anim === 'VICTORY')) {
        const shift = f % 2;
        ctx.fillStyle = '#22C55E';
        ctx.fillRect(Math.round(width * 0.2), groundY - 3, Math.round(width * 0.6), 2);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(Math.max(0, drawX - 2), Math.round(drawY + drawH * 0.22 - shift * 3), 2, Math.round(drawH * 0.42));
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(Math.min(width - 2, drawX + drawW), Math.round(drawY + drawH * 0.22 + shift * 3), 2, Math.round(drawH * 0.42));
      }

      // Dash green grasshopper afterimage ghost
      if (mode === 'BATTLE' && anim === 'DASH') {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(oooCanvases.tint, drawX - Math.round(width * 0.12), drawY, drawW, drawH);
        ctx.restore();
      }

      const src = isDamageFlash ? oooCanvases.flash : oooCanvases.normal;
      ctx.drawImage(src, drawX, drawY, drawW, drawH);

      // OOO Attack-side pixel FX trails (Tora Claw / Medajalibur / TaToBa Finisher)
      if (mode === 'BATTLE' && anim === 'ATTACK' && f >= 1) {
        const clawX = Math.min(width - 6, drawX + Math.round(drawW * 0.78));
        const clawY = Math.round(drawY + drawH * 0.44);
        drawCrescentSlashArc(ctx, clawX, clawY, Math.round(width * 0.24), Math.max(2, px * 0.85), '#EA580C', '#FACC15', f / 3);
        if (f >= 2) {
          drawPixelBurst(ctx, clawX + Math.round(px * 2), clawY, Math.round(width * 0.14), Math.max(1.8, px * 0.7), '#F59E0B', '#FEF08A', f);
          // Flying golden Cell Medal pixels
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(Math.min(width - 4, clawX + 5), Math.max(2, clawY - 10), Math.max(2, px * 1.2), Math.max(2, px * 1.2));
          ctx.fillRect(Math.min(width - 4, clawX + 7), Math.min(height - 4, clawY + 8), Math.max(2, px * 1.1), Math.max(2, px * 1.1));
        }
      } else if (mode === 'BATTLE' && anim === 'SLASH' && f >= 1) {
        const slashX = Math.min(width - 6, drawX + Math.round(drawW * 0.76));
        const slashY = Math.round(drawY + drawH * 0.46);
        drawCrescentSlashArc(ctx, slashX, slashY, Math.round(width * 0.28), Math.max(2, px * 0.9), '#0284C7', '#38BDF8', f / 3);
        if (f >= 2) {
          drawPixelBurst(ctx, slashX + Math.round(px * 2), slashY, Math.round(width * 0.14), Math.max(1.8, px * 0.7), '#38BDF8', '#E0F2FE', f);
        }
      } else if (mode === 'BATTLE' && anim === 'FINISHER') {
        const kickX = Math.min(width - 5, drawX + Math.round(drawW * 0.82));
        const kickY = Math.round(drawY + drawH * 0.62);
        const triColor = f % 3 === 0 ? '#EF4444' : f % 3 === 1 ? '#FACC15' : '#22C55E';
        drawPixelBurst(ctx, kickX, kickY, Math.round(width * 0.16), Math.max(2, px * 0.8), triColor, '#FEF08A', f);
      }

      if (mode === 'BATTLE' && anim === 'VICTORY') {
        const sp = f % 2 === 0 ? -3 : 0;
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(Math.max(1, drawX - 4), Math.max(2, drawY + 4 + sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(Math.min(width - 6, drawX + drawW + 1), Math.max(2, drawY + 2 - sp), Math.max(3, px * 1.4), Math.max(3, px * 1.4));
      }
      return;
    }
  }

  // =========================================================================
  // PATH B: Universal 8-Pose Transformed Canvas & VFX Renderer (All 30 Riders)
  // =========================================================================
  const riderCanvases = getRiderRenderedCanvases(char, formMode);
  if (!riderCanvases) return;

  const groundY = Math.round(height * (mode === 'FULL_BODY' ? 0.94 : 0.92));
  const baseTargetH = Math.max(16, Math.round(height * (mode === 'FULL_BODY' ? 0.88 : 0.82)));
  const baseTargetW = Math.max(10, Math.round((riderCanvases.width / riderCanvases.height) * baseTargetH));

  // Pose dynamics matching IMG_2637_fa84edae.jpeg
  let skewX = 0;
  let rotateRad = 0;
  let scaleX = 1;
  let scaleY = 1;
  let shiftX = 0;
  let shiftY = 0;
  const isPunchPhase = mode === 'BATTLE' && anim === 'ATTACK' && f < 2;
  const isSlashPhase = mode === 'BATTLE' && ((anim === 'ATTACK' && f >= 2) || anim === 'SLASH');

  if (mode === 'FULL_BODY') {
    shiftY = f === 1 || f === 2 ? -Math.max(1, Math.round(px * 0.4)) : 0;
  } else if (anim === 'IDLE') {
    scaleY = f === 1 || f === 2 ? 1.025 : 1;
  } else if (anim === 'RUN') {
    skewX = -0.22;
    shiftX = Math.round(width * 0.03);
    shiftY = f % 2 === 0 ? -Math.round(height * 0.03) : 0;
  } else if (anim === 'DASH') {
    skewX = -0.36;
    shiftX = Math.round(width * 0.06);
    shiftY = f % 2 === 0 ? -Math.round(height * 0.02) : 0;
    scaleY = 0.95;
  } else if (isPunchPhase) {
    skewX = -0.20;
    scaleX = 1.06;
    scaleY = 0.94;
    shiftX = f === 1 ? Math.round(width * 0.04) : Math.round(width * 0.01);
  } else if (isSlashPhase) {
    skewX = -0.27;
    scaleX = 1.05;
    scaleY = 0.96;
    shiftX = Math.round(width * 0.03);
  } else if (anim === 'SKILL') {
    // RIDER KICK (PREP): low wide charge stance
    scaleX = 1.14;
    scaleY = 0.84;
    shiftY = f % 2 === 0 ? 1 : 0;
  } else if (anim === 'FINISHER') {
    // FINISHER (FLYING RIDER KICK): airborne tilted diagonal kick
    rotateRad = -0.58;
    scaleX = 1.04;
    scaleY = 1.04;
    shiftX = -Math.round(width * 0.04);
    shiftY = -Math.round(height * 0.14) + (f % 2 === 0 ? -2 : 1);
  } else if (anim === 'DAMAGE') {
    // HURT: backward diagonal knockback tilt
    rotateRad = -0.24;
    shiftX = f % 2 === 0 ? -Math.round(width * 0.07) : -Math.round(width * 0.03);
    shiftY = -Math.round(height * 0.03);
  } else if (anim === 'VICTORY') {
    shiftY = f % 2 === 0 ? -Math.round(height * 0.07) : 0;
    scaleY = f % 2 === 0 ? 1.04 : 1;
  }

  const centerX = Math.round(width / 2) + shiftX - (mode === 'BATTLE' && (isPunchPhase || isSlashPhase) ? Math.round(width * 0.06) : 0);

  // Ground shadow
  ctx.fillStyle = anim === 'FINISHER' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.5)';
  const shadowW = Math.round(Math.max(baseTargetW * 0.85, width * 0.4));
  ctx.fillRect(Math.round(centerX - shadowW / 2), groundY - Math.max(2, Math.round(px * 0.7)), shadowW, Math.max(3, Math.round(px * 1.2)));

  // Horizontal dash speed streaks & ghost afterimage behind Rider (DASH / RUN)
  if (mode === 'BATTLE' && (anim === 'DASH' || anim === 'RUN')) {
    const streakCount = anim === 'DASH' ? 5 : 3;
    for (let s = 0; s < streakCount; s++) {
      const sy = Math.round(groundY - baseTargetH * (0.22 + s * 0.16));
      const sw = Math.round(width * (anim === 'DASH' ? 0.28 : 0.16) + ((s + f) % 2) * 5);
      const sx = Math.round(centerX - baseTargetW * 0.45 - sw);
      ctx.fillStyle = s % 3 === 0 ? effAura : s % 3 === 1 ? '#FFFFFF' : effTrim;
      ctx.fillRect(sx, sy, sw, Math.max(2, Math.round(px * 0.65)));
    }
    if (anim === 'DASH') {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.translate(centerX - Math.round(width * 0.12), groundY + shiftY);
      ctx.transform(1, 0, skewX, 1, 0, 0);
      ctx.drawImage(riderCanvases.tint, -Math.round(baseTargetW / 2), -baseTargetH, baseTargetW, baseTargetH);
      ctx.restore();
    }
  }

  // Ground energy ring & rising pillars for SKILL (Kick Prep) / VICTORY / Final Form
  if (mode === 'BATTLE' && (anim === 'SKILL' || anim === 'VICTORY' || anim === 'FINISHER')) {
    const ringW = Math.round(baseTargetW * 1.35);
    ctx.fillStyle = effAura;
    ctx.fillRect(Math.round(centerX - ringW / 2), groundY - 3, ringW, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(Math.round(centerX - ringW * 0.35), groundY - 2, Math.round(ringW * 0.7), 1);
    if (anim === 'SKILL' || anim === 'VICTORY') {
      const shift = f % 2;
      ctx.fillStyle = effAura;
      ctx.fillRect(Math.round(centerX - ringW * 0.56), Math.round(groundY - baseTargetH * 0.85 - shift * 3), Math.max(2, px), Math.round(baseTargetH * 0.5));
      ctx.fillRect(Math.round(centerX + ringW * 0.5), Math.round(groundY - baseTargetH * 0.85 + shift * 3), Math.max(2, px), Math.round(baseTargetH * 0.5));
    }
  } else if (formDef) {
    const shift = f % 2;
    ctx.fillStyle = effAura;
    ctx.fillRect(Math.round(centerX - baseTargetW * 0.5), groundY - 2, baseTargetW, 2);
    ctx.fillStyle = effCrest;
    ctx.fillRect(Math.round(centerX - baseTargetW * 0.6), Math.round(groundY - baseTargetH * 0.62 - shift * 2), 2, Math.round(px * 2.5));
    ctx.fillRect(Math.round(centerX + baseTargetW * 0.55), Math.round(groundY - baseTargetH * 0.62 + shift * 2), 2, Math.round(px * 2.5));
  }

  // Roaring directional Rider Kick flame cone behind/around foot during FINISHER
  if (mode === 'BATTLE' && anim === 'FINISHER') {
    ctx.save();
    ctx.translate(centerX + Math.round(baseTargetW * 0.35), groundY + shiftY - Math.round(baseTargetH * 0.14));
    ctx.rotate(-0.48);
    const coneLen = Math.round(width * 0.42);
    const flicker = f % 2 === 0 ? 1 : 0.86;
    ctx.fillStyle = effAura;
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      const bw = Math.round(coneLen * 0.25 * (1 - t * 0.7) * flicker);
      const bh = Math.round((8 + i * 3) * flicker);
      ctx.fillRect(-Math.round(i * (coneLen * 0.13)), -Math.round(bh / 2), Math.max(4, bw + 6), bh);
    }
    ctx.fillStyle = effTrim;
    ctx.fillRect(-Math.round(coneLen * 0.35), -Math.round(px * 2), Math.round(coneLen * 0.52), Math.round(px * 4));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-Math.round(coneLen * 0.15), -Math.round(px * 1.1), Math.round(coneLen * 0.36), Math.round(px * 2.2));
    ctx.restore();

    // Motion afterimage behind airborne Rider
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.translate(centerX - Math.round(width * 0.1), groundY + shiftY - Math.round(height * 0.08));
    ctx.rotate(rotateRad);
    ctx.drawImage(riderCanvases.tint, -Math.round(baseTargetW / 2), -baseTargetH, baseTargetW, baseTargetH);
    ctx.restore();
  }

  // Flowing scarf for RUN / DASH / SLASH
  if (mode === 'BATTLE' && (anim === 'RUN' || anim === 'DASH' || isSlashPhase)) {
    drawFlowingScarf(
      ctx,
      centerX - Math.round(baseTargetW * 0.12),
      groundY + shiftY - Math.round(baseTargetH * 0.64),
      px * 0.9,
      effTrim,
      effAura,
      f,
      anim === 'DASH' || isSlashPhase
    );
  }

  // Draw the transformed Rider Sprite
  const src = isDamageFlash ? riderCanvases.flash : riderCanvases.normal;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(centerX, groundY + shiftY);
  if (rotateRad !== 0) {
    // Rotate around waist center for natural airborne kick / knockback
    ctx.translate(0, -Math.round(baseTargetH * 0.48));
    ctx.rotate(rotateRad);
    ctx.translate(0, Math.round(baseTargetH * 0.48));
  }
  if (skewX !== 0 || scaleX !== 1 || scaleY !== 1) {
    ctx.transform(scaleX, 0, skewX, scaleY, 0, 0);
  }
  const drawW = baseTargetW;
  const drawH = baseTargetH;
  ctx.drawImage(src, -Math.round(drawW / 2), -drawH, drawW, drawH);

  // Extended fist block during ATK 1 PUNCH
  if (isPunchPhase) {
    const fistX = Math.round(drawW * 0.35);
    const fistY = -Math.round(drawH * 0.56);
    ctx.fillStyle = effSecondary;
    ctx.fillRect(fistX, fistY, Math.round(px * 3.8), Math.round(px * 2.2));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fistX + Math.round(px * 2.6), fistY - 1, Math.round(px * 1.8), Math.round(px * 2.4));
  }

  ctx.restore();

  // Foreground Combat VFX (Punch Burst, Crescent Slash Arc, Kick Prep Driver Flare, Hurt Starburst)
  if (mode === 'BATTLE') {
    if (isPunchPhase) {
      const punchCenterX = centerX + Math.round(baseTargetW * 0.62);
      const punchCenterY = groundY + shiftY - Math.round(baseTargetH * 0.52);
      drawPixelBurst(ctx, punchCenterX, punchCenterY, Math.round(width * 0.16), px * 0.85, effAura, effTrim, f);
    } else if (isSlashPhase) {
      const arcCenterX = centerX + Math.round(baseTargetW * 0.2);
      const arcCenterY = groundY + shiftY - Math.round(baseTargetH * 0.48);
      const arcRadius = Math.round(width * 0.34);
      const prog = anim === 'SLASH' ? f / 3 : f - 2;
      drawCrescentSlashArc(ctx, arcCenterX, arcCenterY, arcRadius, px * 0.95, effAura, effTrim, prog);
    } else if (anim === 'SKILL') {
      // Driver / Belt energy charge flare at waist
      const beltX = centerX + Math.round(baseTargetW * 0.05);
      const beltY = groundY + shiftY - Math.round(baseTargetH * 0.42);
      drawPixelBurst(ctx, beltX, beltY, Math.round(width * 0.2), px * 0.9, effAura, effCrest, f);
    } else if (anim === 'DAMAGE') {
      // Jagged yellow-red hurt starburst at shoulder/chest
      const hurtX = centerX + Math.round(baseTargetW * 0.32);
      const hurtY = groundY + shiftY - Math.round(baseTargetH * 0.68);
      drawPixelBurst(ctx, hurtX, hurtY, Math.round(width * 0.15), px * 0.85, '#EF4444', '#FEF08A', f);
    } else if (anim === 'VICTORY') {
      const sp = f % 2 === 0 ? 0 : -Math.max(2, px);
      ctx.fillStyle = formDef ? effCrest : '#FDE047';
      ctx.fillRect(centerX - Math.round(baseTargetW * 0.62), groundY - baseTargetH + sp, Math.max(3, px * 1.4), Math.max(3, px * 1.4));
      ctx.fillStyle = formDef ? effAura : '#F59E0B';
      ctx.fillRect(centerX + Math.round(baseTargetW * 0.52), groundY - baseTargetH - sp, Math.max(3, px * 1.4), Math.max(3, px * 1.4));
    }
  }
}

export function drawEnemyPixelFrame(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyDefinition,
  anim: AnimState,
  frame: number,
  width: number,
  height: number
) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const gridW = 36;
  const gridH = 36;
  const px = Math.max(1, Math.floor(Math.min(width / gridW, height / gridH)));
  const offsetX = Math.floor((width - gridW * px) / 2);
  const offsetY = Math.floor((height - gridH * px) / 2);

  const f = frame % 4;
  const bobY = anim === 'IDLE' ? (f === 1 || f === 2 ? -1 : 0) : 0;
  const isAttacking = anim === 'ATTACK' || anim === 'SLASH' || anim === 'SKILL' || anim === 'FINISHER';
  let lungeX = isAttacking ? (f === 1 || f === 2 ? -7 : -2) : 0;
  const hitFlash = anim === 'DAMAGE' && (f === 0 || f === 2);
  if (anim === 'DAMAGE') {
    lungeX = f % 2 === 0 ? 5 : 1;
  }

  const p = enemy.palette;
  const accent = hitFlash ? '#FFFFFF' : p.accent;

  const dot = (x: number, y: number, color: string, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(offsetX + Math.round(x) * px, offsetY + Math.round(y) * px, w * px, h * px);
  };

  const spriteKey = resolveMonsterSpriteKey(enemy);
  const canvases = getMonsterCanvases(spriteKey);

  if (canvases) {
    const scaleFactor = enemy.isBoss ? 0.92 : 0.86;
    const targetH = Math.max(24, Math.floor(height * scaleFactor));
    const targetW = Math.round((canvases.width / canvases.height) * targetH);
    const stepPx = Math.max(1, Math.round(width / 36));
    const drawX = Math.floor((width - targetW) / 2) + lungeX * stepPx;
    const drawY = Math.max(1, height - targetH - Math.max(2, Math.round(height * 0.04)));

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    const shadowW = Math.round(targetW * 0.72);
    ctx.fillRect(
      Math.floor(drawX + (targetW - shadowW) / 2),
      height - Math.max(3, Math.round(height * 0.06)),
      shadowW,
      Math.max(2, Math.round(height * 0.045))
    );

    if (anim === 'SKILL' || anim === 'FINISHER' || (enemy.isBoss && isAttacking && (f === 1 || f === 2))) {
      const shift = f % 2;
      const auraColor = anim === 'SKILL' || anim === 'FINISHER' ? (enemy.isBoss ? '#DC2626' : accent) : '#F59E0B';
      dot(3 + lungeX, 8 - shift * 2, auraColor, 3, 15);
      dot(30 + lungeX, 8 + shift * 2, '#D4AF37', 3, 15);
      dot(7 + lungeX, 32, auraColor, 22, 2);
      if (enemy.isBoss) {
        dot(15 + lungeX, 0 - shift, '#EF4444', 6, 3);
      }
    }

    const src = hitFlash ? canvases.flash : canvases.normal;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (anim === 'DAMAGE') {
      ctx.translate(drawX + targetW / 2, drawY + targetH / 2);
      ctx.rotate(0.2);
      ctx.drawImage(src, -targetW / 2, -targetH / 2, targetW, targetH);
    } else if (isAttacking && (f === 1 || f === 2)) {
      ctx.translate(drawX + targetW / 2, drawY + targetH);
      ctx.transform(1, 0, 0.18, 1, 0, 0);
      ctx.drawImage(src, -targetW / 2, -targetH, targetW, targetH);
    } else {
      const splitRow = Math.round(canvases.height * 0.62);
      const upperSrcH = splitRow;
      const lowerSrcH = canvases.height - splitRow;
      const upperDstH = Math.round((upperSrcH / canvases.height) * targetH);
      const lowerDstH = targetH - upperDstH;
      const bobPx = bobY * Math.max(1, Math.round(targetH / 64));
      ctx.drawImage(src, 0, 0, canvases.width, upperSrcH, drawX, drawY + bobPx, targetW, upperDstH);
      ctx.drawImage(src, 0, splitRow, canvases.width, lowerSrcH, drawX, drawY + upperDstH, targetW, lowerDstH);
    }
    ctx.restore();

    if (isAttacking && (f === 1 || f === 2)) {
      dot(1 + lungeX, 9, enemy.isBoss ? '#DC2626' : accent, 3, 14);
      dot(-1 + lungeX, 12, '#FDE047', 2, 8);
      dot(4 + lungeX, 13, '#FFFFFF', 2, 7);
      dot(33 + lungeX, 11, accent, 4, 1);
      dot(34 + lungeX, 19, '#FFFFFF', 4, 1);
    }

    if (anim === 'DAMAGE') {
      drawPixelBurst(
        ctx,
        drawX + Math.round(targetW * 0.35),
        drawY + Math.round(targetH * 0.42),
        Math.round(width * 0.16),
        px * 0.85,
        '#EF4444',
        '#FEF08A',
        f
      );
    }
    return;
  }
}

export function generateSpriteSheetPreview(
  char: CharacterDefinition,
  formMode: RiderFormMode = 'BASE'
): string {
  if (typeof document === 'undefined') return '';
  const cellSize = 72;
  const anims: AnimState[] = ['IDLE', 'RUN', 'ATTACK', 'SLASH', 'DASH', 'SKILL', 'FINISHER', 'DAMAGE'];
  const frames = 4;
  const canvas = document.createElement('canvas');
  canvas.width = cellSize * frames;
  canvas.height = cellSize * anims.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = cellSize;
  cellCanvas.height = cellSize;
  const cellCtx = cellCanvas.getContext('2d');
  if (!cellCtx) return '';

  ctx.fillStyle = '#0D0F16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  anims.forEach((anim, row) => {
    for (let col = 0; col < frames; col++) {
      drawCharacterPixelFrame(cellCtx, char, 'BATTLE', anim, col, cellSize, cellSize, formMode);
      ctx.drawImage(cellCanvas, col * cellSize, row * cellSize);
      ctx.strokeStyle = '#252936';
      ctx.strokeRect(col * cellSize + 0.5, row * cellSize + 0.5, cellSize - 1, cellSize - 1);
    }
  });

  return canvas.toDataURL('image/png');
}
