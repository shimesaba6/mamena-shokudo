import * as THREE from 'three';

/**
 * 古民家食堂『まめな食堂』用プロシージャル CanvasTexture 群
 * 内装写真の「濃いブラウンの木板フローリング」「漆喰壁」「格子状の木枠窓」
 * 「白い木枠の会計窓」「業務用ステンレス」「淡いグレーの厨房タイル」を温かみのある質感で生成。
 */

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** 濃いブラウンの古民家木板フローリング（木目・節・板の継ぎ目あり） */
export function createWoodFloorTexture(
  palette: [string, string, string, string],
  repeatX = 5,
  repeatY = 12
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const plankCount = 8;
  const plankW = 512 / plankCount;

  // Fill base
  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < plankCount; i++) {
    const x = i * plankW;
    // Slight warm variation per plank
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(x, 0, plankW, 512);

    // Subtle organic wood grain streaks
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, plankW, 512);
    ctx.clip();
    for (let g = 0; g < 16; g++) {
      const gx = x + ((g * 19 + i * 7) % plankW);
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(42, 22, 10, 0.12)' : 'rgba(235, 185, 130, 0.08)';
      ctx.lineWidth = 1 + (g % 3);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(
        gx + Math.sin(g + i) * 5,
        170,
        gx - Math.cos(g * 2) * 5,
        340,
        gx,
        512
      );
      ctx.stroke();
    }

    // Occasional small wood knot
    if (i % 3 === 1) {
      const ky = ((i * 157) % 380) + 60;
      ctx.fillStyle = 'rgba(48, 25, 12, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x + plankW * 0.52, ky, 4.5, 9, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Vertical plank seam shadow + subtle bevel highlight
    ctx.fillStyle = 'rgba(34, 18, 8, 0.42)';
    ctx.fillRect(x, 0, 2, 512);
    ctx.fillStyle = 'rgba(255, 220, 175, 0.1)';
    ctx.fillRect(x + 2, 0, 1.5, 512);

    // Staggered horizontal butt joint
    const jointY = ((i * 173 + 90) % 440) + 36;
    ctx.fillStyle = 'rgba(34, 18, 8, 0.36)';
    ctx.fillRect(x, jointY, plankW, 2);
  }

  return toTexture(c, repeatX, repeatY);
}

/** 厨房の淡いグレー業務用タイル床 */
export function createKitchenTileTexture(repeatX = 4, repeatY = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#d6d2c8';
  ctx.fillRect(0, 0, 256, 256);

  const cells = 4;
  const s = 256 / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#dbd8cf' : '#d2cec3';
      ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      // Subtle ceramic speckle
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x * s + 3, y * s + 3, s - 6, 3);
    }
  }
  ctx.strokeStyle = '#b4afa4';
  ctx.lineWidth = 3;
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath();
    ctx.moveTo(i * s, 0);
    ctx.lineTo(i * s, 256);
    ctx.moveTo(0, i * s);
    ctx.lineTo(256, i * s);
    ctx.stroke();
  }

  return toTexture(c, repeatX, repeatY);
}

/** 温かいアンティークオーク天板テクスチャ */
export function createTableWoodTexture(badge?: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#be8a55';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 40; i++) {
    const y = (i / 40) * 256;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(92, 52, 22, 0.14)' : 'rgba(255, 232, 195, 0.12)';
    ctx.lineWidth = 2 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }

  // Border frame
  ctx.strokeStyle = 'rgba(84, 48, 22, 0.35)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  if (badge) {
    // Cozy wooden seat plaque on table corner
    ctx.fillStyle = '#fff9ee';
    ctx.beginPath();
    ctx.arc(204, 204, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6e4322';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#4a2c16';
    ctx.font = '800 34px "Zen Maru Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, 204, 206);
  }

  return toTexture(c, 1, 1);
}

/** 古民家の漆喰白壁テクスチャ */
export function createPlasterWallTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f2eadc';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle trowel warmth
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(218, 204, 180, 0.14)' : 'rgba(255, 252, 245, 0.18)';
    ctx.beginPath();
    ctx.ellipse(
      (i * 67) % 256,
      (i * 43) % 256,
      26 + (i % 18),
      10 + (i % 9),
      (i % 5) * 0.2,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  // Dark wood wainscot / baseboard at bottom
  ctx.fillStyle = '#4f321e';
  ctx.fillRect(0, 214, 256, 42);
  ctx.fillStyle = '#3b2415';
  ctx.fillRect(0, 210, 256, 6);

  return toTexture(c, 1, 1);
}

/** 格子状の古民家窓テクスチャ（すりガラス下部＋外の緑を感じる上部ガラス） */
export function createLatticeWindowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  // Soft sunlit sky & island trees behind upper glass
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#c8e4ea');
  skyGrad.addColorStop(0.48, '#d4e8d2');
  skyGrad.addColorStop(0.52, '#eff4ee');
  skyGrad.addColorStop(1, '#e8efe8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft garden greenery silhouette in upper half
  ctx.fillStyle = 'rgba(110, 158, 102, 0.35)';
  ctx.beginPath();
  ctx.arc(58, 86, 44, 0, Math.PI * 2);
  ctx.arc(146, 72, 52, 0, Math.PI * 2);
  ctx.arc(216, 94, 38, 0, Math.PI * 2);
  ctx.fill();

  // Frosted lower panes sheen
  ctx.fillStyle = 'rgba(255, 255, 250, 0.52)';
  ctx.fillRect(0, 128, 256, 128);

  // Dark brown timber lattice mullions
  ctx.fillStyle = '#4d301d';
  const frame = 14;
  ctx.fillRect(0, 0, 256, frame);
  ctx.fillRect(0, 256 - frame, 256, frame);
  ctx.fillRect(0, 0, frame, 256);
  ctx.fillRect(256 - frame, 0, frame, 256);

  for (let i = 1; i < 4; i++) {
    ctx.fillRect((256 / 4) * i - 4, 0, 8, 256);
    ctx.fillRect(0, (256 / 4) * i - 4, 256, 8);
  }

  return toTexture(c, 1, 1);
}

/** 厨房業務用ヘアラインステンレス */
export function createStainlessTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#eef3f6');
  grad.addColorStop(0.5, '#d5dfe5');
  grad.addColorStop(1, '#c4d0d8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(95,112,124,0.06)';
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = 'rgba(110, 125, 136, 0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);

  return toTexture(c, 1, 1);
}

/** 3D浮遊 Zzz / ♪ スプライト用テクスチャ */
export function createGlyphTexture(text: string, color: string, outline = '#ffffff'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = '900 66px "Zen Maru Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = outline;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 64, 66);
  ctx.fillStyle = color;
  ctx.fillText(text, 64, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 席番号ラベルプレート用テクスチャ */
export function createSignTexture(text: string, bg = '#fff7e6', fg = '#4b2d18'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 80);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 68, 18);
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = '800 32px "Zen Maru Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 42);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
