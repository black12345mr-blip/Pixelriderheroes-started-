import React, { useEffect, useRef } from 'react';
import { getRiderFormDef } from '../data/riderForms';
import { CharacterDefinition, EnemyDefinition, RiderFormMode } from '../types/game';
import { drawCharacterPixelFrame } from '../utils/pixelSpriteRenderer';

export interface UltimateTargetEnemy {
  name: string;
  enemyDef?: EnemyDefinition;
  charDef?: CharacterDefinition;
  formMode?: RiderFormMode;
  isRivalRider?: boolean;
}

export const FALLBACK_CUTSCENE_ENEMY: UltimateTargetEnemy = {
  name: 'Bugster Virus',
  enemyDef: {
    id: 'cutscene-bugster',
    name: 'Bugster Virus',
    isBoss: false,
    spriteId: 'worm-monster',
    level: 10,
    element: 'Shadow',
    hp: 1000,
    atk: 100,
    def: 50,
    spd: 100,
    skillName: 'Bugster Strike',
    skillMultiplier: 1.2,
    palette: {
      body: '#4C1D95',
      dark: '#1E1B4B',
      accent: '#EC4899',
      eye: '#FACC15',
    },
  },
};

interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function getZoomCropRect(
  charId: string,
  formMode: RiderFormMode,
  part: 'FACE' | 'BELT' | 'FOOT'
): CropRect {
  const isMuteki = charId === 'PR-020M' || (charId === 'PR-020' && formMode === 'FINAL');
  if (isMuteki) {
    if (part === 'FACE') return { sx: 0.22, sy: 0.06, sw: 0.52, sh: 0.36 };
    if (part === 'BELT') return { sx: 0.24, sy: 0.46, sw: 0.42, sh: 0.24 };
    return { sx: 0.42, sy: 0.42, sw: 0.56, sh: 0.55 };
  }
  if (charId === 'PR-020') {
    if (part === 'FACE') return { sx: 0.23, sy: 0.06, sw: 0.52, sh: 0.37 };
    if (part === 'BELT') return { sx: 0.27, sy: 0.46, sw: 0.42, sh: 0.24 };
    return { sx: 0.42, sy: 0.42, sw: 0.56, sh: 0.55 };
  }
  if (charId === 'PR-L01') {
    if (part === 'FACE') return { sx: 0.25, sy: 0.04, sw: 0.50, sh: 0.36 };
    if (part === 'BELT') return { sx: 0.27, sy: 0.35, sw: 0.46, sh: 0.28 };
    return { sx: 0.42, sy: 0.44, sw: 0.56, sh: 0.53 };
  }
  if (charId === 'PR-019' && formMode !== 'FINAL') {
    if (part === 'FACE') return { sx: 0.22, sy: 0.04, sw: 0.54, sh: 0.38 };
    if (part === 'BELT') return { sx: 0.22, sy: 0.49, sw: 0.50, sh: 0.24 };
    return { sx: 0.44, sy: 0.46, sw: 0.54, sh: 0.52 };
  }
  if (charId === 'PR-005' && formMode !== 'FINAL') {
    if (part === 'FACE') return { sx: 0.24, sy: 0.05, sw: 0.50, sh: 0.37 };
    if (part === 'BELT') return { sx: 0.25, sy: 0.48, sw: 0.48, sh: 0.24 };
    return { sx: 0.36, sy: 0.42, sw: 0.58, sh: 0.55 };
  }
  // Generic Rider sprites (PR-001 .. PR-019 FINAL, Reiwa, Mythic)
  if (part === 'FACE') return { sx: 0.26, sy: 0.05, sw: 0.48, sh: 0.38 };
  if (part === 'BELT') return { sx: 0.29, sy: 0.49, sw: 0.42, sh: 0.25 };
  return { sx: 0.38, sy: 0.42, sw: 0.58, sh: 0.55 };
}

function drawCroppedCharacter(
  ctx: CanvasRenderingContext2D,
  offscreen: HTMLCanvasElement,
  srcSize: number,
  crop: CropRect,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX = false
) {
  const sx = Math.round(srcSize * crop.sx);
  const sy = Math.round(srcSize * crop.sy);
  const sw = Math.round(srcSize * crop.sw);
  const sh = Math.round(srcSize * crop.sh);
  const scale = Math.min(dw / sw, dh / sh);
  const rw = Math.round(sw * scale);
  const rh = Math.round(sh * scale);
  const rx = Math.round(dx + (dw - rw) / 2);
  const ry = Math.round(dy + (dh - rh) / 2);

  ctx.save();
  if (flipX) {
    ctx.translate(rx + rw, ry);
    ctx.scale(-1, 1);
    ctx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, rw, rh);
  } else {
    ctx.drawImage(offscreen, sx, sy, sw, sh, rx, ry, rw, rh);
  }
  ctx.restore();
}

interface RiderCinemaPanelCanvasProps {
  character: CharacterDefinition;
  formMode?: RiderFormMode;
  customImageUrl?: string;
  variant: 'FACE' | 'BELT_FOOT';
  accentPrimary: string;
  accentSecondary: string;
  isMuteki?: boolean;
  flipLayout?: boolean;
  className?: string;
}

/**
 * Full-bleed crisp pixel-art panel renderer for the diagonal Tokusatsu Cut-In:
 * - variant="FACE": dramatic close-up portrait of the Rider's helmet, visor, and shoulders
 * - variant="BELT_FOOT": Rider Driver belt on the inner side channeling energy into an animated kicking foot with pixel sparks
 */
