import * as THREE from 'three';
import {
  createMiniPosterTexture,
  createRetroTileSinkTexture,
  createSignTexture,
} from './textures';

/**
 * 実在する『まめな食堂』インテリア再現アップグレード用3Dビルダー群
 * ① 5番テーブル：ガラス天板＋大崎下島・久比地区のミニチュア地形ジオラマ（InstancedMeshで超軽量）
 * ② 3番テーブル窓際：白い四角タイル張りのレトロ流し台＋上部小物棚＋白い角型ファンヒーター
 * ③ レジ付近の棚＆レジ窓：地元柑橘ジャム小瓶＋焼き菓子トレイ＋POP＋パンフレット＋窓の額縁・案内チラシ
 * ④ 厨房南西・レジ横：ハンドドリップ用「コーヒー用具置き場」インタラクトステーション
 */

/**
 * ① 5番テーブル：ガラス天板＋久比地区ミニチュア地形ジオラマ（実店舗写真2準拠）
 */
export function buildTable5KubiDioramaTable(
  cx: number,
  cz: number,
  w: number,
  h: number,
  tableH: number
): { group: THREE.Group; highlightMeshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  const highlightMeshes: THREE.Mesh[] = [];

  const innerW = w - 0.14;
  const innerD = h - 0.14;

  // Bright natural cedar/pine outer wood frame (matching Photo 2!)
  const pineFrameMat = new THREE.MeshStandardMaterial({ color: '#d6b077', roughness: 0.58 });
  const pineDarkMat = new THREE.MeshStandardMaterial({ color: '#b88e56', roughness: 0.68 });
  const glassTopMat = new THREE.MeshPhysicalMaterial({
    color: '#eef7f8',
    transparent: true,
    opacity: 0.24,
    roughness: 0.08,
    metalness: 0.06,
    reflectivity: 0.85,
    depthWrite: false,
  });

  // 4 natural pine legs
  const legOffX = innerW / 2 - 0.1;
  const legOffZ = innerD / 2 - 0.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, tableH - 0.02, 0.11),
        pineFrameMat
      );
      leg.position.set(cx + sx * legOffX, (tableH - 0.02) / 2, cz + sz * legOffZ);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  // Lower recessed display shelf box holding the Kubi diorama (y = 0.44)
  const shelfY = 0.44;
  const lowerShelf = new THREE.Mesh(
    new THREE.BoxGeometry(innerW - 0.08, 0.06, innerD - 0.08),
    pineDarkMat
  );
  lowerShelf.position.set(cx, shelfY, cz);
  lowerShelf.receiveShadow = true;
  group.add(lowerShelf);

  // Subtle grey wooden plinth inside the display shelf (like Photo 2's foamboard/plinth base)
  const dioramaBaseW = innerW - 0.24;
  const dioramaBaseD = innerD - 0.24;
  const seaMat = new THREE.MeshStandardMaterial({ color: '#8ca1ad', roughness: 0.72 });
  const seaBase = new THREE.Mesh(
    new THREE.BoxGeometry(dioramaBaseW, 0.05, dioramaBaseD),
    seaMat
  );
  seaBase.position.set(cx, shelfY + 0.055, cz);
  seaBase.receiveShadow = true;
  group.add(seaBase);

  // Stepped kraft-paper / beige contour layers rising from Kubi harbor up the hillside!
  const contourColors = ['#dfd0ab', '#d4c196', '#cab484', '#bfa573', '#b39662'];
  const layers: Array<{
    dx: number;
    dz: number;
    lw: number;
    ld: number;
    lh: number;
    rot: number;
  }> = [
    // Coastal flat terrace curving around Kubi cove
    { dx: 0.1, dz: 0.08, lw: dioramaBaseW * 0.88, ld: dioramaBaseD * 0.78, lh: 0.032, rot: -0.05 },
    // Mid-slope hillside contour
    { dx: 0.22, dz: 0.18, lw: dioramaBaseW * 0.72, ld: dioramaBaseD * 0.62, lh: 0.034, rot: -0.08 },
    // Upper ridge tier 1
    { dx: 0.36, dz: 0.26, lw: dioramaBaseW * 0.54, ld: dioramaBaseD * 0.46, lh: 0.034, rot: -0.1 },
    // Upper ridge tier 2
    { dx: 0.48, dz: 0.34, lw: dioramaBaseW * 0.38, ld: dioramaBaseD * 0.32, lh: 0.034, rot: -0.12 },
    // Peak hill crest
    { dx: 0.58, dz: 0.4, lw: dioramaBaseW * 0.22, ld: dioramaBaseD * 0.19, lh: 0.032, rot: -0.14 },
  ];

  let curY = shelfY + 0.08;
  layers.forEach((l, idx) => {
    const tier = new THREE.Mesh(
      new THREE.BoxGeometry(l.lw, l.lh, l.ld),
      new THREE.MeshStandardMaterial({ color: contourColors[idx], roughness: 0.86 })
    );
    tier.position.set(cx + l.dx, curY + l.lh / 2, cz + l.dz);
    tier.rotation.y = l.rot;
    tier.receiveShadow = true;
    group.add(tier);
    curY += l.lh * 0.92;
  });

  // Secondary western spur ridge (frames the harbor cove just like Kubi!)
  const westSpur1 = new THREE.Mesh(
    new THREE.BoxGeometry(dioramaBaseW * 0.28, 0.045, dioramaBaseD * 0.36),
    new THREE.MeshStandardMaterial({ color: '#d4c196', roughness: 0.86 })
  );
  westSpur1.position.set(cx - dioramaBaseW * 0.33, shelfY + 0.11, cz - dioramaBaseD * 0.2);
  westSpur1.rotation.y = 0.22;
  group.add(westSpur1);

  // Tiny white village houses (InstancedMesh = 1 lightweight draw call for ~125 houses!)
  const houseCount = 125;
  const houseGeo = new THREE.BoxGeometry(0.055, 0.042, 0.045);
  const houseMat = new THREE.MeshStandardMaterial({ color: '#f7f5ee', roughness: 0.5 });
  const houses = new THREE.InstancedMesh(houseGeo, houseMat, houseCount);
  const dummy = new THREE.Object3D();
  let seed = 13285;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < houseCount; i++) {
    // Cluster houses organically along the Kubi harbor cove & lower-mid valley terraces
    const band = i < 70 ? 0 : i < 105 ? 1 : 2;
    let hx: number;
    let hz: number;
    let hy: number;
    if (band === 0) {
      // Dense village along harbor waterfront & central valley
      hx = cx - dioramaBaseW * 0.34 + rand() * (dioramaBaseW * 0.72);
      hz = cz - dioramaBaseD * 0.22 + rand() * (dioramaBaseD * 0.54);
      hy = shelfY + 0.125;
    } else if (band === 1) {
      // Mid-slope hillside houses
      hx = cx - dioramaBaseW * 0.1 + rand() * (dioramaBaseW * 0.54);
      hz = cz - dioramaBaseD * 0.06 + rand() * (dioramaBaseD * 0.44);
      hy = shelfY + 0.16;
    } else {
      // Upper hillside homes
      hx = cx + dioramaBaseW * 0.06 + rand() * (dioramaBaseW * 0.36);
      hz = cz + dioramaBaseD * 0.08 + rand() * (dioramaBaseD * 0.28);
      hy = shelfY + 0.195;
    }
    dummy.position.set(hx, hy, hz);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    const sx = 0.7 + rand() * 0.75;
    const sy = 0.65 + rand() * 0.8;
    const sz = 0.7 + rand() * 0.75;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    houses.setMatrixAt(i, dummy.matrix);
  }
  houses.instanceMatrix.needsUpdate = true;
  group.add(houses);

  // Perimeter light-wood frame rails around the glass top (also serve as highlight targets!)
  const frameThick = 0.13;
  const frameH = 0.095;
  const railFront = new THREE.Mesh(
    new THREE.BoxGeometry(innerW, frameH, frameThick),
    pineFrameMat
  );
  railFront.position.set(cx, tableH, cz + innerD / 2 - frameThick / 2);
  railFront.castShadow = true;

  const railBack = new THREE.Mesh(
    new THREE.BoxGeometry(innerW, frameH, frameThick),
    pineFrameMat
  );
  railBack.position.set(cx, tableH, cz - innerD / 2 + frameThick / 2);
  railBack.castShadow = true;

  const railLeft = new THREE.Mesh(
    new THREE.BoxGeometry(frameThick, frameH, innerD - frameThick * 2),
    pineFrameMat
  );
  railLeft.position.set(cx - innerW / 2 + frameThick / 2, tableH, cz);
  railLeft.castShadow = true;

  const railRight = new THREE.Mesh(
    new THREE.BoxGeometry(frameThick, frameH, innerD - frameThick * 2),
    pineFrameMat
  );
  railRight.position.set(cx + innerW / 2 - frameThick / 2, tableH, cz);
  railRight.castShadow = true;

  group.add(railFront, railBack, railLeft, railRight);
  highlightMeshes.push(railFront, railBack, railLeft, railRight);

  // Clear Glass Tabletop Pane (lets the Kubi diorama shine right through!)
  const glassPane = new THREE.Mesh(
    new THREE.BoxGeometry(innerW - frameThick * 1.7, 0.025, innerD - frameThick * 1.7),
    glassTopMat
  );
  glassPane.position.set(cx, tableH + 0.02, cz);
  group.add(glassPane);

  // Small light-wood chopstick case (箸入れ) & folded coaster resting neatly at the left edge (Photo 2!)
  const chopstickBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.07, 0.56),
    new THREE.MeshStandardMaterial({ color: '#e5c998', roughness: 0.65 })
  );
  chopstickBox.position.set(cx - innerW / 2 + 0.32, tableH + 0.068, cz + 0.16);
  chopstickBox.castShadow = true;
  const chopstickInner = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.03, 0.48),
    new THREE.MeshStandardMaterial({ color: '#f8f5ec', roughness: 0.5 })
  );
  chopstickInner.position.set(chopstickBox.position.x, tableH + 0.095, chopstickBox.position.z);
  group.add(chopstickBox, chopstickInner);

  // Crisp subtle ⑤ badge plaque tucked on the front-right wood frame corner
  const badgePlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.24),
    new THREE.MeshBasicMaterial({ map: createSignTexture('⑤', '#fffaf0', '#543218') })
  );
  badgePlate.rotation.x = -Math.PI / 2;
  badgePlate.position.set(cx + innerW / 2 - 0.28, tableH + 0.052, cz + innerD / 2 - 0.22);
  group.add(badgePlate);

  return { group, highlightMeshes };
}

