import * as THREE from 'three';
import type { DailyMenu, KitchenTray, PlayerCarryItem } from '../../types/game';

/**
 * 3Dミニチュア料理・おぼん・食器メッシュビルダー
 * 調理台のおぼん、テーブルの上の湯呑み・定食・食後皿、プレイヤーが持つミニチュアを立体表現。
 */

export interface TrayVisualGroup {
  root: THREE.Group;
  saladGroup: THREE.Group;
  dressingDots: THREE.Group;
  kobachiGroup: THREE.Group;
  soupGroup: THREE.Group;
  soupLiquid: THREE.Mesh;
  mainGroup: THREE.Group;
  mainFood: THREE.Mesh;
  glowRing: THREE.Mesh;
}

const woodTrayMat = new THREE.MeshStandardMaterial({ color: '#9c6638', roughness: 0.72 });
const ceramicWhiteMat = new THREE.MeshStandardMaterial({ color: '#faf6ee', roughness: 0.35 });
const ceramicDarkMat = new THREE.MeshStandardMaterial({ color: '#4c3220', roughness: 0.4 });
const teaLiquidMat = new THREE.MeshStandardMaterial({ color: '#6ea34e', roughness: 0.25 });
const saladLeafMat = new THREE.MeshStandardMaterial({ color: '#69b34c', roughness: 0.65 });
const saladTomatoMat = new THREE.MeshStandardMaterial({ color: '#e65b3c', roughness: 0.4 });
const dressingMat = new THREE.MeshStandardMaterial({
  color: '#f5be36',
  emissive: '#a66b0a',
  emissiveIntensity: 0.3,
  roughness: 0.25,
});
const kobachiFoodMat = new THREE.MeshStandardMaterial({ color: '#8f5d32', roughness: 0.65 });

// Shared low-poly pudding geometries & materials (zero per-frame allocation!)
const puddingPlateGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.025, 12);
const puddingBodyGeo = new THREE.CylinderGeometry(0.088, 0.132, 0.13, 12);
const puddingCaramelGeo = new THREE.CylinderGeometry(0.091, 0.098, 0.032, 12);
const puddingPoolGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.008, 12);
const puddingBodyMat = new THREE.MeshStandardMaterial({ color: '#f5cc58', roughness: 0.34 });
const puddingCaramelMat = new THREE.MeshStandardMaterial({ color: '#6e300d', roughness: 0.22 });

export function createTeacupMesh(): THREE.Group {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.085, 0.16, 12),
    ceramicWhiteMat
  );
  cup.position.y = 0.08;
  cup.castShadow = true;
  g.add(cup);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.113, 0.103, 0.03, 12),
    new THREE.MeshStandardMaterial({ color: '#5c8252', roughness: 0.5 })
  );
  stripe.position.y = 0.11;
  g.add(stripe);

  const tea = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 12), teaLiquidMat);
  tea.position.y = 0.15;
  g.add(tea);
  return g;
}

export function createSaladBowlMesh(dressed: boolean): {
  group: THREE.Group;
  dressingDots: THREE.Group;
} {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.1, 0.1, 12),
    ceramicWhiteMat
  );
  bowl.position.y = 0.05;
  bowl.castShadow = true;
  g.add(bowl);

  // Leafy greens mound
  const offsets: [number, number, number, number][] = [
    [0, 0.11, 0, 0.09],
    [-0.06, 0.1, 0.04, 0.065],
    [0.06, 0.1, -0.03, 0.07],
    [0.03, 0.11, 0.06, 0.06],
  ];
  for (const [x, y, z, r] of offsets) {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), saladLeafMat);
    leaf.position.set(x, y, z);
    g.add(leaf);
  }
  const mikan = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), saladTomatoMat);
  mikan.position.set(-0.03, 0.16, -0.02);
  g.add(mikan);

  // Golden dressing drizzle droplets (visible once dressed!)
  const dressingDots = new THREE.Group();
  const dotPos: [number, number, number][] = [
    [0.02, 0.18, 0.02],
    [-0.04, 0.17, 0.05],
    [0.05, 0.16, -0.04],
    [0.0, 0.19, -0.01],
  ];
  for (const [x, y, z] of dotPos) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), dressingMat);
    drop.position.set(x, y, z);
    dressingDots.add(drop);
  }
  dressingDots.visible = dressed;
  g.add(dressingDots);

  return { group: g, dressingDots };
}

