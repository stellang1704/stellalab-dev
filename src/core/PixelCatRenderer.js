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
    this.particles = [];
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

  spawnDust(x, y, scale, type = 'paw') {
    if (this.particles.length >= this.maxParticles) return;
    const deepViolets = ['#38289C', '#4E3ABA', '#5B46D6', '#826DF6'];
    const count = type === 'tail' ? 1 : Math.floor(Math.random() * 2) + 1;
    for (let i = 0; i < count; i++) {
      const color = deepViolets[Math.floor(Math.random() * deepViolets.length)];
      if (type === 'tail') {
        this.particles.push({
          x: x + (Math.random() * 2 - 1) * scale,
          y: y + (Math.random() * 2 - 1) * scale,
          vx: -(this.groundScrollSpeed * 0.6 + Math.random() * 25),
          vy: -(Math.random() * 15 - 5),
          size: Math.max(1, Math.floor(scale * 0.5)),
          alpha: 0.75,
          decay: 2.2 + Math.random() * 0.8,
          color,
        });
      } else {
        this.particles.push({
          x: x + (Math.random() * 4 - 2) * scale,
          y: y - (Math.random() * 2) * scale,
          vx: -(this.groundScrollSpeed * 0.8 + Math.random() * 40),
          vy: -(Math.random() * 25 + 10),
          size: Math.max(2, Math.floor(scale * 0.65)),
          alpha: 0.85,
          decay: 1.8 + Math.random() * 0.8,
          color,
        });
      }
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

    // 1. Draw clean lavender ground baseline
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 0.5);
    ctx.lineTo(width, groundY + 0.5);
    ctx.stroke();

    // Subtle dashed lavender tick marks moving under the cats
    ctx.fillStyle = 'rgba(196, 181, 253, 0.55)';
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

    // 3. Staggered Squad Formation — Horizontally Centered
    const cx = Math.floor(width * 0.5);
    const isMobile = width < 460;

    // Exact squad bounds:
    // Rear kitten width = 24 * 3 = 72px
    // Middle cat width = 24 * 4 = 96px
    // Lead cat width = 24 * 4 = 96px
    const offsetMid = isMobile ? 40 : 56;
    const offsetLead = isMobile ? 46 : 64;
    const totalSquadWidth = offsetMid + offsetLead + 24 * CAT_PALETTES.lead.scale;
    const startX = Math.floor(cx - totalSquadWidth * 0.5);

    const cats = [
      {
        paletteKey: 'rear',
        x: startX,
        scale: CAT_PALETTES.rear.scale,
        phase: CAT_PALETTES.rear.phase,
      },
      {
        paletteKey: 'middle',
        x: startX + offsetMid,
        scale: CAT_PALETTES.middle.scale,
        phase: CAT_PALETTES.middle.phase,
      },
      {
        paletteKey: 'lead',
        x: startX + offsetMid + offsetLead,
        scale: CAT_PALETTES.lead.scale,
        phase: CAT_PALETTES.lead.phase,
      },
    ];

    // Render each squad member from background to foreground
    for (const cat of cats) {
      const paletteConfig = CAT_PALETTES[cat.paletteKey];
      // 11 FPS stepped frame calculation with phase offset
      const frameIndex =
        Math.floor((this.elapsedTime * this.spriteFps + cat.phase) % CAT_FRAMES.length);

      // Align cat paws (bottom row) with groundY
      const spriteHeightPx = SPRITE_DIMENSIONS.height * cat.scale;
      // Slight vertical bob on stride extension frames for realistic trot rhythm
      const bob = (frameIndex === 0 || frameIndex === 2) ? -2 : 0;
      const catY = groundY - spriteHeightPx + bob;

      // Spawn deep-violet trailing dust when paws strike ground
      if (Math.random() < 0.28) {
        const pawForeX = cat.x + 19 * cat.scale;
        const pawHindX = cat.x + 3 * cat.scale;
        this.spawnDust(pawForeX, groundY, cat.scale, 'paw');
        this.spawnDust(pawHindX, groundY, cat.scale, 'paw');
      }

      // Spawn deep-violet dust trailing behind the S-curve tail
      if (Math.random() < 0.2) {
        const tailX = cat.x + 2 * cat.scale;
        const tailY = catY + 3 * cat.scale;
        this.spawnDust(tailX, tailY, cat.scale, 'tail');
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
