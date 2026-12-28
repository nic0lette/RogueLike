export const PALETTE = {
  paper: '#F5F1E8',
  board: '#EFE9DC',
  boardAlt: '#E7E0D0',
  desk: '#E6DFD1',
  ink: '#22252B',
  inkMuted: '#6D7078',
  wall: '#353942',
  wallHighlight: '#4A4F5B',
  player: '#1E8A70',
  playerLight: '#49B89D',
  playerSoft: 'rgba(30, 138, 112, 0.16)',
  coral: '#DE5B46',
  coralSoft: 'rgba(222, 91, 70, 0.18)',
  slate: '#4776A3',
  slateSoft: 'rgba(71, 118, 163, 0.18)',
  ochre: '#D98E2B',
  ochreSoft: 'rgba(217, 142, 43, 0.18)',
  plum: '#895B87',
  plumSoft: 'rgba(137, 91, 135, 0.18)',
  gold: '#E5A93B',
  goldSoft: 'rgba(229, 169, 59, 0.22)',
  white: '#FCFBF8',
  shadow: 'rgba(34, 37, 43, 0.13)',
  shadowStrong: 'rgba(34, 37, 43, 0.22)',
  line: 'rgba(34, 37, 43, 0.10)',
} as const;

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
  stroke?: string,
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
  fill: string = PALETTE.coral,
  stroke?: string,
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
  stroke?: string,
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
  stroke?: string,
  lineWidth = 1.5,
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
  emptyColor: string = 'rgba(34, 37, 43, 0.25)',
  dotR = 2.4,
  spacing = 7
): void {
  if (maxHp <= 1) return;
  if (maxHp > 6) {
    // Draw a compact rounded pip bar for bosses/tanks
    const barW = Math.min(44, maxHp * 4 + 6);
    const barH = 5;
    const bx = x - barW / 2;
    const by = y - barH / 2;
    drawRoundedRect(ctx, bx, by, barW, barH, 2.5, emptyColor);
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    if (ratio > 0) {
      drawRoundedRect(ctx, bx, by, Math.max(barH, barW * ratio), barH, 2.5, activeColor);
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
  drawRoundedRect(ctx, x, y, w, h, r, PALETTE.board, 'rgba(34, 37, 43, 0.14)', 2, 0);
  // Subtle recessed inner paper sheen
  ctx.save();
  roundedRectPath(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(0, r - 2));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}
