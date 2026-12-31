import * as THREE from 'three';
import { MAP_COLS, MAP_ROWS } from '../../data/mapLayout';
import {
  createChalkboardSignTexture,
  createNorenTexture,
  createStoneWallTexture,
  createYakisugiWallTexture,
} from './textures';

/**
 * 実在の『まめな食堂』（広島県・大崎下島）周辺風景の軽量3Dジオラマ装飾
 * - 正面玄関側（南）：コンクリート踏み段、ミントグリーン柱、白3連のれん（「食」「まめな」「堂」）、
 *   控えめな瓦庇、木製A型黒板看板、アジサイの茂み、石垣の塀
 * - 左側面（西）：焼き杉外壁、エアコン室外機、積み重ねたオレンジ＆緑のみかん収穫コンテナ、
 *   横たわる丸太、島らしい丸みのある木々・草むら
 * - 右側面（東）：草むらと小さなオレンジ色の野花、軒下の収穫カゴ＆竹ぼうき、
 *   カーブする小道先の低木と離れの古民家シルエット
 * ※カメラ視界（斜め54°南から見下ろし）と店内操作を一切遮らない高さ・位置に設計
 */
export function buildMamenaExterior(root: THREE.Group): void {
  const exterior = new THREE.Group();

  const yakisugiMat = new THREE.MeshStandardMaterial({
    map: createYakisugiWallTexture(6, 1),
    roughness: 0.88,
  });
  const yakisugiShortMat = new THREE.MeshStandardMaterial({
    map: createYakisugiWallTexture(3, 1),
    roughness: 0.88,
  });
  const mintWoodMat = new THREE.MeshStandardMaterial({ color: '#b9d6c7', roughness: 0.62 });
  const kawaraTileMat = new THREE.MeshStandardMaterial({ color: '#585d63', roughness: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#473121', roughness: 0.82 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#d0cdc3', roughness: 0.88 });
  const stoneWallMat = new THREE.MeshStandardMaterial({
    map: createStoneWallTexture(5, 1),
    roughness: 0.9,
  });
  const orangeCrateMat = new THREE.MeshStandardMaterial({ color: '#e67d2e', roughness: 0.62 });
  const greenCrateMat = new THREE.MeshStandardMaterial({ color: '#5e9650', roughness: 0.65 });
  const acBodyMat = new THREE.MeshStandardMaterial({ color: '#e6e1d5', roughness: 0.55 });
  const acGrilleMat = new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.7 });

  // =========================================================================
  // 0. Exterior Yakisugi (charred cedar) lower cladding on West / East / South outer walls
  //    (Aligned cleanly below window sills so mint-green lattice panes & doors stay unobstructed!)
  // =========================================================================
  const westSiding = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, MAP_ROWS - 0.6), yakisugiMat);
  westSiding.position.set(-0.03, 0.24, MAP_ROWS / 2);
  westSiding.receiveShadow = true;
  exterior.add(westSiding);

  // East wall: continuous low yakisugi dado under window + taller yakisugi cladding on solid sections (Photo 2)
  const eastSidingLow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, MAP_ROWS - 0.6), yakisugiMat);
  eastSidingLow.position.set(MAP_COLS + 0.03, 0.24, MAP_ROWS / 2);
  eastSidingLow.receiveShadow = true;
  exterior.add(eastSidingLow);

  const eastSolidMid = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.96, 6.8), yakisugiShortMat);
  eastSolidMid.position.set(MAP_COLS + 0.035, 0.48, 10.5);
  eastSolidMid.receiveShadow = true;
  const eastSolidSouth = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.96, 10.5), yakisugiShortMat);
  eastSolidSouth.position.set(MAP_COLS + 0.035, 0.48, 24.3);
  eastSolidSouth.receiveShadow = true;
  exterior.add(eastSolidMid, eastSolidSouth);

  // South outer yakisugi skirt (low dado below south lattice window on left, full sill on right solid wall)
  const southSidingL = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.22, 0.06), yakisugiShortMat);
  southSidingL.position.set(4.9, 0.11, MAP_ROWS + 0.03);
  exterior.add(southSidingL);

  const southSidingR = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.42, 0.06), yakisugiShortMat);
  southSidingR.position.set(17.9, 0.21, MAP_ROWS + 0.03);
  exterior.add(southSidingR);

  // =========================================================================
  // 1. SOUTH FRONT ENTRANCE (Photo 4): Concrete Step, Mint Posts, 3-Panel Noren, Chalkboard, Hydrangea, Stone Wall
  // =========================================================================
  // Concrete porch slab & low front step
  const porchSlab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 1.9), concreteMat);
  porchSlab.position.set(12.0, -0.07, 30.85);
  porchSlab.receiveShadow = true;
  exterior.add(porchSlab);

  const frontStep = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.09, 0.55), concreteMat);
  frontStep.position.set(12.0, -0.12, 32.0);
  frontStep.receiveShadow = true;
  exterior.add(frontStep);

  // Mint-green porch posts (compact height 1.28 so camera sees cleanly over porch into entrance!)
  const postGeo = new THREE.BoxGeometry(0.14, 1.28, 0.14);
  const postL = new THREE.Mesh(postGeo, mintWoodMat);
  postL.position.set(10.25, 0.65, 31.35);
  postL.castShadow = true;
  const postR = new THREE.Mesh(postGeo, mintWoodMat);
  postR.position.set(13.75, 0.65, 31.35);
  postR.castShadow = true;
  exterior.add(postL, postR);

  // Mint-green lintel beam & bamboo noren pole
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.12, 0.16), mintWoodMat);
  lintel.position.set(12.0, 1.28, 31.35);
  lintel.castShadow = true;
  exterior.add(lintel);

  // Low-profile kawara tile awning eaves lip tucked behind the noren pole so all 3 noren panels read cleanly!
  const eaveLip = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.1, 0.44), kawaraTileMat);
  eaveLip.position.set(12.0, 1.34, 30.92);
  eaveLip.rotation.x = 0.16;
  eaveLip.castShadow = true;
  exterior.add(eaveLip);

  // Iconic White 3-Panel Noren: 「食」「まめな」「堂」
  const norenTex = createNorenTexture();
  const norenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.25, 0.96),
    new THREE.MeshStandardMaterial({
      map: norenTex,
      transparent: true,
      alphaTest: 0.2,
      side: THREE.DoubleSide,
      roughness: 0.85,
    })
  );
  norenMesh.position.set(12.0, 0.84, 31.48);
  // Gently angled toward the elevated 54° diorama camera so 「食」「まめな」「堂」 reads crisply!
  norenMesh.rotation.x = -0.52;
  norenMesh.castShadow = true;
  exterior.add(norenMesh);

  // Wooden A-Frame Chalkboard Menu Sign (「まめなごはん」) beside right porch post
  const signGroup = new THREE.Group();
  const signTex = createChalkboardSignTexture();
  const frontBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.88, 0.045),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.78 })
  );
  frontBoard.position.set(0, 0.44, 0.12);
  frontBoard.rotation.x = -0.22;
  frontBoard.castShadow = true;
  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.86, 0.04), darkWoodMat);
  backBoard.position.set(0, 0.43, -0.12);
  backBoard.rotation.x = 0.22;
  signGroup.add(frontBoard, backBoard);
  signGroup.position.set(14.35, -0.04, 31.6);
  signGroup.rotation.y = -0.18;
  exterior.add(signGroup);

  // Hydrangea bush (アジサイ) blooming beside the right side of the porch
  const hydrangea = createFlowerShrub(
    ['#a37ec2', '#d482a8', '#7ba4d9', '#c48db8', '#8d96d6'],
    '#3e6e38',
    1.0
  );
  hydrangea.position.set(15.35, -0.1, 31.05);
  exterior.add(hydrangea);

  // Low wild greenery tuft near the left porch corner
  const frontLeftBush = createFlowerShrub(['#d9e69a', '#eef2b8'], '#4c783c', 0.65);
  frontLeftBush.position.set(8.6, -0.14, 31.25);
  exterior.add(frontLeftBush);

  // Traditional ashlar stone masonry wall (石垣の塀) along the south-east side
  const stoneWall = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.88, 0.36), stoneWallMat);
  stoneWall.position.set(19.8, 0.28, 31.15);
  stoneWall.castShadow = true;
  stoneWall.receiveShadow = true;
  exterior.add(stoneWall);

  const stoneCap = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.09, 0.44), concreteMat);
  stoneCap.position.set(19.8, 0.76, 31.15);
  exterior.add(stoneCap);

  // =========================================================================
  // 2. WEST SIDE (Photo 3): AC Outdoor Units, Mikan Crates, Fallen Log, Island Trees & Grass
  // =========================================================================
  const addAcUnit = (x: number, z: number) => {
    const ac = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.82), acBodyMat);
    box.position.y = 0.32;
    box.castShadow = true;
    box.receiveShadow = true;
    ac.add(box);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14), acGrilleMat);
    fan.rotation.z = Math.PI / 2;
    fan.position.set(-0.235, 0.34, 0.08);
    ac.add(fan);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), acBodyMat);
    pipe.position.set(0.18, 0.72, -0.34);
    ac.add(pipe);
    ac.position.set(x, -0.15, z);
    exterior.add(ac);
  };
  addAcUnit(-0.62, 14.4);
  addAcUnit(-0.62, 20.6);

  // Stacked orange & green mikan harvest crates (みかん収穫コンテナ)
  const addCrate = (x: number, y: number, z: number, mat: THREE.Material, rotY = 0) => {
    const cr = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.76), mat);
    cr.position.set(x, y, z);
    cr.rotation.y = rotY;
    cr.castShadow = true;
    cr.receiveShadow = true;
    exterior.add(cr);
  };
  addCrate(-1.02, 0.02, 16.9, greenCrateMat, 0.06);
  addCrate(-1.02, 0.38, 16.92, orangeCrateMat, -0.05);
  addCrate(-1.04, 0.74, 16.88, orangeCrateMat, 0.09);
  addCrate(-1.02, 0.02, 17.78, orangeCrateMat, -0.06);
  addCrate(-1.02, 0.38, 17.76, greenCrateMat, 0.05);

  // Weathered fallen log (横たわる丸太) along the west dirt-gravel path
  const logMat = new THREE.MeshStandardMaterial({ color: '#9c8c76', roughness: 0.92 });
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 2.75, 10), logMat);
  log.rotation.z = Math.PI / 2;
  log.rotation.y = 1.24;
  log.position.set(-2.35, 0.02, 22.1);
  log.castShadow = true;
  log.receiveShadow = true;
  exterior.add(log);

  // Natural grass clumps scattered organically along the west path edges
  const grassTuftMat = new THREE.MeshStandardMaterial({ color: '#5b823b', roughness: 0.9 });
  const grassTuftLight = new THREE.MeshStandardMaterial({ color: '#789e4b', roughness: 0.88 });
  const westGrassCoords: [number, number, number][] = [
    [-1.4, 8.5, 0.9],
    [-3.6, 11.2, 1.15],
    [-1.6, 15.8, 0.85],
    [-3.9, 17.6, 1.2],
    [-1.5, 24.4, 0.95],
    [-3.8, 25.8, 1.1],
    [-2.4, 28.6, 1.0],
    [-4.2, 5.2, 1.1],
  ];
  for (const [gx, gz, sc] of westGrassCoords) {
    const tuft = createGrassTuft(sc > 1 ? grassTuftMat : grassTuftLight, sc);
    tuft.position.set(gx, -0.15, gz);
    exterior.add(tuft);
  }

  // Rounded island trees & shrubs framing the far west garden margin (x = -5.5..-9.0)
  const westTrees: [number, number, number, string][] = [
    [-5.8, 4.5, 1.05, '#467338'],
    [-7.6, 9.2, 1.25, '#3b6630'],
    [-5.6, 14.2, 0.95, '#598742'],
    [-7.4, 19.8, 1.2, '#426e34'],
    [-5.8, 24.6, 1.0, '#629148'],
    [-7.8, 28.5, 1.1, '#4c7a3b'],
  ];
  for (const [tx, tz, sc, col] of westTrees) {
    const tree = createIslandTree(sc, col);
    tree.position.set(tx, -0.16, tz);
    exterior.add(tree);
  }

  // =========================================================================
  // 3. EAST SIDE (Photo 2): Grass & Orange Wildflowers, Harvest Basket & Brooms, Shrubs, Distant Kominka Annex
  // =========================================================================
  // Wooden planter trough + orange harvest basket + leaning bamboo brooms under east eaves
  const planter = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.38, 1.6), darkWoodMat);
  planter.position.set(22.65, 0.02, 22.8);
  planter.castShadow = true;
  exterior.add(planter);

  addCrate(22.66, 0.38, 22.55, orangeCrateMat, 0.08);

  // Leaning bamboo broom & garden handle
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#c4a66a', roughness: 0.85 });
  const broomHeadMat = new THREE.MeshStandardMaterial({ color: '#7a5c36', roughness: 0.95 });
  const handle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1.58, 6), bambooMat);
  handle1.position.set(22.62, 0.64, 23.85);
  handle1.rotation.z = -0.26;
  handle1.rotation.x = 0.14;
  const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 8), broomHeadMat);
  bristles.position.set(22.84, 0.06, 23.95);
  bristles.rotation.z = -0.26;
  const handle2 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.4, 6), concreteMat);
  handle2.position.set(22.64, 0.58, 23.62);
  handle2.rotation.z = -0.22;
  exterior.add(handle1, bristles, handle2);

  // Wild grass tufts & cheerful little orange cosmos wildflowers along the east grass verge
  const eastFlowerCoords: [number, number][] = [
    [23.2, 25.4],
    [24.1, 23.8],
    [23.5, 21.6],
    [24.4, 19.2],
    [23.3, 17.4],
    [24.2, 15.1],
    [23.1, 27.6],
  ];
  for (const [fx, fz] of eastFlowerCoords) {
    const patch = createFlowerShrub(['#f28424', '#ff9f2e', '#f56e1d'], '#547d38', 0.55);
    patch.position.set(fx, -0.15, fz);
    exterior.add(patch);
  }

  // Rounded shrubs along the curving concrete lane (Photo 2 mid-ground)
  const laneShrub1 = createFlowerShrub(['#f5f2e6', '#ffffff'], '#355c2e', 1.15);
  laneShrub1.position.set(25.2, -0.14, 11.8);
  const laneShrub2 = createGrassTuft(grassTuftMat, 1.35);
  laneShrub2.position.set(24.5, -0.14, 13.4);
  exterior.add(laneShrub1, laneShrub2);

  // Distant traditional kominka annex silhouette (離れの古民家・遠景飾り, Photo 2!)
  const annex = createDistantKominkaAnnex(yakisugiShortMat, kawaraTileMat, darkWoodMat);
  annex.position.set(27.8, -0.15, 7.6);
  annex.rotation.y = -0.14;
  exterior.add(annex);

  // Gentle eastern backdrop trees beyond the lane (never obstructing the kitchen!)
  const eastTrees: [number, number, number, string][] = [
    [32.2, 12.0, 1.15, '#4c7538'],
    [31.5, 20.5, 1.05, '#5a823f'],
    [30.5, 27.5, 0.95, '#466e35'],
  ];
  for (const [tx, tz, sc, col] of eastTrees) {
    const tree = createIslandTree(sc, col);
    tree.position.set(tx, -0.16, tz);
    exterior.add(tree);
  }

  root.add(exterior);
}