export function createKobachiMesh(): THREE.Group {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.09, 0.11, 10),
    new THREE.MeshStandardMaterial({ color: '#6b7e8c', roughness: 0.45 })
  );
  bowl.position.y = 0.055;
  bowl.castShadow = true;
  g.add(bowl);

  const food = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), kobachiFoodMat);
  food.scale.set(1, 0.55, 1);
  food.position.y = 0.11;
  g.add(food);
  return g;
}

export function createSoupBowlMesh(soupColor = '#e0a548'): {
  group: THREE.Group;
  liquid: THREE.Mesh;
} {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.09, 0.12, 12),
    ceramicDarkMat
  );
  bowl.position.y = 0.06;
  bowl.castShadow = true;
  g.add(bowl);

  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.125, 0.02, 12),
    new THREE.MeshStandardMaterial({ color: soupColor, roughness: 0.25 })
  );
  liquid.position.y = 0.115;
  g.add(liquid);
  return { group: g, liquid };
}

export function createDirtyDishesMesh(): THREE.Group {
  const g = new THREE.Group();
  const plateMat = new THREE.MeshStandardMaterial({ color: '#e5dfd2', roughness: 0.55 });
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.04, 14), plateMat);
  p1.position.y = 0.02;
  p1.castShadow = true;
  g.add(p1);

  const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.04, 14), ceramicWhiteMat);
  p2.position.set(0.02, 0.065, -0.01);
  p2.rotation.z = 0.08;
  p2.castShadow = true;
  g.add(p2);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.09, 10), ceramicDarkMat);
  bowl.position.set(-0.04, 0.12, 0.02);
  bowl.rotation.z = -0.14;
  bowl.castShadow = true;
  g.add(bowl);
  return g;
}

export function createCleanDishesMesh(): THREE.Group {
  const g = new THREE.Group();
  const gleamMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#cceeff',
    emissiveIntensity: 0.25,
    roughness: 0.18,
  });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.04, 14), gleamMat);
    p.position.y = 0.025 + i * 0.048;
    p.castShadow = true;
    g.add(p);
  }
  return g;
}

/** ハンドドリップの淹れたてホットコーヒーマグカップ */
export function createCoffeeMugMesh(): THREE.Group {
  const g = new THREE.Group();
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.095, 0.17, 14),
    ceramicWhiteMat
  );
  mug.position.y = 0.085;
  mug.castShadow = true;
  g.add(mug);

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.015, 6, 10),
    ceramicWhiteMat
  );
  handle.position.set(0.11, 0.09, 0);
  g.add(handle);

  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.092, 0.092, 0.02, 14),
    new THREE.MeshStandardMaterial({ color: '#331a0d', roughness: 0.22 })
  );
  coffee.position.y = 0.16;
  g.add(coffee);

  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.12, 0.02, 14),
    ceramicWhiteMat
  );
  saucer.position.y = 0.01;
  g.add(saucer);
  return g;
}

/** 苺のショートケーキ（食後カフェ＆右冷蔵庫） */
export function createCakeSliceMesh(): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.14, 0.025, 14),
    ceramicWhiteMat
  );
  plate.position.y = 0.012;
  plate.castShadow = true;
  g.add(plate);

  const spongeMat = new THREE.MeshStandardMaterial({ color: '#f7d894', roughness: 0.68 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#fffcf5', roughness: 0.45 });
  const berryMat = new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.35 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.15), spongeMat);
  base.position.y = 0.075;
  base.castShadow = true;
  const creamMid = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.03, 0.155), creamMat);
  creamMid.position.y = 0.078;
  const creamTop = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.035, 0.155), creamMat);
  creamTop.position.y = 0.138;
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), berryMat);
  berry.scale.set(0.95, 1.18, 0.95);
  berry.position.y = 0.185;
  g.add(base, creamMid, creamTop, berry);
  return g;
}