export const RiderCinemaPanelCanvas: React.FC<RiderCinemaPanelCanvasProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  variant,
  accentPrimary,
  accentSecondary,
  isMuteki = false,
  flipLayout = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasW = variant === 'FACE' ? 320 : 460;
  const canvasH = variant === 'FACE' ? 240 : 240;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const srcSize = 240;
    const idleOff = document.createElement('canvas');
    idleOff.width = srcSize;
    idleOff.height = srcSize;
    const idleCtx = idleOff.getContext('2d');

    const kickOff = document.createElement('canvas');
    kickOff.width = srcSize;
    kickOff.height = srcSize;
    const kickCtx = kickOff.getContext('2d');

    if (!idleCtx || !kickCtx) return;

    const formDef = formMode === 'FINAL' ? getRiderFormDef(character.id) : null;
    const effAura = formDef ? formDef.paletteOverride.aura : character.palette.aura;
    const effTrim = formDef ? formDef.paletteOverride.trim : character.palette.trim;

    const faceCrop = getZoomCropRect(character.id, formMode, 'FACE');
    const beltCrop = getZoomCropRect(character.id, formMode, 'BELT');
    const footCrop = getZoomCropRect(character.id, formMode, 'FOOT');

    let customImg: HTMLImageElement | null = null;
    if (customImageUrl) {
      customImg = new Image();
      customImg.crossOrigin = 'anonymous';
      customImg.src = customImageUrl;
    }

    let frame = 0;

    const drawFaceBackdropAndFx = (f: number) => {
      const p = 5;
      // Angled retro pixel speed streaks behind Rider head
      const lineColors = [accentPrimary, accentSecondary, '#FFFFFF'];
      for (let i = 0; i < 7; i++) {
        const ly = 18 + i * 32;
        const lx = ((f * 26 + i * 41) % 140) - 20;
        ctx.fillStyle = lineColors[i % lineColors.length];
        ctx.globalAlpha = 0.28;
        ctx.fillRect(lx, ly, 150 + (i % 3) * 45, p);
      }
      ctx.globalAlpha = 1;
    };

    const drawFaceOverlayFx = (f: number) => {
      const p = 5;
      // Animated visor pixel flash sweep
      const sweepX = 48 + (f % 4) * 52;
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = isMuteki ? '#FEF08A' : '#FFFFFF';
      ctx.fillRect(sweepX, 24, p * 3, canvasH - 48);
      ctx.restore();

      // Hyper Muteki rainbow visor shimmer & golden crown sparkles
      if (isMuteki) {
        const colors = ['#FDE047', '#EC4899', '#38BDF8', '#4ADE80', '#FFFFFF'];
        const sparkPts = [
          [76, 54],
          [228, 62],
          [112, 134],
          [246, 128],
          [168, 36],
        ];
        sparkPts.forEach(([sx, sy], idx) => {
          const step = (f + idx) % 4;
          if (step === 3) return;
          const col = colors[(idx + f) % colors.length];
          ctx.fillStyle = col;
          ctx.fillRect(sx - p, sy, p * 3, p);
          ctx.fillRect(sx, sy - p, p, p * 3);
        });
      }
    };

    const drawBeltAndFootFx = (f: number) => {
      const p = 5;
      const beltCx = flipLayout ? 355 : 105;
      const beltCy = 128;
      const footCx = flipLayout ? 148 : 316;
      const footCy = 124;

      // Pixel energy conduit linking Belt -> Kicking Foot
      const dir = flipLayout ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        const prog = ((f * 0.25 + i / 6) % 1);
        const ex = Math.round(beltCx + dir * (58 + prog * 135));
        const ey = Math.round(beltCy + ((i % 2 === 0 ? -1 : 1) * 8) - prog * 6);
        ctx.fillStyle = i % 2 === 0 ? accentSecondary : '#FFFFFF';
        ctx.fillRect(ex - p, ey - p / 2, p * 3, p);
      }

      // Stepped pixel driver ring around belt
      const ringR = 46 + (f % 4) * 5;
      for (let deg = 0; deg < 360; deg += 24) {
        const rad = ((deg + f * 18) * Math.PI) / 180;
        const rx = Math.round((beltCx + Math.cos(rad) * ringR) / p) * p;
        const ry = Math.round((beltCy + Math.sin(rad) * ringR) / p) * p;
        ctx.fillStyle = deg % 48 === 0 ? '#FFFFFF' : accentPrimary;
        ctx.fillRect(rx, ry, p, p);
      }

      // Blazing pixel flame streaks around kicking foot
      const shift = (f % 4) * 10;
      const streakColors = isMuteki
        ? ['#FDE047', '#EC4899', '#38BDF8', '#4ADE80']
        : [accentPrimary, accentSecondary, '#FDE047', '#FFFFFF'];

      for (let i = 0; i < 6; i++) {
        const sy = footCy - 56 + i * 22;
        const sw = 48 + ((i + f) % 3) * 24;
        const sx = flipLayout
          ? footCx + 42 - shift - i * 4
          : footCx - 42 - sw + shift + i * 4;
        ctx.fillStyle = streakColors[(i + f) % streakColors.length];
        ctx.fillRect(Math.round(sx / p) * p, Math.round(sy / p) * p, Math.round(sw / p) * p, p * 2);
      }

      // Crisp pixel explosion bursts shooting off the boot sole
      const bootTipX = flipLayout ? footCx - 38 : footCx + 38;
      const bootTipY = footCy + 26;
      const sparks = [
        [24, -36],
        [44, -8],
        [30, 28],
        [-24, 34],
        [-38, -18],
        [10, -48],
      ];
      sparks.forEach(([dx, dy], idx) => {
        const step = (f + idx) % 3;
        const px = Math.round((bootTipX + (flipLayout ? -dx : dx) + step * Math.sign(dx || 1) * 6) / p) * p;
        const py = Math.round((bootTipY + dy + step * Math.sign(dy || 1) * 5) / p) * p;
        ctx.fillStyle = idx % 3 === 0 ? '#FFFFFF' : idx % 2 === 0 ? accentPrimary : effTrim || accentSecondary;
        ctx.fillRect(px, py, p * 2, p * 2);
      });

      // Hyper Muteki iconic 3x3 rainbow critical-sparking sole grid!
      if (isMuteki) {
        const gridColors = [
          '#EF4444', '#F97316', '#FACC15',
          '#4ADE80', '#38BDF8', '#EC4899',
          '#A855F7', '#FDE047', '#FFFFFF',
        ];
        const gx0 = Math.round((bootTipX - 24) / p) * p;
        const gy0 = Math.round((bootTipY - 22) / p) * p;
        // Dark border block
        ctx.fillStyle = '#090A0F';
        ctx.fillRect(gx0 - p, gy0 - p, p * 11, p * 11);
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3; col++) {
            const idx = (row * 3 + col + f) % gridColors.length;
            ctx.fillStyle = gridColors[idx];
            ctx.fillRect(gx0 + col * p * 3 + 1, gy0 + row * p * 3 + 1, p * 3 - 2, p * 3 - 2);
          }
        }
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, canvasW, canvasH);
      const smooth = character.id === 'PR-L01' || Boolean(customImageUrl);
      ctx.imageSmoothingEnabled = smooth;

      if (variant === 'FACE') {
        drawFaceBackdropAndFx(frame);

        if (customImg && customImg.complete && customImg.naturalWidth > 0) {
          const iw = customImg.naturalWidth;
          const ih = customImg.naturalHeight;
          ctx.drawImage(
            customImg,
            iw * 0.18,
            ih * 0.03,
            iw * 0.64,
            ih * 0.44,
            24,
            8,
            canvasW - 48,
            canvasH - 12
          );
          drawFaceOverlayFx(frame);
          return;
        }

        drawCharacterPixelFrame(idleCtx, character, 'FULL_BODY', 'IDLE', frame, srcSize, srcSize, formMode);
        drawCroppedCharacter(
          ctx,
          idleOff,
          srcSize,
          faceCrop,
          16,
          4,
          canvasW - 32,
          canvasH - 6,
          flipLayout
        );
        drawFaceOverlayFx(frame);
        return;
      }

      // variant === 'BELT_FOOT' (Dedicated Large Rider Driver Belt Close-Up)
      const beltCx = Math.round(canvasW / 2);
      const beltCy = Math.round(canvasH / 2);

      const drawSingleBeltFx = (f: number) => {
        const p = 5;
        const pulseR = 52 + (f % 4) * 8;
        const rainbow = ['#EF4444', '#F97316', '#FACC15', '#4ADE80', '#2DD4BF', '#38BDF8', '#A855F7'];
        ctx.save();
        for (let deg = 0; deg < 360; deg += 24) {
          const rad = ((deg + f * 16) * Math.PI) / 180;
          const rx = Math.round((beltCx + Math.cos(rad) * pulseR) / p) * p;
          const ry = Math.round((beltCy + Math.sin(rad) * pulseR) / p) * p;
          ctx.fillStyle =
            character.id === 'PR-L01'
              ? rainbow[(Math.floor(deg / 24) + f) % rainbow.length]
              : deg % 48 === 0
                ? '#FFFFFF'
                : accentPrimary;
          ctx.fillRect(rx, ry, p * 1.5, p * 1.5);
        }
        ctx.restore();

        // Radiating pixel spark bursts around belt center
        const sparkAngles = [0, 45, 90, 135, 180, 225, 270, 315];
        sparkAngles.forEach((deg, idx) => {
          const step = (f + idx) % 3;
          const rad = (deg * Math.PI) / 180;
          const dist = 38 + step * 10;
          const sx = Math.round((beltCx + Math.cos(rad) * dist) / p) * p;
          const sy = Math.round((beltCy + Math.sin(rad) * dist) / p) * p;
          ctx.fillStyle =
            character.id === 'PR-L01'
              ? rainbow[(idx + f) % rainbow.length]
              : idx % 2 === 0
                ? accentSecondary
                : '#FFFFFF';
          ctx.fillRect(sx, sy, p * 1.5, p * 1.5);
        });
      };

      if (customImg && customImg.complete && customImg.naturalWidth > 0) {
        const iw = customImg.naturalWidth;
        const ih = customImg.naturalHeight;
        ctx.drawImage(
          customImg,
          iw * 0.22,
          ih * 0.38,
          iw * 0.56,
          ih * 0.32,
          Math.round(canvasW / 2 - 140),
          20,
          280,
          canvasH - 40
        );
        drawSingleBeltFx(frame);
        return;
      }

      drawCharacterPixelFrame(idleCtx, character, 'FULL_BODY', 'IDLE', frame, srcSize, srcSize, formMode);
      drawCroppedCharacter(
        ctx,
        idleOff,
        srcSize,
        beltCrop,
        Math.round(canvasW / 2 - 130),
        16,
        260,
        canvasH - 32,
        false
      );
      drawSingleBeltFx(frame);
    };

    render();
    const interval = window.setInterval(() => {
      frame = (frame + 1) % 4;
      render();
    }, 90);

    return () => window.clearInterval(interval);
  }, [character, formMode, customImageUrl, variant, accentPrimary, accentSecondary, isMuteki, flipLayout, canvasW, canvasH]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasW}
      height={canvasH}
      className={`pixelated w-full h-full object-contain select-none ${className}`}
    />
  );
};