/**
 * ② 3番テーブル窓際：昔ながらの白い角タイル張りレトロ流し台＋小物棚＋白い角型ファンヒーター（実店舗写真3準拠）
 * ※壁際に収めた純粋な背景装飾（動線非干渉・インタラクトなし）
 */
export function buildRetroTileSinkAndHeater(root: THREE.Group): void {
  const g = new THREE.Group();
  const tileMat = new THREE.MeshStandardMaterial({
    map: createRetroTileSinkTexture(2, 1),
    roughness: 0.42,
  });
  const tileInnerMat = new THREE.MeshStandardMaterial({
    map: createRetroTileSinkTexture(1, 1),
    color: '#e3dac8',
    roughness: 0.5,
  });
  const concreteLegMat = new THREE.MeshStandardMaterial({ color: '#9c988e', roughness: 0.92 });
  const splashMat = new THREE.MeshStandardMaterial({ color: '#c49d56', roughness: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#cfd8de', metalness: 0.82, roughness: 0.24 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#452b1a', roughness: 0.78 });

  // Positioned cleanly in the NW corner of Table ③'s gray doma bay (right beside the west lattice window!)
  const sx = 1.38;
  const sz = 17.34;

  // Two chunky gray concrete support legs + stone drain step below
  for (const dz of [-0.26, 0.26]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.14), concreteLegMat);
    leg.position.set(sx, 0.22, sz + dz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    g.add(leg);
  }
  const drainStone = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.26),
    new THREE.MeshStandardMaterial({ color: '#8f7d65', roughness: 0.94 })
  );
  drainStone.position.set(sx + 0.06, 0.07, sz);
  g.add(drainStone);

  // Retro boxy cream-white square-tiled sink basin (4 walls + tiled floor)
  const sinkBottom = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.78), tileInnerMat);
  sinkBottom.position.set(sx, 0.5, sz);
  sinkBottom.castShadow = true;
  g.add(sinkBottom);

  const wallFront = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.78), tileMat);
  wallFront.position.set(sx + 0.27, 0.67, sz);
  wallFront.castShadow = true;
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.78), tileMat);
  wallBack.position.set(sx - 0.27, 0.67, sz);
  const wallN = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.08), tileMat);
  wallN.position.set(sx, 0.67, sz - 0.35);
  wallN.castShadow = true;
  const wallS = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.08), tileMat);
  wallS.position.set(sx, 0.67, sz + 0.35);
  wallS.castShadow = true;
  g.add(wallFront, wallBack, wallN, wallS);

  // Ochre plaster splashback plate behind faucet
  const splash = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.55, 0.62), splashMat);
  splash.position.set(sx - 0.32, 1.04, sz);
  g.add(splash);

  // Silver faucet pipe sticking out from west wall over sink
  const pipeH = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 8), chromeMat);
  pipeH.rotation.z = Math.PI / 2;
  pipeH.position.set(sx - 0.16, 1.14, sz);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), chromeMat);
  spout.position.set(sx - 0.01, 1.09, sz);
  const tapHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.1), chromeMat);
  tapHandle.position.set(sx - 0.24, 1.2, sz);
  g.add(pipeH, spout, tapHandle);

  // Small dark-wood wall shelf above faucet holding tiny bottle & vintage yellow wax tin (Photo 3!)
  const miniShelf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.56), darkWoodMat);
  miniShelf.position.set(sx - 0.22, 1.56, sz);
  g.add(miniShelf);
  const tin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: '#d8b468', roughness: 0.45 })
  );
  tin.position.set(sx - 0.16, 1.52, sz - 0.12);
  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.052, 0.2, 8),
    new THREE.MeshStandardMaterial({ color: '#6b281c', roughness: 0.25 })
  );
  bottle.position.set(sx - 0.16, 1.53, sz + 0.12);
  g.add(tin, bottle);

  // White square kerosene fan heater (ファンヒーター) tucked neatly right next to the sink (Photo 3!)
  const heater = new THREE.Group();
  const hBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.48, 0.56),
    new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.35 })
  );
  hBody.position.y = 0.26;
  hBody.castShadow = true;
  const hBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.04, 0.62),
    new THREE.MeshStandardMaterial({ color: '#d9d3c7', roughness: 0.55 })
  );
  hBase.position.y = 0.02;
  const hVent = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.14, 0.44),
    new THREE.MeshStandardMaterial({ color: '#5c5952', roughness: 0.6 })
  );
  hVent.position.set(0.16, 0.16, 0);
  const hTopVent = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.03, 0.34),
    new THREE.MeshStandardMaterial({ color: '#33312e', roughness: 0.6 })
  );
  hTopVent.position.set(0, 0.5, 0);
  heater.add(hBody, hBase, hVent, hTopVent);
  heater.position.set(1.24, 0, 16.46);
  g.add(heater);

  root.add(g);
}

