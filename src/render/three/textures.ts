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

  // Authentic Mamena Shokudo pale mint-green (白緑) lattice mullions (Photos 3 & 4!)
  ctx.fillStyle = '#b9d6c7';
  const frame = 14;
  ctx.fillRect(0, 0, 256, frame);
  ctx.fillRect(0, 256 - frame, 256, frame);
  ctx.fillRect(0, 0, frame, 256);
  ctx.fillRect(256 - frame, 0, frame, 256);

  for (let i = 1; i < 4; i++) {
    ctx.fillRect((256 / 4) * i - 4, 0, 8, 256);
    ctx.fillRect(0, (256 / 4) * i - 4, 256, 8);
  }

  // Subtle shadow edge along mullions for crisp depth
  ctx.strokeStyle = 'rgba(72, 102, 88, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(frame, frame, 256 - frame * 2, 256 - frame * 2);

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

/** 3番テーブル区画用の温かみのある淡いグレー土間・モルタル調床テクスチャ（実店舗写真1準拠） */
export function createDomaMortarTexture(repeatX = 1.6, repeatY = 1.1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#ccc8be';
  ctx.fillRect(0, 0, 512, 512);

  // Soft natural hand-troweled mortar tonal clouds (subtle, non-repetitive)
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 95; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 34 + rand() * 68;
    const ry = 26 + rand() * 58;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
    const col =
      i % 3 === 0
        ? 'rgba(235, 231, 222, 0.16)'
        : i % 3 === 1
          ? 'rgba(164, 158, 145, 0.13)'
          : 'rgba(198, 192, 178, 0.14)';
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(204, 200, 190, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral sand speckles for realistic concrete doma texture
  for (let i = 0; i < 850; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(115, 110, 98, 0.12)' : 'rgba(248, 245, 238, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  return toTexture(c, repeatX, repeatY);
}

/** 古民家の濃い焦げ茶「焼き杉板壁」テクスチャ（実店舗写真2・3・4準拠） */
export function createYakisugiWallTexture(repeatX = 4, repeatY = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#473425';
  ctx.fillRect(0, 0, 256, 256);

  const boards = 10;
  const bh = 256 / boards;
  const tones = ['#4a3626', '#3d2c1e', '#523c2b', '#433022', '#38281c'];
  for (let i = 0; i < boards; i++) {
    const y = i * bh;
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect(0, y, 256, bh);
    // Horizontal grain lines
    ctx.fillStyle = 'rgba(24, 15, 9, 0.26)';
    ctx.fillRect(0, y + bh - 2.5, 256, 2.5);
    ctx.fillStyle = 'rgba(180, 145, 110, 0.08)';
    ctx.fillRect(0, y + 2, 256, 2);
  }
  return toTexture(c, repeatX, repeatY);
}

/** 玄関ポーチの白い3連のれん（「食」「まめな」「堂」・実店舗写真4準拠） */
export function createNorenTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 224);
  ctx.clearRect(0, 0, 512, 224);

  const panels = [
    { x: 6, w: 162 },
    { x: 175, w: 162 },
    { x: 344, w: 162 },
  ];

  for (const p of panels) {
    // Warm natural white linen cloth
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(p.x, 4, p.w, 214);

    // Subtle woven fabric texture & top rod pocket
    ctx.fillStyle = 'rgba(165, 152, 130, 0.14)';
    ctx.fillRect(p.x, 4, p.w, 16);
    for (let y = 26; y < 216; y += 8) {
      ctx.fillStyle = 'rgba(150, 140, 122, 0.06)';
      ctx.fillRect(p.x, y, p.w, 1);
    }
    ctx.strokeStyle = 'rgba(140, 128, 108, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x + 1, 5, p.w - 2, 212);
  }

  // Sumi-ink lettering: 食 | まめな (vertical) | 堂
  ctx.fillStyle = '#261e18';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '700 84px "Zen Maru Gothic", serif';
  ctx.fillText('食', 87, 114);
  ctx.fillText('堂', 425, 114);

  ctx.font = '700 44px "Zen Maru Gothic", serif';
  ctx.fillText('ま', 256, 62);
  ctx.fillText('め', 256, 114);
  ctx.fillText('な', 256, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 玄関横のA型黒板メニュー看板テクスチャ（実店舗写真4準拠） */
export function createChalkboardSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 320);
  // Warm cedar wood frame
  ctx.fillStyle = '#996436';
  ctx.fillRect(0, 0, 256, 320);
  // Dark slate chalkboard surface
  ctx.fillStyle = '#2b332e';
  ctx.fillRect(16, 16, 224, 288);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5ecd8';
  ctx.font = '800 30px "Zen Maru Gothic", sans-serif';
  ctx.fillText('まめなごはん', 128, 56);

  ctx.strokeStyle = 'rgba(245, 224, 155, 0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(38, 86);
  ctx.lineTo(218, 86);
  ctx.stroke();

  ctx.fillStyle = '#ffe082';
  ctx.font = '700 22px "Zen Maru Gothic", sans-serif';
  ctx.fillText("Today's Lunch", 128, 116);

  ctx.fillStyle = '#eef5e6';
  ctx.font = '700 20px "M PLUS Rounded 1c", sans-serif';
  ctx.fillText('・A 島ランチ', 128, 162);
  ctx.fillText('・B 季節ランチ', 128, 198);
  ctx.fillStyle = '#a9e0b5';
  ctx.fillText('・島レモン＆みかん', 128, 240);

  ctx.fillStyle = '#f7c96d';
  ctx.font = '700 17px "M PLUS Rounded 1c", sans-serif';
  ctx.fillText('11:30〜14:00', 128, 280);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 古民家の石垣の塀テクスチャ（実店舗写真4右脇準拠） */
export function createStoneWallTexture(repeatX = 4, repeatY = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#9c988f';
  ctx.fillRect(0, 0, 256, 128);

  const rows = 4;
  const rh = 128 / rows;
  const stoneShades = ['#c5c2b8', '#b8b4aa', '#ccc9c0', '#aeaba0', '#bebbb1'];
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const sx = col * 64 + offset;
      ctx.fillStyle = stoneShades[(r * 3 + col + 5) % stoneShades.length];
      ctx.fillRect(sx + 2, r * rh + 2, 60, rh - 4);
      ctx.fillStyle = 'rgba(255,255,250,0.16)';
      ctx.fillRect(sx + 3, r * rh + 3, 58, 3);
    }
  }
  return toTexture(c, repeatX, repeatY);
}

