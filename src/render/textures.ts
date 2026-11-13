// Procedural canvas textures (§9: zero asset files). Each row kind differs in brightness AND
// pattern, so the board reads in greyscale (§D): felt with a running stitch, twill denim with
// stitched dashes, satin with a sheen, still water with ripples, honey-wood track with
// grooves, gingham.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, colors: string[], n: number, size: number): void {
  let s = 1234567;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length]!;
    g.fillRect(rnd() * w, rnd() * h, size * (0.5 + rnd()), size * (0.5 + rnd()));
  }
}

function stitch(g: CanvasRenderingContext2D, w: number, y: number, color: string, dash: number, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.setLineDash([dash, dash * 0.8]);
  g.beginPath();
  g.moveTo(0, y);
  g.lineTo(w, y);
  g.stroke();
  g.setLineDash([]);
}

/** One tile = 128 px. Textures are two tiles wide so patterns don't look stamped. */
export const TEX_TILES = 2;

export function grassTexture(): Texture {
  return canvas(256, 128, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 128);
    speckle(g, 256, 128, ['#e8f3e2', '#f4faf0', '#dcebd5'], 900, 3);
    stitch(g, 256, 5, 'rgba(255,248,225,0.95)', 10, 3);
  });
}

export function roadTexture(): Texture {
  return canvas(256, 128, (g) => {
    g.fillStyle = '#4c6584';
    g.fillRect(0, 0, 256, 128);
    // Twill: fine diagonal ribs.
    g.strokeStyle = 'rgba(255,255,255,0.06)';
    g.lineWidth = 2;
    for (let x = -128; x < 256; x += 7) {
      g.beginPath();
      g.moveTo(x, 128);
      g.lineTo(x + 128, 0);
      g.stroke();
    }
    speckle(g, 256, 128, ['rgba(20,30,50,0.18)', 'rgba(255,255,255,0.05)'], 500, 2);
    stitch(g, 256, 4, 'rgba(244,232,200,0.95)', 18, 4);
  });
}

export function riverTexture(): Texture {
  return canvas(256, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#5fc3e6');
    grad.addColorStop(0.5, '#47aed8');
    grad.addColorStop(1, '#5fc3e6');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const y = 18 + i * 19;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin((x / 256) * Math.PI * 4 + i) * 3);
      g.stroke();
    }
  });
}

export function pondTexture(): Texture {
  return canvas(256, 128, (g) => {
    g.fillStyle = '#2f8ea6';
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = 'rgba(200,240,250,0.35)';
    g.lineWidth = 2.5;
    for (const [x, y, r] of [
      [40, 40, 14],
      [40, 40, 24],
      [170, 90, 12],
      [170, 90, 22],
      [220, 30, 9],
    ] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

export function railTexture(): Texture {
  return canvas(256, 128, (g) => {
    g.fillStyle = '#8f7a5c';
    g.fillRect(0, 0, 256, 128);
    // Honey-wood track: a wide plank with two grooves for the wheels.
    g.fillStyle = '#e2b25e';
    g.fillRect(0, 22, 256, 84);
    g.fillStyle = 'rgba(120,70,20,0.18)';
    for (let x = 0; x < 256; x += 64) g.fillRect(x, 22, 3, 84);
    g.fillStyle = '#9c6a2c';
    g.fillRect(0, 40, 256, 8);
    g.fillRect(0, 80, 256, 8);
  });
}

export function blanketTexture(): Texture {
  return canvas(256, 128, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(226,78,86,0.55)';
    for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 32, 128);
    for (let y = 0; y < 128; y += 64) g.fillRect(0, y, 256, 32);
    stitch(g, 256, 3, 'rgba(255,255,255,0.9)', 8, 3);
  });
}

export function woodTexture(base: string, grain: string): Texture {
  return canvas(256, 256, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = grain;
    g.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const y = i * 14 + 4;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
  });
}

/** A soft round shadow that ties things to their row (§9). */
export function blobTexture(): Texture {
  return canvas(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, 'rgba(40,30,20,0.55)');
    grad.addColorStop(0.6, 'rgba(40,30,20,0.25)');
    grad.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/** A dashed white line for the mat's stitched border, running along z. */
export function borderTexture(): Texture {
  return canvas(32, 128, (g) => {
    g.clearRect(0, 0, 32, 128);
    g.fillStyle = 'rgba(255,248,225,0.95)';
    g.fillRect(10, 8, 12, 60);
  });
}

export function zTexture(): Texture {
  return canvas(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    g.arc(32, 32, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5a6b8c';
    g.font = 'bold 38px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('z', 32, 34);
  });
}

export function pawTexture(): Texture {
  return canvas(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(64, 78, 26, 22, 0, 0, Math.PI * 2);
    g.fill();
    for (const [x, y] of [
      [34, 44],
      [54, 32],
      [76, 32],
      [96, 44],
    ] as const) {
      g.beginPath();
      g.ellipse(x, y, 10, 12, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
}