/**
 * ③ レジ付近の棚（島柑橘ジャム小瓶＋焼き菓子トレイ＋POP＋パンフレット）＆レジ窓の額縁・案内（実店舗写真4準拠）
 */
export function buildRichJamAndCookieShelf(
  root: THREE.Group,
  x: number,
  y: number,
  w: number,
  h: number,
  warmWoodMat: THREE.Material,
  darkWoodMat: THREE.Material
): void {
  const cx = x + w / 2;
  const cz = y + h / 2;

  // Antique low wooden chest shelf with dark drawer fronts
  const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.64, h - 0.1), warmWoodMat);
  body.position.set(cx, 0.32, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const topPlank = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.05, h - 0.04), darkWoodMat);
  topPlank.position.set(cx, 0.66, cz);
  root.add(topPlank);

  // Left end: rustic wooden baked-goods / cookie tray + cookies + 2 upright POP cards!
  const trayX = x + 0.56;
  const trayMat = new THREE.MeshStandardMaterial({ color: '#a87b4c', roughness: 0.78 });
  const cookieTray = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.64), trayMat);
  cookieTray.position.set(trayX, 0.72, cz);
  cookieTray.castShadow = true;
  root.add(cookieTray);

  const cookieMat = new THREE.MeshStandardMaterial({ color: '#c4833b', roughness: 0.72 });
  for (let i = 0; i < 4; i++) {
    const ck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.18), cookieMat);
    ck.position.set(trayX - 0.25 + i * 0.18, 0.78, cz + (i % 2 === 0 ? 0.06 : -0.08));
    ck.rotation.y = (i - 1.5) * 0.18;
    root.add(ck);
  }

  // Upright small white product POP cards
  const popMat = new THREE.MeshStandardMaterial({ color: '#fffcf4', roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const pop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.02), popMat);
    pop.position.set(x + 0.42 + i * 0.68, 0.76, cz + 0.34);
    pop.rotation.x = -0.26;
    root.add(pop);
  }

  // Dense neat rows of Osakishimojima citrus jam jars (orange, golden yellow, amber-brown + black/white lids!)
  const jamColors = ['#e88324', '#f5cb38', '#c46a22', '#f2a42e', '#d68224', '#e0b83a', '#9c5c26'];
  const blackCapMat = new THREE.MeshStandardMaterial({ color: '#2b2927', roughness: 0.4 });
  const whiteCapMat = new THREE.MeshStandardMaterial({ color: '#f7f3e8', roughness: 0.4 });

  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 7; i++) {
      const jx = x + 1.32 + i * 0.36;
      const jz = cz - 0.14 + row * 0.26;
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.09, 0.18, 10),
        new THREE.MeshStandardMaterial({
          color: jamColors[(i + row * 3) % jamColors.length],
          roughness: 0.26,
          metalness: 0.05,
        })
      );
      jar.position.set(jx, 0.77, jz);
      jar.castShadow = true;
      root.add(jar);

      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.088, 0.035, 10),
        i >= 5 ? whiteCapMat : blackCapMat
      );
      lid.position.set(jx, 0.875, jz);
      root.add(lid);
    }
  }

  // Flat-stacked colorful island pamphlets on lower front shelf lip
  const brochureColors = ['#5fa3c7', '#7ab562', '#f0a648', '#e66c5c', '#f5e8c4'];
  for (let i = 0; i < 5; i++) {
    const br = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.03, 0.26),
      new THREE.MeshStandardMaterial({ color: brochureColors[i], roughness: 0.75 })
    );
    br.position.set(x + 0.55 + i * 0.72, 0.38, cz + 0.36);
    br.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.08;
    root.add(br);
  }
}