/** 手作りプリン（皿＋台形プリン＋カラメル層の超軽量ローポリメッシュ・ジオメトリ共有） */
export function createPuddingMesh(): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(puddingPlateGeo, ceramicWhiteMat);
  plate.position.y = 0.012;
  plate.castShadow = true;

  const pool = new THREE.Mesh(puddingPoolGeo, puddingCaramelMat);
  pool.position.y = 0.027;

  const body = new THREE.Mesh(puddingBodyGeo, puddingBodyMat);
  body.position.y = 0.092;
  body.castShadow = true;

  const cap = new THREE.Mesh(puddingCaramelGeo, puddingCaramelMat);
  cap.position.y = 0.155;

  g.add(plate, pool, body, cap);
  return g;
}

/** コーヒー＆手作りプリンの食後カフェセットおぼん */
export function createCafePuddingSetMesh(): THREE.Group {
  const g = new THREE.Group();
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.34), woodTrayMat);
  tray.position.y = 0.018;
  tray.castShadow = true;
  g.add(tray);

  const mug = createCoffeeMugMesh();
  mug.position.set(-0.14, 0.035, 0);
  mug.scale.setScalar(0.88);
  const pud = createPuddingMesh();
  pud.position.set(0.13, 0.035, 0);
  pud.scale.setScalar(0.88);
  g.add(mug, pud);
  return g;
}

/** コーヒー＆ケーキの食後カフェセットおぼん */
export function createCafeSetMesh(): THREE.Group {
  const g = new THREE.Group();
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.34), woodTrayMat);
  tray.position.y = 0.018;
  tray.castShadow = true;
  g.add(tray);

  const mug = createCoffeeMugMesh();
  mug.position.set(-0.14, 0.035, 0);
  mug.scale.setScalar(0.88);
  const cake = createCakeSliceMesh();
  cake.position.set(0.13, 0.035, 0);
  cake.scale.setScalar(0.88);
  g.add(mug, cake);
  return g;
}

/** 季節限定イベントメニューの特製お椀／お皿ミニチュア */
export function createEventDishMesh(color = '#d98a36'): THREE.Group {
  const g = new THREE.Group();
  const tray = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.035, 0.44),
    new THREE.MeshStandardMaterial({ color: '#7d2f24', roughness: 0.42 })
  );
  tray.position.y = 0.018;
  tray.castShadow = true;
  g.add(tray);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.12, 0.13, 14),
    new THREE.MeshStandardMaterial({ color: '#382219', roughness: 0.35 })
  );
  bowl.position.y = 0.1;
  bowl.castShadow = true;
  g.add(bowl);

  const filling = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.155, 0.04, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4 })
  );
  filling.position.y = 0.16;
  g.add(filling);

  const accent = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 8, 8),
    new THREE.MeshStandardMaterial({ color: '#ffd147', emissive: '#9e6800', emissiveIntensity: 0.25 })
  );
  accent.position.set(0.04, 0.195, -0.02);
  g.add(accent);
  return g;
}

/** 島みかん（皮むき段階 0→1→2 が3Dで分かるミニチュア） */
export function createMikanCarryMesh(peelStage: 0 | 1 | 2): THREE.Group {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f28518', roughness: 0.45 });
  const pulpMat = new THREE.MeshStandardMaterial({ color: '#ffb53d', roughness: 0.35 });
  const pithMat = new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.7 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4c8f3a', roughness: 0.6 });

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 14, 12),
    peelStage === 2 ? pulpMat : skinMat
  );
  body.scale.set(1.08, 0.88, 1.08);
  body.position.y = 0.15;
  body.castShadow = true;
  g.add(body);

  if (peelStage === 0) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.05, 6), leafMat);
    stem.position.y = 0.29;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.015, 0.05), leafMat);
    leaf.position.set(0.06, 0.3, 0);
    leaf.rotation.z = 0.28;
    g.add(stem, leaf);
  } else {
    // White pith ring & splayed orange peel petals
    const petals = peelStage === 1 ? 2 : 4;
    for (let i = 0; i < petals; i++) {
      const ang = (i / petals) * Math.PI * 2 + 0.4;
      const petal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.15), skinMat);
      petal.position.set(Math.cos(ang) * 0.15, 0.09, Math.sin(ang) * 0.15);
      petal.rotation.y = -ang;
      petal.rotation.x = 0.55;
      g.add(petal);
    }
    const pith = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), pithMat);
    pith.scale.set(1, 0.6, 1);
    pith.position.y = 0.23;
    g.add(pith);
  }
  return g;
}

