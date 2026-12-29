import type { AccentColor } from './types';

// Unified "Tactile Ceramic Ink" visual language tokens & canvas primitives.
export const PALETTE = {
  desk: '#E6DFD1',
  paper: '#F6F2EA',
  card: '#FDFBF7',
  tray: '#ECE6D9',
  recess: '#E2DACB',
  board: '#EFE9DC',
  boardAlt: '#E7E0D0',
  rail: '#D5CBB8',
  voidWell: '#23282E',
  wall: '#353942',
  wallHighlight: '#4A4F5B',
  ink: '#1E242B',
  inkSoft: '#4F5861',
  inkMuted: '#7C8287',
  stone: '#6B737B',
  clay: '#8F4A3D',
  sage: '#257A57',
  sageUi: '#3D8361',
  sageLight: '#49B89D',
  sageSoft: 'rgba(37, 122, 87, 0.15)',
  terra: '#D95D39',
  terraDark: '#9E3F24',
  terraSoft: 'rgba(217, 93, 57, 0.16)',
  cobalt: '#366899',
  cobaltSoft: 'rgba(54, 104, 153, 0.16)',
  ochre: '#D99B26',
  ochreSoft: 'rgba(217, 155, 38, 0.18)',
  plum: '#895B87',
  plumSoft: 'rgba(137, 91, 135, 0.16)',
  gold: '#E5A93B',
  goldSoft: 'rgba(229, 169, 59, 0.22)',
  boss: '#7A2418',
  white: '#FCFBF8',
  shadow: 'rgba(30, 36, 43, 0.15)',
  shadowStrong: 'rgba(30, 36, 43, 0.24)',
  line: 'rgba(30, 36, 43, 0.12)',
  lineStrong: 'rgba(30, 36, 43, 0.24)',

  // Convenient aliases shared across games
  player: '#257A57',
  playerLight: '#49B89D',
  playerSoft: 'rgba(37, 122, 87, 0.15)',
  coral: '#D95D39',
  coralSoft: 'rgba(217, 93, 57, 0.16)',
  slate: '#366899',
  slateSoft: 'rgba(54, 104, 153, 0.16)',
} as const;

export const ACCENT_HEX: Record<AccentColor, string> = {
  sage: PALETTE.sage,
  terra: PALETTE.terra,
  cobalt: PALETTE.cobalt,
  ochre: PALETTE.ochre,
  plum: PALETTE.plum,
  gold: PALETTE.gold,
};

export const ACCENT_DARK: Record<AccentColor, string> = {
  sage: '#164E37',
  terra: '#9E3F24',
  cobalt: '#23476A',
  ochre: '#9E6D14',
  plum: '#5C3A5B',
  gold: '#A47318',
};

export const ACCENT_SOFT: Record<AccentColor, string> = {
  sage: PALETTE.sageSoft,
  terra: PALETTE.terraSoft,
  cobalt: PALETTE.cobaltSoft,
  ochre: PALETTE.ochreSoft,
  plum: PALETTE.plumSoft,
  gold: PALETTE.goldSoft,
};