function createGrassTuft(mat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const blobs: [number, number, number, number][] = [
    [0, 0.14, 0, 0.34],
    [-0.22, 0.11, 0.12, 0.24],
    [0.24, 0.12, -0.1, 0.26],
  ];
  for (const [x, y, z, r] of blobs) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), mat);
    m.scale.set(1.1, 0.65, 1.0);
    m.position.set(x, y, z);
    g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

function createFlowerShrub(
  bloomColors: string[],
  leafColor: string,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.85 });
  const bush1 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 7), leafMat);
  bush1.scale.set(1.2, 0.72, 1.1);
  bush1.position.set(0, 0.24, 0);
  bush1.castShadow = true;
  g.add(bush1);

  const bush2 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 6), leafMat);
  bush2.scale.set(1.1, 0.75, 1.0);
  bush2.position.set(0.28, 0.2, 0.14);
  g.add(bush2);

  bloomColors.forEach((col, i) => {
    const ang = (i / bloomColors.length) * Math.PI * 2 + 0.3;
    const dist = 0.18 + (i % 2) * 0.18;
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 7, 6),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.65 })
    );
    fl.position.set(Math.cos(ang) * dist, 0.42 + (i % 2) * 0.1, Math.sin(ang) * dist);
    g.add(fl);
  });

  g.scale.setScalar(scale);
  return g;
}