/** 食べ終わったあとにテーブルにちょこんと並ぶ小さなみかんの皮 */
export function createMikanPeelClusterMesh(): THREE.Group {
  const g = new THREE.Group();
  const outerMat = new THREE.MeshStandardMaterial({ color: '#f08218', roughness: 0.55 });
  const innerMat = new THREE.MeshStandardMaterial({ color: '#faebd2', roughness: 0.78 });
  const pieces: [number, number, number, number][] = [
    [-0.08, 0.02, -0.04, 0.4],
    [0.07, 0.02, -0.03, -0.7],
    [0.0, 0.025, 0.07, 1.3],
    [0.11, 0.02, 0.05, 2.1],
  ];
  for (const [x, y, z, ry] of pieces) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.06), outerMat);
    p.position.set(x, y, z);
    p.rotation.y = ry;
    p.rotation.z = 0.24;
    p.castShadow = true;
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.045), innerMat);
    inner.position.set(x, y + 0.012, z);
    inner.rotation.y = ry;
    inner.rotation.z = 0.24;
    g.add(p, inner);
  }
  return g;
}

/** 調理台や配膳テーブルに置くフルミニチュアおぼん */
export function createTrayVisual(): TrayVisualGroup {
  const root = new THREE.Group();

  // Wooden tray base + raised rim
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.62), woodTrayMat);
  base.position.y = 0.02;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const rimMat = new THREE.MeshStandardMaterial({ color: '#7a4b25', roughness: 0.78 });
  const rimF = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.03), rimMat);
  rimF.position.set(0, 0.04, 0.305);
  const rimB = rimF.clone();
  rimB.position.z = -0.305;
  const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.64), rimMat);
  rimL.position.set(-0.38, 0.04, 0);
  const rimR = rimL.clone();
  rimR.position.x = 0.38;
  root.add(rimF, rimB, rimL, rimR);

  // Salad (back-left)
  const { group: saladGroup, dressingDots } = createSaladBowlMesh(false);
  saladGroup.position.set(-0.19, 0.04, -0.12);
  saladGroup.visible = false;
  root.add(saladGroup);

  // Kobachi (back-left alt)
  const kobachiGroup = createKobachiMesh();
  kobachiGroup.position.set(-0.19, 0.04, -0.12);
  kobachiGroup.visible = false;
  root.add(kobachiGroup);

  // Soup (back-right)
  const { group: soupGroup, liquid: soupLiquid } = createSoupBowlMesh();
  soupGroup.position.set(0.19, 0.04, -0.12);
  soupGroup.visible = false;
  root.add(soupGroup);

  // Main dish plate (front-center)
  const mainGroup = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.17, 0.04, 16),
    ceramicWhiteMat
  );
  plate.scale.set(1.25, 1, 0.85);
  plate.position.y = 0.02;
  plate.castShadow = true;
  mainGroup.add(plate);

  const mainFood = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.09, 0.17),
    new THREE.MeshStandardMaterial({ color: '#d4863b', roughness: 0.55 })
  );
  mainFood.position.y = 0.08;
  mainFood.castShadow = true;
  mainGroup.add(mainFood);

  // Lemon garnish slice!
  const lemon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10),
    new THREE.MeshStandardMaterial({ color: '#f5dc4c', roughness: 0.4 })
  );
  lemon.position.set(0.12, 0.06, 0.04);
  lemon.rotation.z = 0.25;
  mainGroup.add(lemon);

  mainGroup.position.set(0, 0.04, 0.13);
  mainGroup.visible = false;
  root.add(mainGroup);

  // Golden ready halo ring
  const glowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.47, 24),
    new THREE.MeshBasicMaterial({
      color: '#ffca3a',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    })
  );
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.015;
  glowRing.visible = false;
  root.add(glowRing);

  return {
    root,
    saladGroup,
    dressingDots,
    kobachiGroup,
    soupGroup,
    soupLiquid,
    mainGroup,
    mainFood,
    glowRing,
  };
}

