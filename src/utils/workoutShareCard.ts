import { TrophyTier, WorkoutAchievementReport } from '../engine/achievements';
import { formatWeight } from '../engine/analytics';
import { WorkoutSession } from '../types';
import { buildMobileHealthPayload } from './mobileHealth';

export interface ShareCardOptions {
  workout: WorkoutSession;
  report: WorkoutAchievementReport;
  athleteName: string;
  bodyWeightLb: number;
  unit: 'lb' | 'kg';
}

const TIER_PALETTE: Record<
  TrophyTier,
  { border: string; bg: string; badge: string; text: string }
> = {
  gold: {
    border: 'rgba(250, 204, 21, 0.55)',
    bg: 'rgba(250, 204, 21, 0.11)',
    badge: '#FACC15',
    text: '#FEF08A',
  },
  crimson: {
    border: 'rgba(244, 63, 94, 0.55)',
    bg: 'rgba(244, 63, 94, 0.12)',
    badge: '#FB7185',
    text: '#FECDD3',
  },
  emerald: {
    border: 'rgba(52, 211, 153, 0.5)',
    bg: 'rgba(52, 211, 153, 0.11)',
    badge: '#34D399',
    text: '#A7F3D0',
  },
  silver: {
    border: 'rgba(148, 163, 184, 0.45)',
    bg: 'rgba(148, 163, 184, 0.1)',
    badge: '#CBD5E1',
    text: '#E2E8F0',
  },
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTrophyVector(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 48;
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Cup body
  ctx.beginPath();
  ctx.moveTo(-14, -18);
  ctx.lineTo(14, -18);
  ctx.lineTo(11, -1);
  ctx.quadraticCurveTo(10, 9, 0, 10);
  ctx.quadraticCurveTo(-10, 9, -11, -1);
  ctx.closePath();
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.stroke();

  // Left handle
  ctx.beginPath();
  ctx.moveTo(-13, -14);
  ctx.bezierCurveTo(-24, -14, -24, 1, -11, 1);
  ctx.stroke();

  // Right handle
  ctx.beginPath();
  ctx.moveTo(13, -14);
  ctx.bezierCurveTo(24, -14, 24, 1, 11, 1);
  ctx.stroke();

  // Stem & base
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.lineTo(0, 18);
  ctx.moveTo(-10, 18);
  ctx.lineTo(10, 18);
  ctx.moveTo(-13, 22);
  ctx.lineTo(13, 22);
  ctx.stroke();

  // Star highlight inside cup
  ctx.beginPath();
  ctx.arc(0, -6, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + '…';
}

/**
 * Renders a crisp 1080×1350 (4:5 portrait) PNG trophy & workout summary card onto an HTML5 Canvas.
 */
export function renderWorkoutShareCardCanvas(opts: ShareCardOptions): HTMLCanvasElement {
  const { workout, report, athleteName, bodyWeightLb, unit } = opts;
  const W = 1080;
  const H = 1350;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const health = buildMobileHealthPayload(workout, bodyWeightLb);
  const dateLabel = new Date(workout.completedAt).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // 1. Deep Athletic Background Gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#090C14');
  bgGrad.addColorStop(0.5, '#111625');
  bgGrad.addColorStop(1, '#080A10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Ambient Gold Glow (top-center)
  const goldGlow = ctx.createRadialGradient(W / 2, 230, 20, W / 2, 230, 420);
  goldGlow.addColorStop(0, 'rgba(250, 204, 21, 0.24)');
  goldGlow.addColorStop(0.55, 'rgba(244, 63, 94, 0.09)');
  goldGlow.addColorStop(1, 'rgba(9, 12, 20, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, W, 680);

  // Ambient Crimson Glow (bottom-right)
  const crimsonGlow = ctx.createRadialGradient(W - 140, H - 140, 20, W - 140, H - 140, 400);
  crimsonGlow.addColorStop(0, 'rgba(244, 63, 94, 0.18)');
  crimsonGlow.addColorStop(1, 'rgba(9, 12, 20, 0)');
  ctx.fillStyle = crimsonGlow;
  ctx.fillRect(W - 560, H - 560, 560, 560);

  // Outer Card Border Frame
  drawRoundRect(ctx, 36, 36, W - 72, H - 72, 42);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Top Brand Row
  const padX = 82;
  // Brand pill
  drawRoundRect(ctx, padX, 76, 208, 52, 26);
  ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FITCOACH', padX + 28, 103);

  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(padX + 180, 102, 7, 0, Math.PI * 2);
  ctx.fill();

  // Date & Workout Type (top-right)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(dateLabel, W - padX, 94);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(health.workoutType, W - padX, 122);

  // 3. Centerpiece Gold Trophy Emblem + Headline
  const trophyCenterY = 235;
  // Glowing circle behind trophy
  ctx.beginPath();
  ctx.arc(W / 2, trophyCenterY, 72, 0, Math.PI * 2);
  const orbGrad = ctx.createRadialGradient(W / 2, trophyCenterY - 12, 8, W / 2, trophyCenterY, 72);
  orbGrad.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
  orbGrad.addColorStop(1, 'rgba(250, 204, 21, 0.05)');
  ctx.fillStyle = orbGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawTrophyVector(ctx, W / 2, trophyCenterY + 2, 78, '#FACC15');

  // Headline Pill
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FACC15';
  ctx.font = '800 23px system-ui, -apple-system, sans-serif';
  ctx.fillText(report.headline, W / 2, 344);

  // Workout Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(fitText(ctx, workout.title, W - padX * 2), W / 2, 404);

  // Subtitle
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${workout.exercises.length} Exercises  •  ${workout.totalSets} Working Sets  •  RPE ${workout.perceivedExertion}/10`,
    W / 2,
    452
  );

  // 4. Four Hero Metric Tiles (2×2 Grid)
  const tileY = 496;
  const tileGap = 20;
  const tileW = (W - padX * 2 - tileGap) / 2;
  const tileH = 128;

  const heaviestVal = report.heaviestLift
    ? `${formatWeight(report.heaviestLift.weightLb, unit)} ${unit}`
    : `${workout.totalReps} reps`;
  const heaviestSub = report.heaviestLift
    ? fitText(ctx, report.heaviestLift.exerciseName, tileW - 44)
    : 'Bodyweight / Timed';

  const statsTiles = [
    {
      label: 'TOTAL VOLUME',
      value: `${formatWeight(workout.totalVolume, unit).toLocaleString()} ${unit}`,
      sub: report.isVolumeRecord ? 'ALL-TIME BEST!' : `${workout.totalReps} total reps`,
      accent: '#34D399',
    },
    {
      label: 'HEAVIEST LIFT',
      value: heaviestVal,
      sub: heaviestSub,
      accent: '#FACC15',
    },
    {
      label: 'TIME SPENT',
      value: `${health.durationMin} min`,
      sub: `${workout.totalSets} sets logged`,
      accent: '#60A5FA',
    },
    {
      label: 'ACTIVE CALORIES',
      value: `~${health.activeCalories} kcal`,
      sub: `Workout #${report.totalWorkoutsCount}`,
      accent: '#FB7185',
    },
  ];

  statsTiles.forEach((tile, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = padX + col * (tileW + tileGap);
    const y = tileY + row * (tileH + tileGap);

    drawRoundRect(ctx, x, y, tileW, tileH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.label, x + 26, y + 34);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.value, x + 26, y + 76);

    ctx.fillStyle = tile.accent;
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.sub, x + 26, y + 108);
  });

  // 5. Achievements & Trophies Unlocked Section
  let curY = tileY + tileH * 2 + tileGap + 42;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FACC15';
  ctx.font = '800 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('ACHIEVEMENTS & TROPHIES UNLOCKED', padX, curY);
  curY += 24;

  const shownTrophies = report.trophies.slice(0, 3);
  for (const tr of shownTrophies) {
    const pal = TIER_PALETTE[tr.tier];
    const rowH = 82;
    drawRoundRect(ctx, padX, curY, W - padX * 2, rowH, 20);
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Mini trophy icon
    drawTrophyVector(ctx, padX + 42, curY + rowH / 2 + 2, 34, pal.badge);

    // Title + Subtitle
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(fitText(ctx, tr.title, 470), padX + 82, curY + 30);

    ctx.fillStyle = pal.text;
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(fitText(ctx, tr.subtitle, 500), padX + 82, curY + 58);

    // Metric pill on right
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.badge;
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(tr.metric, W - padX - 24, curY + rowH / 2 + 2);

    curY += rowH + 14;
  }

  // 6. Top Lifts Breakdown Strip
  const liftsStartY = Math.max(curY + 14, 1085);
  if (liftsStartY < 1210 && workout.exercises.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText('TOP LIFTS THIS SESSION', padX, liftsStartY);

    let exY = liftsStartY + 30;
    for (const ex of workout.exercises.slice(0, 3)) {
      const working = ex.sets.filter((s) => s.completed && !s.isWarmup);
      if (!working.length) continue;
      const top = working.reduce((b, c) => (c.weight >= b.weight ? c : b), working[0]);
      const rightTxt =
        top.weight > 0
          ? `${working.length} sets · Best ${formatWeight(top.weight, unit)} ${unit} × ${top.reps}`
          : top.durationSec > 0
            ? `${working.length} sets · ${top.durationSec}s`
            : `${working.length} sets · ${top.reps} reps`;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(fitText(ctx, ex.name, 460), padX, exY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px system-ui, -apple-system, sans-serif';
      ctx.fillText(rightTxt, W - padX, exY);

      exY += 32;
    }
  }

  // 7. Footer Athlete Bar
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, H - 106);
  ctx.lineTo(W - padX, H - 106);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(fitText(ctx, athleteName || 'FitCoach Athlete', 460), padX, H - 72);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 19px system-ui, -apple-system, sans-serif';
  ctx.fillText('niamathbasha.github.io/fitcoach', W - padX, H - 72);

  return canvas;
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode PNG image'));
      },
      'image/png',
      0.98
    );
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Shares the rendered achievement card as a PNG picture via native Share Sheet (iOS/Android),
 * falling back cleanly to downloading the PNG file on browsers without file-share support.
 */
export async function shareWorkoutPictureCard(
  opts: ShareCardOptions
): Promise<'shared' | 'downloaded' | 'canceled'> {
  const canvas = renderWorkoutShareCardCanvas(opts);
  const blob = await canvasToPngBlob(canvas);
  const datePart = new Date(opts.workout.completedAt).toISOString().slice(0, 10);
  const slug =
    opts.workout.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 28) || 'workout';
  const filename = `fitcoach-trophy-${datePart}-${slug}.png`;

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof File !== 'undefined' && nav.share) {
    const file = new File([blob], filename, { type: 'image/png' });
    const shareData: ShareData = {
      title: `${opts.workout.title} — FitCoach Trophy`,
      text: `${opts.report.headline} ${opts.workout.title} — ${formatWeight(opts.workout.totalVolume, opts.unit).toLocaleString()} ${opts.unit} lifted!`,
      files: [file],
    };

    if (!nav.canShare || nav.canShare({ files: [file] })) {
      try {
        await nav.share(shareData);
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'canceled';
        }
        // Fallback to download if browser rejects file share
      }
    }
  }

  downloadBlob(blob, filename);
  return 'downloaded';
}
