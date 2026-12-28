import { WORLD_H, WORLD_W } from './types';

export class CanvasController {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private ro: ResizeObserver | null = null;
  private onResizeBound: () => void;
  private cssW = WORLD_W;
  private cssH = WORLD_H;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;
    this.onResizeBound = () => this.resize();
    this.resize();
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.ro = new ResizeObserver(this.onResizeBound);
      this.ro.observe(canvas.parentElement);
    }
    window.addEventListener('resize', this.onResizeBound);
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const availW = parent ? parent.clientWidth : WORLD_W;
    const availH = parent ? parent.clientHeight : WORLD_H;
    const aspect = WORLD_W / WORLD_H;
    let w = availW;
    let h = w / aspect;
    if (h > availH && availH > 60) {
      h = availH;
      w = h * aspect;
    }
    w = Math.max(200, Math.floor(w));
    h = Math.max(280, Math.floor(h));
    this.cssW = w;
    this.cssH = h;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(WORLD_W * dpr * (w / WORLD_W));
    this.canvas.height = Math.round(WORLD_H * dpr * (h / WORLD_H));
    this.ctx.setTransform(this.canvas.width / WORLD_W, 0, 0, this.canvas.height / WORLD_H, 0, 0);
  }

  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = WORLD_W / Math.max(1, rect.width || this.cssW);
    const sy = WORLD_H / Math.max(1, rect.height || this.cssH);
    return {
      x: (clientX - rect.left) * sx,
      y: (clientY - rect.top) * sy,
    };
  }

  destroy(): void {
    if (this.ro) {
      this.ro.disconnect();
      this.ro = null;
    }
    window.removeEventListener('resize', this.onResizeBound);
  }
}