export function syncTrayVisual(
  vis: TrayVisualGroup,
  tray: KitchenTray,
  menu: DailyMenu,
  timeNow: number
): void {
  const isSalad = tray.sideState === 'salad_undressed' || tray.sideState === 'salad_dressed';
  vis.saladGroup.visible = isSalad;
  vis.dressingDots.visible = tray.sideState === 'salad_dressed';
  vis.kobachiGroup.visible = tray.sideState === 'kobachi_done';

  vis.soupGroup.visible = tray.hasSoup;
  (vis.soupLiquid.material as THREE.MeshStandardMaterial).color.set(menu.soupColor);

  vis.mainGroup.visible = tray.hasMain;
  const lunch = tray.menuChoice === 'A' ? menu.lunchA : menu.lunchB;
  (vis.mainFood.material as THREE.MeshStandardMaterial).color.set(lunch.mainColor);

  const complete =
    (tray.sideState === 'salad_dressed' || tray.sideState === 'kobachi_done') &&
    tray.hasSoup &&
    tray.hasMain;
  vis.glowRing.visible = complete;
  if (complete) {
    const s = 1 + Math.sin(timeNow * 6) * 0.08;
    vis.glowRing.scale.set(s, s, 1);
  }
}

/** プレイヤーが手に持つ 3D ミニチュアプロップを生成 */
export function buildCarryPropGroup(carry: PlayerCarryItem, menu: DailyMenu): THREE.Group | null {
  switch (carry.kind) {
    case 'empty':
      return null;
    case 'tea': {
      const g = createTeacupMesh();
      g.scale.setScalar(1.45);
      return g;
    }
    case 'mikan': {
      const m = createMikanCarryMesh(carry.peelStage);
      m.scale.setScalar(1.3);
      return m;
    }
    case 'event_dish': {
      const e = createEventDishMesh(carry.color);
      e.scale.setScalar(1.18);
      return e;
    }
    case 'coffee': {
      const c = createCoffeeMugMesh();
      c.scale.setScalar(1.38);
      return c;
    }
    case 'cake': {
      const k = createCakeSliceMesh();
      k.scale.setScalar(1.35);
      return k;
    }
    case 'cafe_set': {
      const cs = createCafeSetMesh();
      cs.scale.setScalar(1.08);
      return cs;
    }
    case 'pudding': {
      const p = createPuddingMesh();
      p.scale.setScalar(1.38);
      return p;
    }
    case 'cafe_pudding_set': {
      const cps = createCafePuddingSetMesh();
      cps.scale.setScalar(1.08);
      return cps;
    }
    case 'side': {
      if (carry.sideType === 'salad') {
        const { group } = createSaladBowlMesh(false);
        group.scale.setScalar(1.4);
        return group;
      }
      const k = createKobachiMesh();
      k.scale.setScalar(1.4);
      return k;
    }
    case 'soup': {
      const { group } = createSoupBowlMesh(menu.soupColor);
      group.scale.setScalar(1.4);
      return group;
    }
    case 'tray_ready': {
      const vis = createTrayVisual();
      const lunch = carry.menuChoice === 'A' ? menu.lunchA : menu.lunchB;
      vis.saladGroup.visible = lunch.sideType === 'salad';
      vis.dressingDots.visible = lunch.sideType === 'salad';
      vis.kobachiGroup.visible = lunch.sideType === 'kobachi';
      vis.soupGroup.visible = true;
      (vis.soupLiquid.material as THREE.MeshStandardMaterial).color.set(menu.soupColor);
      vis.mainGroup.visible = true;
      (vis.mainFood.material as THREE.MeshStandardMaterial).color.set(lunch.mainColor);
      vis.glowRing.visible = false;
      vis.root.scale.setScalar(0.95);
      return vis.root;
    }
    case 'dirty_dishes': {
      const d = createDirtyDishesMesh();
      d.scale.setScalar(1.3);
      return d;
    }
    case 'clean_dishes': {
      const c = createCleanDishesMesh();
      c.scale.setScalar(1.3);
      return c;
    }
  }
}
