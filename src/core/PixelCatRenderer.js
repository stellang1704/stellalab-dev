import {
  SPRITE_DIMENSIONS,
  CAT_FRAMES,
  CAT_PALETTES,
} from './pixelCatSprites.js';

export class PixelCatRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;

    this.isRunning = false;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsedTime = 0;

    // Sprite animation rate: retro 11 FPS
    this.spriteFps = 11;
    this.spriteFrameDuration = 1 / this.spriteFps;

    // Ground scrolling configuration
    this.groundScrollOffset = 0;
    this.groundScrollSpeed = 120; // pixels per second

    // Dust particles
    this.particles = [];
    this.maxParticles = 32;

    // Resize observer
    this.onResize = this.resize.bind(this);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onResize);
      this.resize();
    }
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const displayWidth = Math.floor(rect.width || 480);
    const displayHeight = Math.floor(rect.height || 220);

    if (
      this.canvas.width !== Math.floor(displayWidth * dpr) ||
      this.canvas.height !== Math.floor(displayHeight * dpr)
    ) {
      this.canvas.width = Math.floor(displayWidth * dpr);
      this.canvas.height = Math.floor(displayHeight * dpr);
    }

    this.dpr = dpr;
    this.width = displayWidth;
    this.height = displayHeight;

    this.ctx.imageSmoothingEnabled = false;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.resize();
    this.tick = (time) => {
      if (!this.isRunning) return;
      const dt = Math.min((time - this.lastTime) / 1000, 0.1);
      this.lastTime = time;
      this.elapsedTime += dt;

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(this.tick);
    };
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop() {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy() {
    this.stop();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onResize);
    }
  }

  update(dt) {
    // Scroll ground dashes
    this.groundScrollOffset = (this.groundScrollOffset + this.groundScrollSpeed * dt) % 40;

    // Update dust particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha -= p.decay * dt;
      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  spawnDust(x, y, scale) {
    if (this.particles.length >= this.maxParticles) return;
    const count = Math.floor(Math.random() * 2) + 1;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() * 4 - 2) * scale,
        y: y - (Math.random() * 2) * scale,
        vx: -(this.groundScrollSpeed * 0.8 + Math.random() * 40),
        vy: -(Math.random() * 25 + 10),
        size: Math.max(2, Math.floor(scale * 0.6)),
        alpha: 0.85,
        decay: 1.8 + Math.random() * 0.8,
        color: Math.random() > 0.5 ? '#826DF6' : '#A899FA',
      });
    }
  }

  /**
   * Draws a single pixel cat frame at (x, y) with a given scale and palette.
   * (x, y) specifies the top-left of the bounding box.
   */
  drawCatSprite(ctx, frameIndex, x, y, scale, palette) {
    const frame = CAT_FRAMES[frameIndex];
    if (!frame) return;

    for (let r = 0; r < SPRITE_DIMENSIONS.height; r++) {
      const row = frame[r];
      for (let c = 0; c < SPRITE_DIMENSIONS.width; c++) {
        const token = row[c];
        if (token === '.') continue;

        const color = palette[token];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(
            Math.floor(x + c * scale),
            Math.floor(y + r * scale),
            scale,
            scale
          );
        }
      }
    }
  }

  render() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    const width = this.width;
    const height = this.height;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = false;

    // Clear background to #141416
    ctx.fillStyle = '#141416';
    ctx.fillRect(0, 0, width, height);

    // Ground baseline position
    const groundY = Math.floor(height * 0.72);

    // 1. Draw scrolling dashed ground track
    ctx.strokeStyle = 'rgba(130, 109, 246, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 0.5);
    ctx.lineTo(width, groundY + 0.5);
    ctx.stroke();

    // Subtle dashed tick marks moving under the cats
    ctx.fillStyle = 'rgba(130, 109, 246, 0.45)';
    const dashSpacing = 24;
    const dashWidth = 8;
    const dashHeight = 2;
    for (
      let dx = -dashSpacing + (-this.groundScrollOffset % dashSpacing);
      dx < width + dashSpacing;
      dx += dashSpacing
    ) {
      ctx.fillRect(Math.floor(dx), groundY + 2, dashWidth, dashHeight);
    }

    // 2. Draw Dust Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.floor(p.x), Math.floor(p.y), p.size, p.size);
      ctx.restore();
    }

    // 3. Staggered Squad Formation
    // Center point for squad
    const cx = Math.floor(width * 0.5);

    // Dynamic horizontal spacing based on viewport width
    const isMobile = width < 460;
    const spacingLead = isMobile ? 48 : 72;
    const spacingRear = isMobile ? 54 : 82;

    const cats = [
      {
        paletteKey: 'rear',
        x: cx - spacingRear,
        scale: CAT_PALETTES.rear.scale,
        phase: CAT_PALETTES.rear.phase,
      },
      {
        paletteKey: 'middle',
        x: cx - 4,
        scale: CAT_PALETTES.middle.scale,
        phase: CAT_PALETTES.middle.phase,
      },
      {
        paletteKey: 'lead',
        x: cx + spacingLead,
        scale: CAT_PALETTES.lead.scale,
        phase: CAT_PALETTES.lead.phase,
      },
    ];

    // Render each squad member
    for (const cat of cats) {
      const paletteConfig = CAT_PALETTES[cat.paletteKey];
      // 11 FPS stepped frame calculation with phase offset
      const frameIndex =
        Math.floor((this.elapsedTime * this.spriteFps + cat.phase) % CAT_FRAMES.length);

      // Align cat bottom with groundY
      const spriteHeightPx = SPRITE_DIMENSIONS.height * cat.scale;
      // Slight vertical bob on certain gallop frames for realistic bounce
      const bob = (frameIndex === 0 || frameIndex === 2) ? -2 : 0;
      const catY = groundY - spriteHeightPx + bob;

      // Spawn dust when paws hit ground
      if (
        (frameIndex === 1 || frameIndex === 3) &&
        Math.random() < 0.25
      ) {
        const pawX = cat.x + 3 * cat.scale;
        this.spawnDust(pawX, groundY, cat.scale);
      }

      this.drawCatSprite(
        ctx,
        frameIndex,
        cat.x,
        catY,
        cat.scale,
        paletteConfig.colors
      );
    }

    ctx.restore();
  }
}