/** 中くらいの棚＆玄関横パンフレット棚への島パンフレット・冊子・小瓶装飾 */
export function buildPamphletShelfDecor(
  root: THREE.Group,
  x: number,
  y: number,
  w: number,
  h: number,
  shelfHeight: number,
  isMediumShelf: boolean
): void {
  const cz = y + h / 2;
  const cols = ['#66a8cc', '#f0a848', '#78b862', '#e87868', '#f5e6b8', '#9886c9'];
  const count = Math.max(4, Math.floor(w * 2.2));
  for (let i = 0; i < count; i++) {
    const px = x + 0.32 + (i / count) * (w - 0.55);
    if (i % 2 === 0) {
      // Standing upright island booklet / sightseeing brochure
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.28, 0.04),
        new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.65 })
      );
      stand.position.set(px, shelfHeight + 0.14, cz - 0.08);
      stand.rotation.x = -0.18;
      stand.castShadow = true;
      root.add(stand);
    } else {
      // Flat stacked brochures
      const stack = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.055, 0.24),
        new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.7 })
      );
      stack.position.set(px, shelfHeight + 0.03, cz + 0.1);
      stack.rotation.y = 0.12;
      root.add(stack);
    }
  }
  if (isMediumShelf) {
    // Extra warm amber citrus bottle perched on the right end of medium shelf (Photo 4!)
    const bigJar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: '#f09224', roughness: 0.25 })
    );
    bigJar.position.set(x + w - 0.42, shelfHeight + 0.12, cz);
    bigJar.castShadow = true;
    root.add(bigJar);
  }
}