interface RiderZoomPartCanvasProps {
  character: CharacterDefinition;
  formMode?: RiderFormMode;
  customImageUrl?: string;
  part: 'FACE' | 'BELT' | 'FOOT';
  accentPrimary: string;
  accentSecondary: string;
  className?: string;
}

export const RiderZoomPartCanvas: React.FC<RiderZoomPartCanvasProps> = ({
  character,
  formMode = 'BASE',
  customImageUrl,
  part,
  accentPrimary,
  accentSecondary,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const outSize = 180;
    const srcSize = 240;
    const offscreen = document.createElement('canvas');
    offscreen.width = srcSize;
    offscreen.height = srcSize;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;

    const formDef = formMode === 'FINAL' ? getRiderFormDef(character.id) : null;
    const effTrim = formDef ? formDef.paletteOverride.trim : character.palette.trim;
    const crop = getZoomCropRect(character.id, formMode, part);

    let customImg: HTMLImageElement | null = null;
    if (customImageUrl) {
      customImg = new Image();
      customImg.crossOrigin = 'anonymous';
      customImg.src = customImageUrl;
    }

    let frame = 0;

    const drawBeltOrFootFx = (f: number) => {
      const p = 5;
      if (part === 'BELT') {
        const pulseR = 32 + (f % 4) * 6;
        ctx.save();
        for (let deg = 0; deg < 360; deg += 30) {
          const rad = ((deg + f * 18) * Math.PI) / 180;
          const rx = Math.round((outSize / 2 + Math.cos(rad) * pulseR) / p) * p;
          const ry = Math.round((outSize / 2 + Math.sin(rad) * pulseR) / p) * p;
          ctx.fillStyle = deg % 60 === 0 ? accentSecondary : accentPrimary;
          ctx.fillRect(rx, ry, p, p);
        }
        ctx.restore();
      } else if (part === 'FOOT') {
        ctx.save();
        const bootX = Math.round(outSize * 0.56);
        const bootY = Math.round(outSize * 0.6);
        const shift = (f % 4) * 8;

        ctx.fillStyle = accentSecondary;
        ctx.fillRect(bootX - 44 - shift, bootY - 12, 42 + shift, p * 2);
        ctx.fillStyle = accentPrimary;
        ctx.fillRect(bootX - 24 - shift * 0.5, bootY - 4, 44 + shift * 0.5, p * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(bootX - 10, bootY - 2, 20, p);

        const kickSparks = [
          [16, -24],
          [28, -4],
          [18, 18],
          [-18, 22],
          [-26, -12],
          [6, -32],
        ];
        kickSparks.forEach(([dx, dy], idx) => {
          const step = (f + idx) % 3;
          ctx.fillStyle = idx % 3 === 0 ? '#FFFFFF' : idx % 3 === 1 ? accentPrimary : effTrim || accentSecondary;
          ctx.fillRect(
            Math.round((bootX + dx + step * Math.sign(dx || 1) * 4) / p) * p,
            Math.round((bootY + dy + step * Math.sign(dy || 1) * 4) / p) * p,
            p,
            p
          );
        });
        ctx.restore();
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, outSize, outSize);
      ctx.imageSmoothingEnabled =
        character.id === 'PR-L01' ||
        Boolean(customImageUrl);

      if (customImg && customImg.complete && customImg.naturalWidth > 0) {
        const iw = customImg.naturalWidth;
        const ih = customImg.naturalHeight;
        const cRect =
          part === 'FACE'
            ? { sx: 0.22, sy: 0.04, sw: 0.56, sh: 0.4 }
            : part === 'BELT'
              ? { sx: 0.24, sy: 0.4, sw: 0.52, sh: 0.28 }
              : { sx: 0.24, sy: 0.6, sw: 0.56, sh: 0.38 };
        ctx.drawImage(
          customImg,
          iw * cRect.sx,
          ih * cRect.sy,
          iw * cRect.sw,
          ih * cRect.sh,
          8,
          8,
          outSize - 16,
          outSize - 16
        );
        drawBeltOrFootFx(frame);
        return;
      }

      const mode = part === 'FOOT' ? 'BATTLE' : 'FULL_BODY';
      const anim = part === 'FOOT' ? 'FINISHER' : 'IDLE';
      drawCharacterPixelFrame(offCtx, character, mode, anim, frame, srcSize, srcSize, formMode);
      drawCroppedCharacter(ctx, offscreen, srcSize, crop, 6, 6, outSize - 12, outSize - 12);
      drawBeltOrFootFx(frame);
    };

    render();
    const fps = part === 'FOOT' ? 11 : 7;
    const interval = window.setInterval(() => {
      frame = (frame + 1) % 4;
      render();
    }, Math.round(1000 / fps));

    return () => window.clearInterval(interval);
  }, [character, formMode, customImageUrl, part, accentPrimary, accentSecondary]);

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={180}
      className={`pixelated w-full h-full object-contain select-none ${className}`}
    />
  );
};