function createIslandTree(scale: number, foliageColor: string): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4e37', roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.82 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.55, 8), trunkMat);
  trunk.position.y = 0.78;
  trunk.castShadow = true;
  g.add(trunk);

  const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 8), leafMat);
  crown1.scale.set(1.05, 0.85, 1.05);
  crown1.position.set(0, 1.95, 0);
  crown1.castShadow = true;
  g.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 7), leafMat);
  crown2.position.set(0.55, 1.72, 0.32);
  g.add(crown2);

  g.scale.setScalar(scale);
  return g;
}

function createDistantKominkaAnnex(
  yakisugiMat: THREE.Material,
  roofMat: THREE.Material,
  trimMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const plasterMat = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.88 });

  // Ground floor: dark cedar lower + white plaster upper
  const lower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 3.4), yakisugiMat);
  lower.position.y = 0.525;
  lower.castShadow = true;
  g.add(lower);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(4.36, 1.0, 3.36), plasterMat);
  upper.position.y = 1.52;
  g.add(upper);

  // First-floor kawara hip roof
  const roof1 = new THREE.Mesh(new THREE.ConeGeometry(3.55, 0.85, 4), roofMat);
  roof1.rotation.y = Math.PI / 4;
  roof1.position.y = 2.42;
  roof1.castShadow = true;
  g.add(roof1);

  // Second-story loft & top kawara roof
  const loft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 2.2), yakisugiMat);
  loft.position.y = 3.0;
  g.add(loft);

  const shoji = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.56), plasterMat);
  shoji.position.set(0, 3.05, 1.11);
  g.add(shoji);

  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(2.3, 0.72, 4), roofMat);
  roof2.rotation.y = Math.PI / 4;
  roof2.position.y = 3.82;
  g.add(roof2);

  // Subtle wooden X-rail verandah silhouette facing the lane
  const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), trimMat);
  rail.position.set(0, 0.72, 1.78);
  g.add(rail);

  return g;
}