/** レジ窓の小さな額縁＆案内チラシ装飾（実店舗写真4準拠） */
export function buildRegisterWindowDecor(root: THREE.Group): void {
  // Small framed sketch of Mamena Shokudo mounted on the left upper white register window frame
  const frameTex = createMiniPosterTexture('frame');
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.48, 0.04),
    new THREE.MeshStandardMaterial({ map: frameTex, roughness: 0.5 })
  );
  frame.position.set(14.55, 1.48, 20.6);
  frame.castShadow = true;
  root.add(frame);

  // Two tiny white info flyers standing gently along the white window sill
  const noticeTex = createMiniPosterTexture('notice');
  const noticeMat = new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.65 });
  const flyer1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.025), noticeMat);
  flyer1.position.set(15.65, 0.98, 20.64);
  flyer1.rotation.x = -0.14;
  const flyer2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.025), noticeMat);
  flyer2.position.set(16.7, 0.96, 20.64);
  flyer2.rotation.x = -0.14;
  root.add(flyer1, flyer2);
}

/**
 * ④ 厨房南西・レジ横：「コーヒー用具置き場」インタラクトステーション（見取り図準拠）
 * ハンドドリップ用ガラスサーバー・ドリッパー・豆キャニスター瓶・白いマグカップ群
 */