const PIXEL_DEBRIS = [
  { id: 'px-0', dx: '-96px', dy: '-80px', size: 10, delay: '0ms', color: '#FFFFFF' },
  { id: 'px-1', dx: '92px', dy: '-84px', size: 10, delay: '35ms', color: '#FDE047' },
  { id: 'px-2', dx: '-112px', dy: '16px', size: 12, delay: '65ms', color: '#FB923C' },
  { id: 'px-3', dx: '112px', dy: '24px', size: 12, delay: '25ms', color: '#EF4444' },
  { id: 'px-4', dx: '-68px', dy: '88px', size: 10, delay: '85ms', color: '#FACC15' },
  { id: 'px-5', dx: '76px', dy: '92px', size: 10, delay: '55ms', color: '#FFFFFF' },
  { id: 'px-6', dx: '0px', dy: '-108px', size: 12, delay: '15ms', color: '#FDE047' },
  { id: 'px-7', dx: '-48px', dy: '-104px', size: 8, delay: '105ms', color: '#EC4899' },
  { id: 'px-8', dx: '56px', dy: '-100px', size: 8, delay: '125ms', color: '#38BDF8' },
  { id: 'px-9', dx: '-90px', dy: '58px', size: 8, delay: '135ms', color: '#F97316' },
  { id: 'px-10', dx: '96px', dy: '-44px', size: 10, delay: '95ms', color: '#FACC15' },
  { id: 'px-11', dx: '14px', dy: '98px', size: 8, delay: '115ms', color: '#EF4444' },
];