export const FONT_DISPLAY = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
export const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 2,
  shadowOffset = 0
): void {
  if (shadowOffset > 0) {
    ctx.save();
    roundedRectPath(ctx, x, y + shadowOffset, w, h, r);
    ctx.fillStyle = PALETTE.shadow;
    ctx.fill();
    ctx.restore();
  }
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawShadowCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke: string | undefined = PALETTE.ink,
  lineWidth = 2,
  shadowOffset = 3
): void {
  if (shadowOffset > 0) {
    ctx.beginPath();
    ctx.arc(x, y + shadowOffset, r, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.shadow;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawPolygon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  sides: number,
  angleOffset = -Math.PI / 2,
  fill: string = PALETTE.terra,
  stroke: string | undefined = PALETTE.ink,
  lineWidth = 2,
  shadowOffset = 3
): void {
  const trace = (cy: number) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = angleOffset + (i * Math.PI * 2) / sides;
      const px = x + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  if (shadowOffset > 0) {
    trace(y + shadowOffset);
    ctx.fillStyle = PALETTE.shadow;
    ctx.fill();
  }
  trace(y);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function drawDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke: string | undefined = PALETTE.ink,
  lineWidth = 2,
  shadowOffset = 3,
  angle = 0
): void {
  drawPolygon(ctx, x, y, r, 4, angle - Math.PI / 2, fill, stroke, lineWidth, shadowOffset);
}

export function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  points = 5,
  fill: string = PALETTE.gold,
  stroke: string | undefined = PALETTE.ink,
  lineWidth = 1.6,
  angleOffset = -Math.PI / 2
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = angleOffset + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 2.5,
  headLen = 8
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawHpDots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  activeColor: string = PALETTE.white,
  emptyColor: string = 'rgba(30, 36, 43, 0.28)',
  dotR = 2.3,
  spacing = 6.8
): void {
  if (maxHp <= 1) return;
  if (maxHp > 6) {
    const barW = Math.min(48, maxHp * 3.4 + 8);
    const barH = 5.5;
    const bx = x - barW / 2;
    const by = y - barH / 2;
    drawRoundedRect(ctx, bx, by, barW, barH, 2.75, emptyColor, PALETTE.ink, 1);
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    if (ratio > 0) {
      drawRoundedRect(ctx, bx + 0.5, by + 0.5, Math.max(barH - 1, (barW - 1) * ratio), barH - 1, 2.2, activeColor);
    }
    return;
  }
  const totalW = (maxHp - 1) * spacing;
  const startX = x - totalW / 2;
  for (let i = 0; i < maxHp; i++) {
    ctx.beginPath();
    ctx.arc(startX + i * spacing, y, dotR, 0, Math.PI * 2);
    ctx.fillStyle = i < hp ? activeColor : emptyColor;
    ctx.fill();
    if (i < hp) {
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }
}

export function drawArenaSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 22
): void {
  // Subtle ceramic outer rail shadow
  ctx.save();
  roundedRectPath(ctx, x - 3, y - 1, w + 6, h + 7, r + 4);
  ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
  ctx.fill();
  ctx.restore();

  // Warm ceramic frame rail
  drawRoundedRect(ctx, x - 4, y - 4, w + 8, h + 8, r + 4, PALETTE.rail, PALETTE.lineStrong, 1.5, 0);

  // Recessed board surface
  drawRoundedRect(ctx, x, y, w, h, r, PALETTE.board, 'rgba(30, 36, 43, 0.16)', 1.6, 0);

  // Subtle recessed inner paper sheen
  ctx.save();
  roundedRectPath(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(0, r - 2));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export interface PlayerTokenOptions {
  showBeacon?: boolean;
  showYouPill?: boolean;
  time?: number;
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  hitFlash?: boolean;
  shielded?: boolean;
}

export function drawPlayerToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  opts: PlayerTokenOptions = {}
): void {
  const {
    showBeacon = false,
    showYouPill = false,
    time = 0,
    scaleX = 1,
    scaleY = 1,
    angle = 0,
    hitFlash = false,
    shielded = false,
  } = opts;

  ctx.save();
  ctx.translate(x, y);

  if (showBeacon) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.4);
    ctx.beginPath();
    ctx.arc(0, 0, r + 4 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(37, 122, 87, ${0.32 - pulse * 0.22})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (shielded) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = PALETTE.cobalt;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Drop shadow
  ctx.save();
  ctx.scale(scaleX, scaleY);
  ctx.beginPath();
  ctx.arc(0, 3, r, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.shadowStrong;
  ctx.fill();
  ctx.restore();

  ctx.rotate(angle);
  ctx.scale(scaleX, scaleY);

  // Outer ivory ceramic rim + crisp ink outline
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = hitFlash ? PALETTE.white : PALETTE.white;
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Inner sage disc
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, r - 3.2), 0, Math.PI * 2);
  ctx.fillStyle = hitFlash ? PALETTE.gold : PALETTE.sage;
  ctx.fill();

  // Upper highlight sheen
  ctx.beginPath();
  ctx.arc(0, -r * 0.16, Math.max(1.5, r * 0.52), Math.PI * 1.15, Math.PI * 1.85);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 4-point star crest
  drawStar(ctx, 0, 0, r * 0.44, r * 0.18, 4, PALETTE.white, undefined, 0, -Math.PI / 2);

  ctx.restore();

  if (showYouPill) {
    drawFloatingPill(ctx, x, y - r - 12, 'YOU', PALETTE.ink, PALETTE.white, 8.5);
  }
}

export function drawFloatingPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string = PALETTE.ink,
  fg: string = PALETTE.white,
  fontSize = 9.5,
  borderColor?: string
): void {
  ctx.save();
  ctx.font = `800 ${fontSize}px ${FONT_MONO}`;
  const metrics = ctx.measureText(text);
  const padX = 5.5;
  const h = fontSize + 6;
  const w = Math.max(h, metrics.width + padX * 2);
  const bx = Math.max(4, Math.min(390 - w - 4, x - w / 2));
  const by = Math.max(4, Math.min(560 - h - 4, y - h / 2));

  roundedRectPath(ctx, bx, by + 1.5, w, h, h / 2);
  ctx.fillStyle = 'rgba(30, 36, 43, 0.2)';
  ctx.fill();

  roundedRectPath(ctx, bx, by, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
  ctx.restore();
}

export function drawHazardStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 6,
  color = 'rgba(217, 93, 57, 0.28)',
  spacing = 8,
  lineWidth = 2.5
): void {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += spacing) {
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d - h, y + h);
  }
  ctx.stroke();
  ctx.restore();
}