export function buildCoffeeStationMesh(
  root: THREE.Group,
  x: number,
  y: number,
  w: number,
  h: number,
  stainlessMat: THREE.Material,
  warmWoodMat: THREE.Material
): THREE.Mesh[] {
  const cx = x + w / 2;
  const cz = y + h / 2;
  const highlightMeshes: THREE.Mesh[] = [];

  // Counter base + warm wood brewing top board
  const base = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.84, h - 0.08), stainlessMat);
  base.position.set(cx, 0.42, cz);
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);
  highlightMeshes.push(base);

  const topBoard = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.06, h - 0.04), warmWoodMat);
  topBoard.position.set(cx, 0.87, cz);
  topBoard.receiveShadow = true;
  root.add(topBoard);
  highlightMeshes.push(topBoard);

  // 1. Hand-drip Glass Coffee Server (rich dark coffee inside!) + Ceramic Dripper Cone
  const serverGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#e8f2f5',
    transparent: true,
    opacity: 0.45,
    roughness: 0.12,
  });
  const coffeeDarkMat = new THREE.MeshStandardMaterial({ color: '#2b160b', roughness: 0.2 });
  const dripperMat = new THREE.MeshStandardMaterial({ color: '#faf6ee', roughness: 0.35 });
  const darkHandleMat = new THREE.MeshStandardMaterial({ color: '#2e2a28', roughness: 0.5 });

  const serverZ = y + 0.55;
  const coffeeFill = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.14, 14), coffeeDarkMat);
  coffeeFill.position.set(cx + 0.05, 0.98, serverZ);
  const serverGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.24, 14), serverGlassMat);
  serverGlass.position.set(cx + 0.05, 1.03, serverZ);
  serverGlass.castShadow = true;
  const serverHandle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 6, 12), darkHandleMat);
  serverHandle.position.set(cx + 0.22, 1.04, serverZ);
  const dripperCone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.04, 0.16, 14), dripperMat);
  dripperCone.position.set(cx + 0.05, 1.22, serverZ);
  dripperCone.castShadow = true;
  root.add(coffeeFill, serverGlass, serverHandle, dripperCone);
  highlightMeshes.push(dripperCone);

  // 2. Gooseneck Pour-Over Kettle (黒い細口ケトル)
  const kettle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.13, 0.2, 12),
    new THREE.MeshStandardMaterial({ color: '#33363b', metalness: 0.65, roughness: 0.32 })
  );
  kettle.position.set(cx - 0.12, 1.0, y + 1.06);
  kettle.castShadow = true;
  root.add(kettle);

  // 3. Coffee Bean Canister Jars (glass jars filled with dark roasted beans + wood lids)
  for (let i = 0; i < 2; i++) {
    const jz = y + 1.46 + i * 0.28;
    const beans = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 10), coffeeDarkMat);
    beans.position.set(cx - 0.18, 1.0, jz);
    const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.035, 10), warmWoodMat);
    jarLid.position.set(cx - 0.18, 1.11, jz);
    root.add(beans, jarLid);
  }

  // 4. Crisp White Ceramic Coffee Mugs (3 mugs lined neatly on the east side)
  for (let i = 0; i < 3; i++) {
    const mz = y + 1.02 + i * 0.3;
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.14, 12), dripperMat);
    mug.position.set(cx + 0.18, 0.97, mz);
    mug.castShadow = true;
    root.add(mug);
  }

  // Crisp sign plate facing east into kitchen ("☕コーヒー")
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.26),
    new THREE.MeshBasicMaterial({ map: createSignTexture('☕コーヒー', '#fff6e8', '#542c10') })
  );
  sign.rotation.y = Math.PI / 2;
  sign.position.set(x + w - 0.02, 0.62, cz);
  root.add(sign);

  return highlightMeshes;
}