interface PixelExplosionEffectProps {
  accentPrimary: string;
  accentSecondary: string;
  isMuteki?: boolean;
  isZeztz?: boolean;
  compact?: boolean;
  hideLabel?: boolean;
}

/**
 * True 48x48 virtual pixel-grid 8-bit/16-bit arcade explosion renderer (zero blur, crisp stepped pixel fireballs & smoke)
 */
export const PixelExplosionEffect: React.FC<PixelExplosionEffectProps> = ({
  accentPrimary,
  accentSecondary,
  isMuteki = false,
  isZeztz = false,
  compact = false,
  hideLabel = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const GRID = 48;
    const P = 5; // 48 * 5 = 240px native canvas
    ctx.imageSmoothingEnabled = false;

    const pal = isZeztz
      ? {
          outline: '#450A0A',
          smoke: '#334155',
          outer: '#EF4444',
          mid: '#FB923C',
          inner: '#FEF08A',
          core: '#FFFFFF',
          accent: '#2DD4BF',
        }
      : isMuteki
        ? {
            outline: '#4C1D95',
            smoke: '#64748B',
            outer: '#EC4899',
            mid: '#FACC15',
            inner: '#FEF08A',
            core: '#FFFFFF',
            accent: '#38BDF8',
          }
        : {
            outline: '#431407',
            smoke: '#475569',
            outer: '#EF4444',
            mid: '#F97316',
            inner: '#FDE047',
            core: '#FFFFFF',
            accent: accentSecondary,
          };

    const setPx = (gx: number, gy: number, color: string) => {
      if (gx < 0 || gx >= GRID || gy < 0 || gy >= GRID) return;
      ctx.fillStyle = color;
      ctx.fillRect(gx * P, gy * P, P, P);
    };

    const drawPixelBlob = (cx: number, cy: number, r: number, mode: 'FIRE' | 'SMOKE') => {
      if (r <= 0.5) return;
      const rSq = r * r;
      const rOutSq = (r + 1.15) * (r + 1.15);
      const rMidSq = Math.max(0, (r - 1.5) * (r - 1.5));
      const rInSq = Math.max(0, (r - 3.2) * (r - 3.2));
      const rCoreSq = Math.max(0, (r - 5.0) * (r - 5.0));

      const minY = Math.floor(cy - r - 2);
      const maxY = Math.ceil(cy + r + 2);
      const minX = Math.floor(cx - r - 2);
      const maxX = Math.ceil(cx + r + 2);

      for (let gy = minY; gy <= maxY; gy++) {
        for (let gx = minX; gx <= maxX; gx++) {
          const dx = gx - cx;
          const dy = gy - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 > rOutSq) continue;

          if (mode === 'SMOKE') {
            if (d2 > rSq) {
              if ((gx + gy) % 2 === 0) setPx(gx, gy, pal.outline);
            } else if (d2 > rMidSq) {
              setPx(gx, gy, pal.smoke);
            } else {
              setPx(gx, gy, (gx + gy) % 3 === 0 ? pal.outer : pal.smoke);
            }
          } else {
            if (d2 > rSq) {
              setPx(gx, gy, pal.outline);
            } else if (d2 > rMidSq) {
              setPx(gx, gy, pal.outer);
            } else if (d2 > rInSq) {
              setPx(gx, gy, pal.mid);
            } else if (d2 > rCoreSq) {
              setPx(gx, gy, pal.inner);
            } else {
              setPx(gx, gy, pal.core);
            }
          }
        }
      }
    };

    const drawCrossSpark = (cx: number, cy: number, arm: number, color: string) => {
      setPx(cx, cy, '#FFFFFF');
      for (let i = 1; i <= arm; i++) {
        setPx(cx + i, cy, color);
        setPx(cx - i, cy, color);
        setPx(cx, cy + i, color);
        setPx(cx, cy - i, color);
      }
    };

    const drawPixelRing = (cx: number, cy: number, radius: number, color: string) => {
      for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
          const dist = Math.hypot(gx - cx, gy - cy);
          if (Math.abs(dist - radius) <= 0.8 && (gx + gy) % 2 === 0) {
            setPx(gx, gy, color);
          }
        }
      }
    };

    let f = 0;
    const renderFrame = () => {
      ctx.clearRect(0, 0, GRID * P, GRID * P);
      const t = f % 10;

      if (t <= 1) {
        drawCrossSpark(24, 24, t === 0 ? 15 : 20, pal.inner);
        for (let d = -12; d <= 12; d++) {
          setPx(24 + d, 24 + d, pal.core);
          setPx(24 + d, 24 - d, pal.core);
        }
        drawPixelBlob(24, 24, t === 0 ? 5 : 8, 'FIRE');
        drawPixelRing(24, 24, t === 0 ? 9 : 13, pal.accent);
      } else if (t <= 5) {
        const mainR = 6 + (t - 1) * 2.1;
        const subR = 3.5 + (t - 1) * 1.4;
        drawPixelRing(24, 24, 12 + t * 2.2, t % 2 === 0 ? '#FFFFFF' : pal.accent);
        drawPixelBlob(16 - (t - 2), 16 - (t - 2), subR, 'FIRE');
        drawPixelBlob(33 + (t - 2), 18 - (t - 2), subR * 0.9, 'FIRE');
        drawPixelBlob(15 - (t - 2), 32 + (t - 2), subR * 0.85, 'FIRE');
        drawPixelBlob(32 + (t - 2), 31 + (t - 2), subR, 'FIRE');
        drawPixelBlob(24, 24, mainR, 'FIRE');

        drawCrossSpark(8, 10, 2, pal.inner);
        drawCrossSpark(39, 9, 2, '#FFFFFF');
        drawCrossSpark(9, 38, 2, pal.accent);
        drawCrossSpark(38, 39, 2, pal.inner);
      } else if (t <= 8) {
        const spread = (t - 4) * 3;
        drawPixelBlob(24 - spread, 20 - spread * 0.6, 5.2, 'SMOKE');
        drawPixelBlob(24 + spread, 21 - spread * 0.5, 4.8, 'SMOKE');
        drawPixelBlob(24 - spread * 0.8, 28 + spread * 0.6, 4.6, 'SMOKE');
        drawPixelBlob(24 + spread * 0.9, 27 + spread * 0.7, 5.0, 'SMOKE');
        drawPixelBlob(24, 24, Math.max(3, 9 - (t - 5) * 2), 'FIRE');

        drawCrossSpark(24 - spread - 3, 24 - spread - 2, 2, pal.inner);
        drawCrossSpark(24 + spread + 3, 24 - spread - 1, 2, pal.accent);
        drawCrossSpark(24 - spread - 2, 24 + spread + 3, 2, '#FFFFFF');
        drawCrossSpark(24 + spread + 2, 24 + spread + 2, 2, pal.inner);
      } else {
        drawPixelBlob(14, 15, 3.2, 'SMOKE');
        drawPixelBlob(34, 16, 3.0, 'SMOKE');
        drawPixelBlob(15, 33, 3.0, 'SMOKE');
        drawPixelBlob(33, 33, 3.2, 'SMOKE');
        drawCrossSpark(24, 24, 3, pal.inner);
        drawCrossSpark(10, 24, 2, pal.accent);
        drawCrossSpark(38, 24, 2, '#FFFFFF');
        drawCrossSpark(24, 10, 2, pal.inner);
      }

      const radial = (t + 1) * 2.1;
      const dirs = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [0, -1.2],
        [0, 1.2],
        [-1.2, 0],
        [1.2, 0],
      ];
      dirs.forEach(([vx, vy], i) => {
        const px = Math.round(24 + vx * radial);
        const py = Math.round(24 + vy * radial);
        const col = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? pal.inner : pal.outer;
        setPx(px, py, col);
        setPx(px + 1, py, col);
        setPx(px, py + 1, col);
      });

      f += 1;
    };

    renderFrame();
    const timer = window.setInterval(renderFrame, 75);
    return () => window.clearInterval(timer);
  }, [accentPrimary, accentSecondary, isMuteki, isZeztz]);

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-30 overflow-visible">
      {/* Crisp 48x48 Retro Pixel Explosion Canvas */}
      <canvas
        ref={canvasRef}
        width={240}
        height={240}
        className={`pixelated relative object-contain drop-shadow-[4px_4px_0_#090A0F] ${
          compact ? 'w-32 h-32 sm:w-44 sm:h-44' : 'w-56 h-56 sm:w-80 sm:h-80'
        }`}
      />

      {/* Stepped Square Pixel Shrapnel Blocks (No Blur, Pure Pixel Squares) */}
      {PIXEL_DEBRIS.map((sp) => (
        <span
          key={sp.id}
          className="absolute animate-ult-debris border border-[#090A0F]"
          style={
            {
              width: `${compact ? Math.max(6, sp.size - 2) : sp.size}px`,
              height: `${compact ? Math.max(6, sp.size - 2) : sp.size}px`,
              backgroundColor: sp.color,
              animationDelay: sp.delay,
              '--dx': sp.dx,
              '--dy': sp.dy,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Post-Hit 8-Bit BOOM! Callout */}
      {!hideLabel && (
        <div
          className={`absolute ${
            compact ? '-top-3 sm:-top-5 px-2 sm:px-3 py-0.5 text-xs sm:text-base' : '-top-6 sm:-top-10 px-3 sm:px-5 py-1 text-lg sm:text-3xl'
          } bg-gradient-to-r from-amber-400 via-orange-500 to-rose-600 border-2 border-white font-black italic text-white tracking-wider shadow-[4px_4px_0_#090A0F] animate-ult-hit-pop landscape-cutscene-pop`}
          style={{
            fontFamily: 'var(--font-display)',
            textShadow: '2px 2px 0 #090A0F',
          }}
        >
          {isMuteki ? 'MUTEKI BLAST!!' : isZeztz ? 'VANISH BOOM!!' : 'CRITICAL BOOM!!'}
        </div>
      )}
    </div>
  );
};

interface ZeztzFootIgnitionCanvasProps {
  stage: 1 | 2 | 3;
  beltStage?: 'PRESS' | 'SLIDE' | 'IMPACT_RAINBOW';
  pressCount?: 1 | 2 | 3;
  isOverVanish?: boolean;
  className?: string;
}

/**
 * 3-stage stepped pixel-art chest-belt + right-leg & boot energy ignition overlay for Kamen Rider Zeztz:
 * - Draws graduated & rainbow LED lights directly on Zeztz's chest driver & diagonal strap
 * - Stage 1: Charge (boot sparks) -> Stage 2: Ignition (leg lightning veins + flame burst) -> Stage 3: Overdrive (blazing aura)
 */
export const ZeztzFootIgnitionCanvas: React.FC<ZeztzFootIgnitionCanvasProps> = ({
  stage,
  beltStage = 'PRESS',
  pressCount = 1,
  isOverVanish = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const GRID = 88;
    const P = 2; // 88 * 2 = 176px native canvas aligned 1:1 to PixelSprite box
    ctx.imageSmoothingEnabled = false;

    const plot = (gx: number, gy: number, w = 1, h = 1, color: string) => {
      if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(gx) * P, Math.round(gy) * P, Math.max(1, Math.round(w)) * P, Math.max(1, Math.round(h)) * P);
    };

    const drawPixelRay = (x0: number, y0: number, x1: number, y1: number, thickness: number, color: string) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = Math.round(x0 + (x1 - x0) * t);
        const y = Math.round(y0 + (y1 - y0) * t);
        const sz = Math.max(1, Math.round(thickness * (1 - t * 0.55)));
        plot(x - Math.floor(sz / 2), y - Math.floor(sz / 2), sz, sz, color);
      }
    };

    const drawLightningBolt = (
      pts: Array<[number, number]>,
      outerColor: string,
      innerColor: string,
      coreColor?: string
    ) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        drawPixelRay(ax, ay, bx, by, 2, outerColor);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        drawPixelRay(ax, ay, bx, by, 1, innerColor);
      }
      if (coreColor && pts.length > 0) {
        pts.forEach(([x, y], idx) => {
          if (idx % 2 === 0) plot(x, y, 1, 1, coreColor);
        });
      }
    };

    // Anchored directly to Zeztz's front (viewer's-left) boot, and chest driver in zeztz_prep.png
    const bx = 22;
    const by = 75;
    const beltCx = 40;
    const beltCy = 45;

    let frame = 0;

    const drawModelChestBeltLight = (f: number) => {
      const rainbow = ['#EF4444', '#F97316', '#FACC15', '#4ADE80', '#2DD4BF', '#38BDF8', '#A855F7'];
      // Diagonal sash pixels from right shoulder (46,40) -> core (40,45) -> left hip (34,50)
      const sashPts: Array<[number, number]> = [
        [46, 40],
        [45, 41],
        [43, 42],
        [42, 43],
        [39, 46],
        [37, 47],
        [36, 48],
        [34, 49],
      ];

      ctx.save();
      if (beltStage === 'IMPACT_RAINBOW') {
        // Full rainbow spectrum running diagonally across Zeztz's chest belt sash & core!
        ctx.globalAlpha = 0.92;
        sashPts.forEach(([sx, sy], idx) => {
          const col = rainbow[(idx + f) % rainbow.length];
          plot(sx, sy, 2, 2, col);
        });

        // Rotating rainbow halo around the chest driver chamber
        const ringPts: Array<[number, number]> = [
          [beltCx - 3, beltCy - 2],
          [beltCx - 1, beltCy - 3],
          [beltCx + 2, beltCy - 3],
          [beltCx + 3, beltCy - 1],
          [beltCx + 3, beltCy + 2],
          [beltCx + 1, beltCy + 3],
          [beltCx - 2, beltCy + 3],
          [beltCx - 3, beltCy + 1],
        ];
        ringPts.forEach(([rx, ry], idx) => {
          plot(rx, ry, 2, 2, rainbow[(idx + f * 2) % rainbow.length]);
        });

        // Dazzling white-teal chest core flash
        plot(beltCx - 1, beltCy - 1, 3, 3, f % 2 === 0 ? '#FFFFFF' : '#FEF08A');
        plot(beltCx, beltCy, 2, 2, f % 2 === 0 ? '#2DD4BF' : '#FFFFFF');

        // Radiating rainbow chest sparks
        const burstOffsets: Array<[number, number]> = [
          [-5, -4],
          [5, -4],
          [-6, 4],
          [6, 3],
        ];
        burstOffsets.forEach(([dx, dy], idx) => {
          const step = (f + idx) % 2;
          plot(beltCx + dx + (dx < 0 ? -step : step), beltCy + dy, 1, 1, rainbow[(idx * 2 + f) % rainbow.length]);
        });
      } else if (beltStage === 'SLIDE') {
        // Cyan/white capsem slide sweep across the chest sash
        const slideIdx = f % sashPts.length;
        sashPts.forEach(([sx, sy], idx) => {
          const near = Math.abs(idx - slideIdx) <= 1;
          plot(sx, sy, near ? 2 : 1, near ? 2 : 1, near ? '#FFFFFF' : '#2DD4BF');
        });
        plot(beltCx - 2, beltCy - 2, 5, 5, f % 2 === 0 ? '#2DD4BF' : '#FEF08A');
        plot(beltCx - 1, beltCy - 1, 3, 3, '#FFFFFF');
      } else {
        // 3-step graduated press glow on Zeztz's chest belt
        const tierCol = pressCount === 3 ? '#FACC15' : pressCount === 2 ? '#F97316' : '#EF4444';
        const litCount = pressCount === 3 ? sashPts.length : pressCount === 2 ? 5 : 3;
        ctx.globalAlpha = pressCount === 3 ? 0.92 : pressCount === 2 ? 0.8 : 0.68;
        sashPts.slice(0, litCount).forEach(([sx, sy], idx) => {
          plot(sx, sy, 1, 1, idx % 2 === 0 ? tierCol : '#FEF08A');
        });
        // Glowing circular driver core
        const rPulse = f % 2 === 0 ? 1 : 0;
        if (pressCount >= 2) {
          plot(beltCx - 2 - rPulse, beltCy - 2, 5 + rPulse, 5, tierCol);
        } else {
          plot(beltCx - 1, beltCy - 1, 3, 3, tierCol);
        }
        plot(beltCx - 1, beltCy - 1, 2, 2, pressCount === 3 ? '#FFFFFF' : '#FEF08A');
      }
      ctx.restore();
    };

    const render = () => {
      ctx.clearRect(0, 0, GRID * P, GRID * P);
      const flick = frame % 4;
      const alt = frame % 2;

      const tipAccent = isOverVanish ? '#2DD4BF' : '#FEF08A';
      const deepFlame = isOverVanish ? '#E11D48' : '#DC2626';
      const midFlame = '#F97316';
      const hotCore = '#FEF08A';

      drawModelChestBeltLight(frame);

      // STAGE 1: CHARGING STANCE (Boot Sparks + Sole Ground Glow)
      if (stage === 1) {
        // Golden rim glow hugging the front red boot
        plot(bx - 5, by + 2, 10, 1, '#F97316');
        plot(bx - 3, by + 1, 6, 1, '#FEF08A');
        plot(bx - 2, by + 2, 4, 1, '#FFFFFF');

        // Crisp radial boot sparks
        const sparks: Array<[number, number, number, number]> = [
          [bx - 7 - alt, by - 1, bx - 10 - alt, by - 4],
          [bx - 6, by - 4 - alt, bx - 8, by - 7 - alt],
          [bx + 4 + alt, by - 2, bx + 7 + alt, by - 5],
          [bx + 5, by + 1, bx + 9 + alt, by],
          [bx - 2, by - 5, bx - 3 + alt, by - 8],
        ];
        sparks.forEach(([x0, y0, x1, y1], idx) => {
          drawPixelRay(x0, y0, x1, y1, 1, idx % 2 === 0 ? '#FB923C' : '#FEF08A');
          plot(x1, y1, 1, 1, '#FFFFFF');
        });
        return;
      }

      // STAGE 2 & 3: IGNITION START + OVERDRIVE BURST
      const isOverdrive = stage === 3;

      // 1) Radiant jagged flame burst spikes radiating around the front boot
      const rays: Array<[number, number, number, number]> = isOverdrive
        ? [
            [bx - 3, by + 1, bx - 17 - alt, by + 1],
            [bx - 4, by, bx - 16, by - 6 - alt],
            [bx - 3, by - 1, bx - 12 - alt, by - 13],
            [bx - 1, by - 2, bx - 6, by - 18 - alt],
            [bx + 1, by - 2, bx + 5, by - 15 - alt],
            [bx + 4, by - 1, bx + 11 + alt, by - 9],
            [bx + 5, by, bx + 15 + alt, by - 2],
            [bx + 4, by + 2, bx + 13, by + 3],
            [bx - 5, by + 2, bx - 13, by + 3],
          ]
        : [
            [bx - 3, by + 1, bx - 12 - alt, by + 1],
            [bx - 4, by, bx - 11, by - 5 - alt],
            [bx - 2, by - 1, bx - 7 - alt, by - 10],
            [bx, by - 2, bx - 2, by - 12 - alt],
            [bx + 3, by - 1, bx + 7 + alt, by - 7],
            [bx + 4, by + 1, bx + 10 + alt, by],
            [bx - 4, by + 2, bx - 9, by + 3],
          ];

      rays.forEach(([x0, y0, x1, y1], idx) => {
        const wOuter = isOverdrive ? 3 : 2;
        drawPixelRay(x0, y0, x1, y1, wOuter, idx % 2 === 0 ? deepFlame : '#EF4444');
        drawPixelRay(
          x0,
          y0,
          Math.round((x0 + x1 * 2) / 3),
          Math.round((y0 + y1 * 2) / 3),
          isOverdrive ? 2 : 1,
          midFlame
        );
        drawPixelRay(x0, y0, Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), 1, hotCore);
      });

      // 2) Leg & thigh crimson/orange overdrive glow halo (Stage 3 thicker flame tongues along shin & thigh)
      if (isOverdrive) {
        const legFlames: Array<[number, number, number, number]> = [
          [24, 67, 17 - alt, 56],
          [27, 63, 21, 51 - alt],
          [31, 58, 28 + alt, 46],
          [36, 56, 39, 47 - alt],
        ];
        legFlames.forEach(([x0, y0, x1, y1], idx) => {
          drawPixelRay(x0, y0, x1, y1, 2, idx % 2 === 0 ? deepFlame : midFlame);
          drawPixelRay(x0, y0, Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), 1, hotCore);
        });
      }

      // 3) Stepped lightning veins climbing boot -> shin -> knee -> thigh (matching IMG_2706 Frames 2 & 3)
      const jitterA = flick < 2 ? -1 : 1;
      const jitterB = flick % 2 === 0 ? 1 : -1;

      const mainVein: Array<[number, number]> = [
        [bx - 1, by - 1],
        [24 + jitterA, 69],
        [26, 63],
        [29 + jitterB, 58],
        [34, 54],
        [38 + jitterA, 50],
      ];
      drawLightningBolt(mainVein, deepFlame, hotCore, '#FFFFFF');

      const sideVein: Array<[number, number]> = [
        [bx + 2, by - 1],
        [28 + jitterB, 67],
        [30, 61],
        [35 + jitterA, 57],
      ];
      drawLightningBolt(sideVein, midFlame, tipAccent, '#FFFFFF');

      // High-voltage lightning crackle branching off the leg in Stage 2/3
      const arcBranch: Array<[number, number]> = isOverdrive
        ? [
            [bx - 5, by - 3],
            [14 + jitterA, by - 10],
            [18, by - 18],
            [13 + jitterB, by - 25],
          ]
        : [
            [bx - 4, by - 2],
            [16 + jitterA, by - 8],
            [19, by - 14],
          ];
      drawLightningBolt(arcBranch, midFlame, tipAccent, '#FFFFFF');

      // 4) Blazing boot core & flying pixel embers
      plot(bx - 4, by, 8, 3, midFlame);
      plot(bx - 3, by + 1, 6, 2, hotCore);
      plot(bx - 1, by + 1, 3, 1, '#FFFFFF');

      const emberCoords: Array<[number, number, string]> = [
        [11 + alt, 66 - flick, '#FEF08A'],
        [15, 58 - alt, '#F97316'],
        [32 + alt, 64 - flick, '#FFFFFF'],
        [38, 52 - alt, tipAccent],
        [9, 72 - alt, '#EF4444'],
      ];
      emberCoords.forEach(([ex, ey, col]) => plot(ex, ey, 1, 1, col));
    };

    render();
    const timer = window.setInterval(() => {
      frame = (frame + 1) % 4;
      render();
    }, 85);

    return () => window.clearInterval(timer);
  }, [stage, beltStage, pressCount, isOverVanish]);

  return (
    <canvas
      ref={canvasRef}
      width={176}
      height={176}
      className={`pixelated absolute inset-0 w-full h-full pointer-events-none z-20 ${className}`}
    />
  );
};