/**
 * 店外の周辺地面を1枚の軽量テクスチャで自然に塗り分ける
 * - 南（正面玄関）：ベージュ〜グレーの砂利敷き＋玄関コンクリート踏み段
 * - 西（格子窓側）：土と砂利が混ざった小道＋自然な草むら
 * - 東（厨房裏手）：建物の際の草むら＋緩やかにカーブするコンクリートの小道
 */
export function createExteriorGroundTexture(
  mapCols: number,
  mapRows: number,
  margin: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 1024);
  const totalW = mapCols + margin * 2;
  const totalD = mapRows + margin * 2;
  const toX = (wx: number) => ((wx + margin) / totalW) * 1024;
  const toY = (wz: number) => ((wz + margin) / totalD) * 1024;

  // Base warm countryside grass & earth blend (natural olive-green, NOT flat bright green)
  ctx.fillStyle = '#6e7f4e';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle organic earth & moss variation patches across countryside surround
  for (let i = 0; i < 240; i++) {
    const px = (i * 193 + 41) % 1024;
    const py = (i * 137 + 83) % 1024;
    const rx = 22 + ((i * 29) % 58);
    const ry = 16 + ((i * 31) % 46);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(84, 105, 56, 0.34)'
        : i % 3 === 1
          ? 'rgba(130, 146, 88, 0.25)'
          : 'rgba(128, 114, 86, 0.18)';
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, (i % 5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 1. WEST SIDE (x < 0): Sun-dappled dirt & gravel garden path winding past the lattice windows (Photo 3!)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(toX(-0.3), toY(0.5));
  ctx.bezierCurveTo(toX(-4.6), toY(8), toX(-4.9), toY(20), toX(-4.2), toY(32));
  ctx.lineTo(toX(0.4), toY(32));
  ctx.lineTo(toX(0.4), toY(0.5));
  ctx.closePath();
  ctx.fillStyle = '#bfb397';
  ctx.fill();
  // Patchy wild grass tufts blending into the west dirt-gravel path
  for (let i = 0; i < 75; i++) {
    const gx = toX(-5.0 + ((i * 17) % 48) * 0.1);
    const gy = toY(1 + ((i * 37) % 290) * 0.1);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(98, 124, 58, 0.52)' : 'rgba(122, 145, 74, 0.42)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, 10 + (i % 14), 7 + (i % 11), (i % 4) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. SOUTH FRONT (z > 30): Natural beige-gray gravel forecourt + concrete entrance approach (Photo 4!)
  const gravelTop = toY(29.8);
  const gravelGrad = ctx.createLinearGradient(0, gravelTop, 0, toY(39));
  gravelGrad.addColorStop(0, '#c8bca6');
  gravelGrad.addColorStop(0.55, '#beb29d');
  gravelGrad.addColorStop(1, '#afa38e');
  ctx.fillStyle = gravelGrad;
  ctx.fillRect(toX(-5), gravelTop, toX(28) - toX(-5), toY(42) - gravelTop);

  // Speckled gravel pebbles across the south forecourt & west dirt path
  for (let i = 0; i < 900; i++) {
    const px = toX(-4.5 + ((i * 71) % 310) * 0.1);
    const py = toY(30.1 + ((i * 53) % 105) * 0.1);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(244, 238, 224, 0.48)'
        : i % 3 === 1
          ? 'rgba(122, 113, 98, 0.36)'
          : 'rgba(166, 154, 134, 0.4)';
    ctx.fillRect(px, py, 2.5, 2.5);
  }

  // Concrete entrance approach & step apron right in front of the porch (x=9.5..14.6, z=29.6..32.0)
  ctx.fillStyle = '#cfccc2';
  ctx.fillRect(toX(9.6), toY(29.6), toX(14.6) - toX(9.6), toY(32.0) - toY(29.6));
  ctx.strokeStyle = 'rgba(125, 122, 112, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(toX(9.6), toY(29.6), toX(14.6) - toX(9.6), toY(32.0) - toY(29.6));

  // 3. EAST SIDE (x > 22): Lush grass verge next to kitchen + gently curving concrete lane (Photo 2!)
  ctx.fillStyle = '#5f7e3c';
  ctx.fillRect(toX(22.0), toY(1.0), toX(26.5) - toX(22.0), toY(30.0) - toY(1.0));

  // Curving concrete lane sweeping from southeast up past the grass verge toward the annex
  ctx.save();
  ctx.strokeStyle = '#cbc7bc';
  ctx.lineWidth = (3.4 / totalW) * 1024;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(toX(24.5), toY(38.0));
  ctx.bezierCurveTo(toX(27.5), toY(28.0), toX(28.2), toY(18.0), toX(26.6), toY(9.0));
  ctx.bezierCurveTo(toX(25.8), toY(5.5), toX(27.8), toY(2.5), toX(31.0), toY(1.0));
  ctx.stroke();

  // Subtle darker concrete wheel/weathering tracks along the curving lane
  ctx.strokeStyle = 'rgba(138, 134, 122, 0.28)';
  ctx.lineWidth = (1.6 / totalW) * 1024;
  ctx.stroke();
  ctx.restore();

  // Soft grass patch border next to east eaves
  for (let i = 0; i < 60; i++) {
    const gx = toX(22.2 + ((i * 19) % 34) * 0.1);
    const gy = toY(6 + ((i * 43) % 235) * 0.1);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(84, 122, 46, 0.5)' : 'rgba(116, 152, 66, 0.45)';
    ctx.beginPath();
    ctx.arc(gx, gy, 8 + (i % 10), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** 3番テーブル窓際のレトロな白い角タイル流し台用テクスチャ（目地線入り・実店舗写真3準拠） */
export function createRetroTileSinkTexture(repeatX = 2, repeatY = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#efe8d8';
  ctx.fillRect(0, 0, 256, 128);

  const cols = 6;
  const rows = 3;
  const tw = 256 / cols;
  const th = 128 / rows;
  const tones = ['#f5efe1', '#efe8d8', '#f2ebd9', '#eae2cf'];
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = tones[(r * 3 + col) % tones.length];
      ctx.fillRect(col * tw + 2, r * th + 2, tw - 4, th - 4);
      // Soft porcelain sheen
      ctx.fillStyle = 'rgba(255, 255, 252, 0.28)';
      ctx.fillRect(col * tw + 3, r * th + 3, tw - 6, 4);
    }
  }
  // Grout lines
  ctx.strokeStyle = 'rgba(110, 96, 78, 0.58)';
  ctx.lineWidth = 2.4;
  for (let col = 0; col <= cols; col++) {
    ctx.beginPath();
    ctx.moveTo(col * tw, 0);
    ctx.lineTo(col * tw, 128);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * th);
    ctx.lineTo(256, r * th);
    ctx.stroke();
  }
  return toTexture(c, repeatX, repeatY);
}

/** レジ窓の小さな額縁イラスト＆案内チラシ用テクスチャ（実店舗写真4準拠） */
export function createMiniPosterTexture(kind: 'frame' | 'notice'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  if (kind === 'frame') {
    ctx.fillStyle = '#4f3522';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#f8f5ec';
    ctx.fillRect(10, 10, 108, 108);
    // Tiny watercolor sketch of Mamena Shokudo facade!
    ctx.fillStyle = '#b9d6c7';
    ctx.fillRect(22, 62, 84, 34);
    ctx.fillStyle = '#5a6066';
    ctx.beginPath();
    ctx.moveTo(16, 62);
    ctx.lineTo(64, 32);
    ctx.lineTo(112, 62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#faf6eb';
    ctx.fillRect(46, 72, 36, 18);
    ctx.fillStyle = '#6c9c4e';
    ctx.beginPath();
    ctx.arc(28, 42, 12, 0, Math.PI * 2);
    ctx.arc(98, 44, 11, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#fdfaf2';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#d4c3a5';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = '#593b22';
    ctx.font = '700 16px "Zen Maru Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('お食事のご案内', 64, 28);
    ctx.fillStyle = '#e69b38';
    ctx.fillRect(22, 42, 36, 22);
    ctx.fillStyle = '#73ab58';
    ctx.fillRect(70, 42, 36, 22);
    ctx.fillStyle = '#8a7a68';
    for (let y = 78; y <= 108; y += 10) {
      ctx.fillRect(22, y, 84, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
