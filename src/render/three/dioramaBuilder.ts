import * as THREE from 'three';
import type { SeasonKind } from '../../data/islandWeather';
import {
  DECOR_RECTS,
  MAP_COLS,
  MAP_ROWS,
  STATIONS,
  TABLES,
  type MapData,
} from '../../data/mapLayout';
import {
  createDomaMortarTexture,
  createExteriorGroundTexture,
  createKitchenTileTexture,
  createLatticeWindowTexture,
  createPlasterWallTexture,
  createSignTexture,
  createStainlessTexture,
  createTableWoodTexture,
  createWoodFloorTexture,
} from './textures';
import { buildMamenaExterior } from './exteriorBuilder';
import {
  buildCoffeeStationMesh,
  buildPamphletShelfDecor,
  buildRegisterWindowDecor,
  buildRetroTileSinkAndHeater,
  buildRichJamAndCookieShelf,
  buildTable5KubiDioramaTable,
} from './interiorDetails';

/**
 * 3D古民家ジオラマビルダー（reference/見取り図.jpg & 内装写真4枚 忠実再現）
 *
 * 特徴:
 * - 手前（南側）の壁と室内仕切り壁はドールハウス断面（ハーフウォール）＆レジ窓は透明ガラス枠にし、
 *   斜め見下ろしカメラでも猫やテーブルが絶対に隠れない構造。
 * - ホール床は濃いブラウンの木板フローリング、厨房床は淡いグレータイル床。
 * - 各設備に名前付きハイライト対象メッシュを登録し、近づくとほんのり発光。
 */

export interface DioramaHandles {
  root: THREE.Group;
  raycastFloor: THREE.Mesh;
  stationHighlightMeshes: Map<string, THREE.Mesh[]>;
  tableHighlightMeshes: Map<number, THREE.Mesh[]>;
  soupPotLiquid: THREE.Mesh;
  stoveBurnerGlow: THREE.Mesh;
  stoveSkillet: THREE.Group;
  pendantLights: THREE.PointLight[];
  cutawayWalls: THREE.Mesh[]; // Foreground interior walls that gently fade when camera looks through
  seasonalGroups: Record<SeasonKind, THREE.Group>;
  winterStoveGlow: THREE.Mesh;
  winterStoveLight: THREE.PointLight;
  makanaiFeastGroup: THREE.Group;
}

export function buildKominkaDiorama(map: MapData): DioramaHandles {
  const root = new THREE.Group();
  const stationHighlightMeshes = new Map<string, THREE.Mesh[]>();
  const tableHighlightMeshes = new Map<number, THREE.Mesh[]>();
  const pendantLights: THREE.PointLight[] = [];
  const cutawayWalls: THREE.Mesh[] = [];

  // ---- Shared Materials ----
  const hallWoodTex = createWoodFloorTexture(['#8a5933', '#7f502d', '#926038', '#784b2a'], 5, 14);
  const corridorWoodTex = createWoodFloorTexture(['#6b4426', '#613c21', '#734a2a', '#5b371e'], 2, 14);
  const kitchenTileTex = createKitchenTileTexture(4, 8);
  const plasterTex = createPlasterWallTexture();
  const latticeTex = createLatticeWindowTexture();
  const stainlessTex = createStainlessTexture();

  const hallFloorMat = new THREE.MeshStandardMaterial({
    map: hallWoodTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const corridorFloorMat = new THREE.MeshStandardMaterial({
    map: corridorWoodTex,
    roughness: 0.76,
    metalness: 0.04,
  });
  const kitchenFloorMat = new THREE.MeshStandardMaterial({
    map: kitchenTileTex,
    roughness: 0.58,
    metalness: 0.06,
  });
  const wallPlasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex,
    roughness: 0.88,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({ color: '#452b1a', roughness: 0.78 });
  const warmWoodMat = new THREE.MeshStandardMaterial({ color: '#875731', roughness: 0.7 });
  const cabinetWoodMat = new THREE.MeshStandardMaterial({ color: '#6e4526', roughness: 0.74 });
  const stainlessMat = new THREE.MeshStandardMaterial({
    map: stainlessTex,
    roughness: 0.32,
    metalness: 0.58,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    map: latticeTex,
    emissive: '#fff6de',
    emissiveIntensity: 0.22,
    roughness: 0.35,
  });
  const whiteFrameMat = new THREE.MeshStandardMaterial({ color: '#faf6ee', roughness: 0.45 });
  const clearGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#e6f5f7',
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
  });

  // ---- 0. Real-World Mamena Shokudo Exterior Ground & Scenery (Photos 2, 3, 4!) ----
  const extMargin = 16;
  const exteriorGroundTex = createExteriorGroundTexture(MAP_COLS, MAP_ROWS, extMargin);
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_COLS + extMargin * 2, MAP_ROWS + extMargin * 2),
    new THREE.MeshStandardMaterial({ map: exteriorGroundTex, roughness: 0.96 })
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.set(MAP_COLS / 2, -0.18, MAP_ROWS / 2);
  surround.receiveShadow = true;
  root.add(surround);

  // Build authentic south porch/noren/stone wall, west crates/AC/log/trees, east lane/flowers/annex
  buildMamenaExterior(root);

  // Wooden diorama base plinth (subtle timber skirt grounding the building)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(MAP_COLS + 0.4, 0.24, MAP_ROWS + 0.4),
    darkTimberMat
  );
  plinth.position.set(MAP_COLS / 2, -0.14, MAP_ROWS / 2);
  plinth.receiveShadow = true;
  root.add(plinth);

  // ---- 1. Floor Zones ----
  // Hall wooden floor (x = 0.5..10.5, z = 0.5..29.5)
  const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 29.2), hallFloorMat);
  hallFloor.rotation.x = -Math.PI / 2;
  hallFloor.position.set(5.5, 0, 15.0);
  hallFloor.receiveShadow = true;
  root.add(hallFloor);

  // Table ③ Bay: Authentic Pale-Gray Mortar / Doma Concrete Floor (Photo 1!) + Warm Wood Threshold Trim
  const domaMortarTex = createDomaMortarTexture(1.6, 1.1);
  const domaFloorMat = new THREE.MeshStandardMaterial({
    map: domaMortarTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const table3DomaFloor = new THREE.Mesh(new THREE.PlaneGeometry(9.05, 5.05), domaFloorMat);
  table3DomaFloor.rotation.x = -Math.PI / 2;
  table3DomaFloor.position.set(5.48, 0.007, 19.5);
  table3DomaFloor.receiveShadow = true;
  root.add(table3DomaFloor);

  // Thin warm wood threshold strips (見切り板) separating Table ③'s gray doma from the wood floorboards
  const trimNorth = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.024, 0.14), warmWoodMat);
  trimNorth.position.set(5.48, 0.012, 16.98);
  trimNorth.receiveShadow = true;
  root.add(trimNorth);

  const trimEastOpening = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.024, 1.12), warmWoodMat);
  trimEastOpening.position.set(9.98, 0.012, 21.5);
  trimEastOpening.receiveShadow = true;
  root.add(trimEastOpening);

  const trimSouthOpening = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.024, 0.14), warmWoodMat);
  trimSouthOpening.position.set(9.45, 0.012, 22.02);
  trimSouthOpening.receiveShadow = true;
  root.add(trimSouthOpening);

  // Central corridor & foyer wooden floor (x = 10.5..21.5)
  const corrFloor = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 29.2), corridorFloorMat);
  corrFloor.rotation.x = -Math.PI / 2;
  corrFloor.position.set(16.0, -0.004, 15.0);
  corrFloor.receiveShadow = true;
  root.add(corrFloor);

  // Kitchen tiled floor (x = 13..21, z = 5..20)
  const kitchenFloor = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 15.2), kitchenFloorMat);
  kitchenFloor.rotation.x = -Math.PI / 2;
  kitchenFloor.position.set(17.0, 0.005, 12.5);
  kitchenFloor.receiveShadow = true;
  root.add(kitchenFloor);

  // Entrance welcome mat (x=11..13, z=28..29)
  const entranceMat = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.03, 1.3),
    new THREE.MeshStandardMaterial({ color: '#4d6f52', roughness: 0.9 })
  );
  entranceMat.position.set(12.0, 0.015, 28.6);
  entranceMat.receiveShadow = true;
  root.add(entranceMat);

  // Slipper mat threshold into kitchen (x=13, z=15)
  const slipperMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.03, 0.92),
    new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.85 })
  );
  slipperMat.position.set(13.5, 0.018, 15.5);
  slipperMat.receiveShadow = true;
  root.add(slipperMat);

  // Invisible full-map raycast floor plane at Y = 0
  const raycastFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_COLS, MAP_ROWS),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  raycastFloor.rotation.x = -Math.PI / 2;
  raycastFloor.position.set(MAP_COLS / 2, 0.01, MAP_ROWS / 2);
  root.add(raycastFloor);

  // ---- 2. Walls & Windows (with Dollhouse Cutaway!) ----
  const addWallBlock = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    isCutaway = false
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x + w / 2, h / 2, z + d / 2);
    mesh.castShadow = h > 0.6;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Dark timber top trim cap for crisp dollhouse cross-section look
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.08, d + 0.04), darkTimberMat);
    cap.position.set(x + w / 2, h + 0.04, z + d / 2);
    root.add(cap);

    if (isCutaway) cutawayWalls.push(mesh);
    return mesh;
  };

  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const t = map.tiles[y][x];
      if (t === 'wall') {
        const isSouthPerimeter = y === MAP_ROWS - 1;
        const isNorthOrSidePerimeter = y === 0 || x === 0 || x === MAP_COLS - 1;
        const isInteriorHorizontal = (y === 9 && x >= 6 && x <= 9) || (y === 22 && x >= 1 && x <= 8);
        const isInteriorVertical = (x === 10 && y >= 1 && y <= 20) || (x === 9 && y >= 27);

        let h = 1.95;
        let cutaway = false;
        if (isSouthPerimeter) {
          h = 0.42; // Low cutaway sill on south perimeter!
        } else if (isInteriorHorizontal) {
          h = 0.56; // Low half-wall so Table ③, ②, ⑤ are 100% visible!
        } else if (isInteriorVertical) {
          h = 0.85; // Low-mid kominka partition so Hall & Corridor cats never hide!
          cutaway = true;
        } else if (!isNorthOrSidePerimeter) {
          h = 0.85;
          cutaway = true;
        }
        addWallBlock(x, y, 1, h, 1, wallPlasterMat, cutaway);
      } else if (t === 'window') {
        const isSouth = y === MAP_ROWS - 1;
        if (isSouth) {
          // Low cutaway lattice window sill on south edge so ① & ② stay unobstructed
          addWallBlock(x, y, 1, 0.42, 1, windowMat);
        } else {
          // Tall sunlit kominka lattice window on west & east walls!
          const sill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.45, 1), darkTimberMat);
          sill.position.set(x + 0.5, 0.225, y + 0.5);
          sill.receiveShadow = true;
          root.add(sill);

          const pane = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.5, 0.92), windowMat);
          pane.position.set(x + 0.5, 1.2, y + 0.5);
          root.add(pane);

          const topBeam = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 1.04), darkTimberMat);
          topBeam.position.set(x + 0.5, 2.0, y + 0.5);
          root.add(topBeam);
        }
      } else if (t === 'register_window') {
        // Iconic WHITE wood-framed glass window separating Kitchen & Foyer (photo 2 & 3!)
        // Lower counter base
        const base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.68, 0.92), darkTimberMat);
        base.position.set(x + 0.5, 0.34, y + 0.5);
        base.castShadow = true;
        base.receiveShadow = true;
        root.add(base);

        // White window sill
        const whiteSill = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.09, 0.98), whiteFrameMat);
        whiteSill.position.set(x + 0.5, 0.72, y + 0.5);
        root.add(whiteSill);

        // Delicate white vertical mullions & translucent glass pane
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.72, 0.12), clearGlassMat);
        glass.position.set(x + 0.5, 1.12, y + 0.5);
        root.add(glass);

        const postL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.16), whiteFrameMat);
        postL.position.set(x + 0.04, 1.14, y + 0.5);
        const postR = postL.clone();
        postR.position.x = x + 0.96;
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.18), whiteFrameMat);
        topRail.position.set(x + 0.5, 1.54, y + 0.5);
        root.add(postL, postR, topRail);
      } else if (t === 'back_door') {
        addWallBlock(x, y, 1, 1.95, 1, warmWoodMat);
      }
    }
  }

  // ---- 3. Tables ①〜⑦, Antique Chairs, & Table ③'s 3-Seater Sofa ----
  for (const tbl of TABLES) {
    const tblGroup = new THREE.Group();
    const cx = tbl.x + tbl.w / 2;
    const cz = tbl.y + tbl.h / 2;
    const topTex = createTableWoodTexture(tbl.badge);
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.6 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#59361e', roughness: 0.78 });

    const tableH = 0.74;

    if (tbl.id === 5) {
      // Table ⑤: Iconic Glass Tabletop + Kubi District Topographic Miniature Diorama (Photo 2!)
      const { group: t5Group, highlightMeshes } = buildTable5KubiDioramaTable(
        cx,
        cz,
        tbl.w,
        tbl.h,
        tableH
      );
      tblGroup.add(t5Group);
      tableHighlightMeshes.set(tbl.id, highlightMeshes);
    } else {
      let topMesh: THREE.Mesh;

      if (tbl.shape === 'round') {
        const r = tbl.w * 0.48;
        topMesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.96, 0.1, 24), topMat);
        topMesh.position.set(cx, tableH, cz);
        // Central pedestal leg
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, tableH - 0.04, 12), legMat);
        ped.position.set(cx, (tableH - 0.04) / 2, cz);
        ped.castShadow = true;
        tblGroup.add(ped);
      } else {
        topMesh = new THREE.Mesh(
          new THREE.BoxGeometry(tbl.w - 0.12, 0.1, tbl.h - 0.12),
          topMat
        );
        topMesh.position.set(cx, tableH, cz);

        // 4 sturdy wooden legs
        const lxOff = (tbl.w - 0.34) / 2;
        const lzOff = (tbl.h - 0.34) / 2;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, tableH - 0.04, 0.11), legMat);
            leg.position.set(cx + sx * lxOff, (tableH - 0.04) / 2, cz + sz * lzOff);
            leg.castShadow = true;
            tblGroup.add(leg);
          }
        }
      }
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      tblGroup.add(topMesh);
      tableHighlightMeshes.set(tbl.id, [topMesh]);
    }

    // Antique wooden chairs around the table
    for (const seat of tbl.seats) {
      if (tbl.hasSofa && seat.y >= tbl.hasSofa.y - 0.1) continue;
      const chair = createAntiqueChairMesh(legMat, warmWoodMat);
      chair.position.set(seat.x + 0.5, 0, seat.y + 0.5);
      if (seat.facing === 'up') chair.rotation.y = Math.PI;
      else if (seat.facing === 'left') chair.rotation.y = -Math.PI / 2;
      else if (seat.facing === 'right') chair.rotation.y = Math.PI / 2;
      tblGroup.add(chair);
    }

    // Table ③'s plush 3-seater sofa!
    if (tbl.hasSofa) {
      const s = tbl.hasSofa;
      const sofa = createThreeSeaterSofaMesh(s.w - 0.12, s.h - 0.12);
      sofa.position.set(s.x + s.w / 2, 0, s.y + s.h / 2);
      tblGroup.add(sofa);
    }

    root.add(tblGroup);
  }

  // ---- 4. Interactive Kitchen & Hall Stations ----
  let soupPotLiquid!: THREE.Mesh;
  let stoveBurnerGlow!: THREE.Mesh;
  let stoveSkillet!: THREE.Group;

  for (const st of STATIONS) {
    const cx = st.x + st.w / 2;
    const cz = st.y + st.h / 2;
    const meshes: THREE.Mesh[] = [];

    switch (st.type) {
      case 'tea_station': {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.08, 0.86, st.h - 0.08),
          cabinetWoodMat
        );
        body.position.set(cx, 0.43, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        root.add(body);
        meshes.push(body);

        // Top plank
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.02, 0.08, st.h - 0.02),
          warmWoodMat
        );
        top.position.set(cx, 0.88, cz);
        top.receiveShadow = true;
        root.add(top);
        meshes.push(top);

        // Metallic Thermos pot (魔法瓶)
        const thermos = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.18, 0.42, 14),
          stainlessMat
        );
        thermos.position.set(st.w > st.h ? st.x + 0.45 : cx, 1.12, st.w > st.h ? cz : st.y + 0.45);
        thermos.castShadow = true;
        root.add(thermos);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.14, 0.08, 12),
          new THREE.MeshStandardMaterial({ color: '#394652', roughness: 0.4 })
        );
        cap.position.set(thermos.position.x, 1.36, thermos.position.z);
        root.add(cap);

        // Rows of cute miniature inverted teacups (15 cups north / 10 cups south)
        const cupMat = new THREE.MeshStandardMaterial({ color: '#ebe2d0', roughness: 0.35 });
        const count = st.teaCupCount ?? 10;
        const cols = st.w > st.h ? 5 : 2;
        for (let i = 0; i < count; i++) {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.11, 10), cupMat);
          if (st.w > st.h) {
            cup.position.set(st.x + 0.95 + c * 0.38, 0.98, st.y + 0.28 + r * 0.22);
          } else {
            cup.position.set(st.x + 0.32 + c * 0.34, 0.98, st.y + 0.9 + r * 0.38);
          }
          cup.castShadow = true;
          root.add(cup);
        }
        break;
      }

      case 'fridge': {
        // Commercial upright stainless refrigerator (業務用冷蔵庫)
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.08, 1.62, st.h - 0.1),
          stainlessMat
        );
        body.position.set(cx, 0.81, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        root.add(body);
        meshes.push(body);

        // Door handles
        const handleMat = new THREE.MeshStandardMaterial({ color: '#5c6a73', metalness: 0.7, roughness: 0.3 });
        for (const sx of [-0.45, 0.45]) {
          const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.08), handleMat);
          handle.position.set(cx + sx, 1.0, st.y + st.h - 0.02);
          root.add(handle);
        }

        // Color-coded label plate on front (サラダ / 小鉢 / イベント・ケーキ)
        const colorBg =
          st.fridgeKind === 'salad'
            ? '#e8f7e4'
            : st.fridgeKind === 'kobachi'
              ? '#fdf1df'
              : '#fff0f3';
        const colorFg =
          st.fridgeKind === 'salad'
            ? '#2e6b27'
            : st.fridgeKind === 'kobachi'
              ? '#854d1a'
              : '#a63356';
        const plate = new THREE.Mesh(
          new THREE.PlaneGeometry(1.42, 0.36),
          new THREE.MeshBasicMaterial({ map: createSignTexture(st.subLabel ?? '冷蔵', colorBg, colorFg) })
        );
        plate.position.set(cx, 1.38, st.y + st.h - 0.03);
        root.add(plate);
        break;
      }

      case 'coffee_station': {
        const coffeeMeshes = buildCoffeeStationMesh(
          root,
          st.x,
          st.y,
          st.w,
          st.h,
          stainlessMat,
          warmWoodMat
        );
        meshes.push(...coffeeMeshes);
        break;
      }

      case 'prep_counter': {
        // Gleaming Stainless Steel Kitchen Prep Island with lower shelf & tubular legs!
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.06, 0.12, st.h - 0.06),
          stainlessMat
        );
        top.position.set(cx, 0.86, cz);
        top.castShadow = true;
        top.receiveShadow = true;
        root.add(top);
        meshes.push(top);

        const shelf = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.16, 0.06, st.h - 0.16),
          stainlessMat
        );
        shelf.position.set(cx, 0.28, cz);
        shelf.receiveShadow = true;
        root.add(shelf);

        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.84, 8), stainlessMat);
            leg.position.set(cx + sx * (st.w / 2 - 0.14), 0.42, cz + sz * (st.h / 2 - 0.14));
            leg.castShadow = true;
            root.add(leg);
          }
        }
        break;
      }

      case 'soup_station': {
        // Seamless north end of the upper center stainless prep counter + big 3D Soup Stockpot!
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.06, 0.12, st.h - 0.04),
          stainlessMat
        );
        top.position.set(cx, 0.86, cz);
        top.castShadow = true;
        top.receiveShadow = true;
        root.add(top);
        meshes.push(top);

        const shelf = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.16, 0.06, st.h - 0.14),
          stainlessMat
        );
        shelf.position.set(cx, 0.28, cz);
        shelf.receiveShadow = true;
        root.add(shelf);

        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.84, 8), stainlessMat);
          leg.position.set(cx + sx * (st.w / 2 - 0.14), 0.42, cz - 0.34);
          leg.castShadow = true;
          root.add(leg);
        }

        // Commercial Soup Stockpot (寸胴鍋・取っ手・スープ面・お玉付き)
        const potMat = new THREE.MeshStandardMaterial({
          color: '#dce4e8',
          metalness: 0.68,
          roughness: 0.26,
        });
        const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.44, 20), potMat);
        potBody.position.set(cx, 1.14, cz);
        potBody.castShadow = true;
        potBody.receiveShadow = true;
        root.add(potBody);
        meshes.push(potBody);

        // Rim & curved side handles
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 8, 22), potMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(cx, 1.36, cz);
        root.add(rim);

        const handleMat = new THREE.MeshStandardMaterial({ color: '#454d54', metalness: 0.5, roughness: 0.4 });
        for (const side of [-1, 1]) {
          const h = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 12, Math.PI), handleMat);
          h.position.set(cx + side * 0.37, 1.24, cz);
          h.rotation.z = side * (-Math.PI / 2);
          root.add(h);
        }

        // Rich visible soup liquid surface (updated dynamically to today's daily soup color!)
        soupPotLiquid = new THREE.Mesh(
          new THREE.CylinderGeometry(0.33, 0.33, 0.03, 20),
          new THREE.MeshStandardMaterial({
            color: '#e8b85f',
            emissive: '#6e4610',
            emissiveIntensity: 0.18,
            roughness: 0.22,
          })
        );
        soupPotLiquid.position.set(cx, 1.33, cz);
        root.add(soupPotLiquid);

        // Ladle sticking warmly out of the soup pot
        const ladleStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.46, 8),
          new THREE.MeshStandardMaterial({ color: '#a8703b', roughness: 0.65 })
        );
        ladleStem.position.set(cx + 0.16, 1.46, cz - 0.05);
        ladleStem.rotation.z = -0.52;
        ladleStem.castShadow = true;
        root.add(ladleStem);

        // Slightly tilted resting lid sitting beside the pot
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.04, 18), potMat);
        lid.position.set(cx - 0.56, 0.94, cz);
        lid.castShadow = true;
        root.add(lid);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), handleMat);
        knob.position.set(cx - 0.56, 0.99, cz);
        root.add(knob);

        // Crisp front plate "スープ鍋" on north edge
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.28),
          new THREE.MeshBasicMaterial({ map: createSignTexture('スープ鍋', '#fff4df', '#8f4c12') })
        );
        sign.position.set(cx, 0.68, st.y + 0.03);
        sign.rotation.y = Math.PI;
        root.add(sign);
        break;
      }

      case 'sink': {
        // Commercial stainless sink with recessed water basin & curved chrome faucet
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.06, 0.82, st.h - 0.06),
          stainlessMat
        );
        base.position.set(cx, 0.41, cz);
        base.castShadow = true;
        base.receiveShadow = true;
        root.add(base);
        meshes.push(base);

        const water = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.24, 0.05, st.h - 0.28),
          new THREE.MeshStandardMaterial({ color: '#78b4cf', roughness: 0.15, metalness: 0.1 })
        );
        water.position.set(cx, 0.83, cz);
        root.add(water);

        // Chrome faucet neck
        const faucet = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8),
          new THREE.MeshStandardMaterial({ color: '#eef4f7', metalness: 0.85, roughness: 0.15 })
        );
        faucet.position.set(st.x === 13 ? st.x + 0.18 : st.x + 0.82, 1.0, cz);
        root.add(faucet);
        const spout = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.05, 0.05),
          faucet.material
        );
        spout.position.set(st.x === 13 ? st.x + 0.3 : st.x + 0.7, 1.16, cz);
        root.add(spout);
        break;
      }

      case 'dish_cupboard': {
        // Tall Stainless Dish Cupboard with neatly stacked white plates!
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.08, 1.48, st.h - 0.08),
          stainlessMat
        );
        frame.position.set(cx, 0.74, cz);
        frame.castShadow = true;
        frame.receiveShadow = true;
        root.add(frame);
        meshes.push(frame);

        // Visible stacked ceramic plates sitting on top shelf
        const plateMat = new THREE.MeshStandardMaterial({ color: '#fcfaf5', roughness: 0.25 });
        for (let i = 0; i < 4; i++) {
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.22, 14), plateMat);
          stack.position.set(cx, 1.58, st.y + 0.42 + i * 0.7);
          stack.castShadow = true;
          root.add(stack);
        }
        break;
      }

      case 'stove': {
        // 5-Burner Commercial Gas Stove + Hanging Frying Pans (like photo 4!)
        const stoveBody = new THREE.Mesh(
          new THREE.BoxGeometry(st.w - 0.06, 0.86, st.h - 0.06),
          new THREE.MeshStandardMaterial({ map: stainlessTex, color: '#bcc6cc', roughness: 0.38, metalness: 0.62 })
        );
        stoveBody.position.set(cx, 0.43, cz);
        stoveBody.castShadow = true;
        stoveBody.receiveShadow = true;
        root.add(stoveBody);

        const grateMat = new THREE.MeshStandardMaterial({ color: '#2b2f33', roughness: 0.8 });
        for (let i = 0; i < 5; i++) {
          const bz = st.y + 0.42 + i * 0.78;
          const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.06, 14), grateMat);
          grate.position.set(cx, 0.89, bz);
          root.add(grate);
        }

        // Dynamic cooking flame glow + skillet on center burner
        stoveBurnerGlow = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, 0.05, 16),
          new THREE.MeshBasicMaterial({ color: '#ff7b24', transparent: true, opacity: 0.85 })
        );
        stoveBurnerGlow.position.set(cx, 0.92, st.y + 1.98);
        stoveBurnerGlow.visible = false;
        root.add(stoveBurnerGlow);

        stoveSkillet = new THREE.Group();
        const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.25, 0.09, 16), grateMat);
        pan.castShadow = true;
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.06), grateMat);
        handle.position.set(-0.36, 0.03, 0);
        const sizzleFood = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.07, 0.2),
          new THREE.MeshStandardMaterial({ color: '#d48238', roughness: 0.5 })
        );
        sizzleFood.position.y = 0.06;
        stoveSkillet.add(pan, handle, sizzleFood);
        stoveSkillet.position.set(cx, 0.98, st.y + 1.98);
        stoveSkillet.visible = false;
        root.add(stoveSkillet);

        // Hanging frying pans along east window bar
        for (let i = 0; i < 3; i++) {
          const hangPan = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.18, 0.05, 12),
            new THREE.MeshStandardMaterial({ color: '#454c52', metalness: 0.7, roughness: 0.35 })
          );
          hangPan.rotation.z = Math.PI / 2;
          hangPan.position.set(st.x + 0.88, 1.55, st.y + 0.8 + i * 1.1);
          root.add(hangPan);
        }
        break;
      }

      case 'oven': {
        const oven = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.95, 0.92), stainlessMat);
        oven.position.set(cx, 0.475, cz);
        oven.castShadow = true;
        root.add(oven);
        const door = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.48, 0.66),
          new THREE.MeshStandardMaterial({ color: '#3b332d', emissive: '#c96b20', emissiveIntensity: 0.25 })
        );
        door.position.set(st.x + 0.02, 0.5, cz);
        root.add(door);
        break;
      }

      case 'bookshelf_decor': {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.86, 0.92), stainlessMat);
        c.position.set(cx, 0.43, cz);
        c.castShadow = true;
        root.add(c);
        break;
      }

      case 'register': {
        // Retro cash register on the white register window counter!
        const reg = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.36, 0.42),
          new THREE.MeshStandardMaterial({ color: '#3d3936', roughness: 0.45 })
        );
        reg.position.set(st.x + 1.4, 0.94, st.y + 0.5);
        reg.castShadow = true;
        root.add(reg);
        meshes.push(reg);
        const screen = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.14, 0.05),
          new THREE.MeshBasicMaterial({ color: '#9ee0ba' })
        );
        screen.position.set(st.x + 1.4, 1.14, st.y + 0.58);
        root.add(screen);
        const tray = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.04, 0.24),
          new THREE.MeshStandardMaterial({ color: '#2b6cb0', roughness: 0.5 })
        );
        tray.position.set(st.x + 2.05, 0.78, st.y + 0.5);
        root.add(tray);
        meshes.push(tray);
        break;
      }
    }

    if (meshes.length > 0) {
      stationHighlightMeshes.set(st.id, meshes);
    }
  }

  // ---- 5. Kominka Decorative Furniture & Props (Photos 1–3!) ----
  for (const d of DECOR_RECTS) {
    const cx = d.x + d.w / 2;
    const cz = d.y + d.h / 2;

    switch (d.kind) {
      case 'bookshelf': {
        const shelf = new THREE.Mesh(
          new THREE.BoxGeometry(d.w - 0.08, 1.05, d.h - 0.08),
          cabinetWoodMat
        );
        shelf.position.set(cx, 0.525, cz);
        shelf.castShadow = true;
        shelf.receiveShadow = true;
        root.add(shelf);
        // Colorful books lined on top
        const bookColors = ['#c9644a', '#5b8a6b', '#d9a441', '#4d7391', '#b56c85'];
        const count = Math.max(d.w, d.h) * 3;
        for (let i = 0; i < count; i++) {
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.24, 0.22),
            new THREE.MeshStandardMaterial({ color: bookColors[i % bookColors.length], roughness: 0.8 })
          );
          if (d.w >= d.h) {
            bk.position.set(d.x + 0.26 + i * 0.28, 1.16, cz);
          } else {
            bk.rotation.y = Math.PI / 2;
            bk.position.set(cx, 1.16, d.y + 0.26 + i * 0.28);
          }
          bk.castShadow = true;
          root.add(bk);
        }
        break;
      }

      case 'jam_shelf': {
        // Real-store low wooden shelf outside register window with citrus jam jars, cookie tray, POPs & pamphlets (Photo 4!)
        buildRichJamAndCookieShelf(root, d.x, d.y, d.w, d.h, warmWoodMat, darkTimberMat);
        buildRegisterWindowDecor(root);
        break;
      }

      case 'medium_shelf':
      case 'pamphlet_shelf': {
        const h = d.kind === 'medium_shelf' ? 0.88 : 0.72;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(d.w - 0.1, h, d.h - 0.1), cabinetWoodMat);
        shelf.position.set(cx, h / 2, cz);
        shelf.castShadow = true;
        shelf.receiveShadow = true;
        root.add(shelf);
        buildPamphletShelfDecor(root, d.x, d.y, d.w, d.h, h, d.kind === 'medium_shelf');
        break;
      }

      case 'old_chairs': {
        for (let i = 0; i < d.h; i++) {
          const ch = createAntiqueChairMesh(darkTimberMat, warmWoodMat);
          ch.position.set(cx, 0, d.y + 0.5 + i);
          ch.rotation.y = -Math.PI / 2;
          root.add(ch);
        }
        break;
      }

      case 'rice_cookers': {
        // Purely decorative east counter with 3 commercial rice cookers (業務用炊飯ジャー3台・機能なし)
        const counter = new THREE.Mesh(
          new THREE.BoxGeometry(d.w - 0.06, 0.86, d.h - 0.06),
          stainlessMat
        );
        counter.position.set(cx, 0.43, cz);
        counter.castShadow = true;
        counter.receiveShadow = true;
        root.add(counter);

        const bodyMat = new THREE.MeshStandardMaterial({ color: '#ece9e1', roughness: 0.35, metalness: 0.2 });
        const lidMat = new THREE.MeshStandardMaterial({ color: '#4d555c', roughness: 0.38, metalness: 0.35 });
        const ledMat = new THREE.MeshBasicMaterial({ color: '#64d977' });

        for (let i = 0; i < 3; i++) {
          const rz = d.y + 0.5 + i * 0.98;
          const cooker = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.34, 16), bodyMat);
          cooker.position.set(cx, 1.03, rz);
          cooker.castShadow = true;
          root.add(cooker);

          const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.08, 16), lidMat);
          lid.position.set(cx, 1.24, rz);
          root.add(lid);

          const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.2), lidMat);
          handle.position.set(cx - 0.14, 1.3, rz);
          root.add(handle);

          // Tiny keep-warm indicator LED facing west into kitchen
          const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.06), ledMat);
          led.position.set(cx - 0.32, 1.02, rz);
          root.add(led);
        }
        break;
      }

      case 'stainless_cabinet':
      case 'coffee_gear': {
        const c = new THREE.Mesh(new THREE.BoxGeometry(d.w - 0.08, 0.9, d.h - 0.08), stainlessMat);
        c.position.set(cx, 0.45, cz);
        c.castShadow = true;
        root.add(c);
        if (d.kind === 'coffee_gear') {
          const kettle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.18, 0.28, 12),
            new THREE.MeshStandardMaterial({ color: '#383838', metalness: 0.7, roughness: 0.3 })
          );
          kettle.position.set(cx, 1.04, d.y + 0.6);
          root.add(kettle);
        }
        break;
      }

      case 'stove_heater': {
        // Retro Japanese Kerosene Stove inside round safety guard (from Photo 1!)
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.32, 0.58, 14),
          new THREE.MeshStandardMaterial({ color: '#f2ece1', roughness: 0.45 })
        );
        base.position.set(cx, 0.34, cz);
        base.castShadow = true;
        root.add(base);
        const redBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 0.37, 0.1, 14),
          new THREE.MeshStandardMaterial({ color: '#b54632', roughness: 0.5 })
        );
        redBase.position.set(cx, 0.05, cz);
        root.add(redBase);
        // Round wire guard ring
        const guard = new THREE.Mesh(
          new THREE.TorusGeometry(0.42, 0.02, 8, 24),
          new THREE.MeshStandardMaterial({ color: '#3b332d', roughness: 0.7 })
        );
        guard.rotation.x = Math.PI / 2;
        guard.position.set(cx, 0.62, cz);
        root.add(guard);
        break;
      }

      case 'mikan_stand': {
        // Wooden stool + ceramic dish piled with bright Osakishimojima Mikan (Photo 2!)
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.55, 14), warmWoodMat);
        stool.position.set(cx, 0.275, cz);
        stool.castShadow = true;
        root.add(stool);
        const dish = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.22, 0.05, 14),
          new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.4 })
        );
        dish.position.set(cx, 0.58, cz);
        root.add(dish);
        const mikanMat = new THREE.MeshStandardMaterial({ color: '#f28722', roughness: 0.5 });
        const mPos: [number, number, number][] = [
          [-0.09, 0.66, -0.05],
          [0.09, 0.66, -0.05],
          [0, 0.66, 0.09],
          [0, 0.75, 0],
        ];
        for (const [ox, oy, oz] of mPos) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), mikanMat);
          m.scale.set(1, 0.85, 1);
          m.position.set(cx + ox, oy, cz + oz);
          m.castShadow = true;
          root.add(m);
        }
        break;
      }

      case 'toilet_room':
      case 'staff_room': {
        const roomBox = new THREE.Mesh(
          new THREE.BoxGeometry(d.w - 0.1, 1.35, d.h - 0.1),
          wallPlasterMat
        );
        roomBox.position.set(cx, 0.675, cz);
        roomBox.castShadow = true;
        roomBox.receiveShadow = true;
        root.add(roomBox);
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, 0.6),
          new THREE.MeshBasicMaterial({
            map: createSignTexture(
              d.kind === 'toilet_room' ? 'トイレ' : 'スタッフ専用',
              d.kind === 'toilet_room' ? '#f6f2e9' : '#c95c48',
              d.kind === 'toilet_room' ? '#4f463c' : '#fff8f5'
            ),
          })
        );
        sign.rotation.x = -Math.PI / 2;
        sign.position.set(cx, 1.38, cz);
        root.add(sign);
        break;
      }
    }
  }

  // Retro white square-tiled sink + wall shelf + white fan heater by Table ③'s window (Photo 3!)
  buildRetroTileSinkAndHeater(root);

  // ---- 6. Warm Incandescent Pendant Lights over Hall & Kitchen ----
  const lampCoords: [number, number, number][] = [
    [4.5, 3.6, 4.0],
    [4.5, 3.6, 14.0],
    [4.2, 3.6, 20.0],
    [4.5, 3.6, 26.0],
    [17.0, 4.0, 12.0],
  ];
  for (const [lx, ly, lz] of lampCoords) {
    const pt = new THREE.PointLight('#ffd394', 1.65, 13, 1.5);
    pt.position.set(lx, ly, lz);
    root.add(pt);
    pendantLights.push(pt);
  }

  // ---- 7. Seasonal 3D Accents (Spring flowers / Summer lush greens / Autumn warm tones / Winter stove fire) ----
  const springGroup = new THREE.Group();
  const summerGroup = new THREE.Group();
  const autumnGroup = new THREE.Group();
  const winterGroup = new THREE.Group();

  const addFlowerVase = (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    bloomColors: string[],
    leafColor: string
  ) => {
    const vase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: '#efe5d3', roughness: 0.5 })
    );
    vase.position.set(x, y + 0.14, z);
    vase.castShadow = true;
    parent.add(vase);

    const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.7 });
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), leafMat);
    leaf.scale.set(1.1, 0.65, 1.1);
    leaf.position.set(x, y + 0.31, z);
    parent.add(leaf);

    bloomColors.forEach((col, i) => {
      const ang = (i / bloomColors.length) * Math.PI * 2;
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 8, 8),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })
      );
      b.position.set(x + Math.cos(ang) * 0.11, y + 0.38 + (i % 2) * 0.05, z + Math.sin(ang) * 0.11);
      parent.add(b);
    });
  };

  // Spring: pastel sakura blossoms near windows & entrance
  addFlowerVase(springGroup, 0.9, 0.0, 11.4, ['#ffb8cf', '#ffd9e6', '#ffa3c0'], '#8ec472');
  addFlowerVase(springGroup, 0.9, 0.0, 21.4, ['#ffd9e6', '#ffb8cf', '#fff0f5'], '#8ec472');
  addFlowerVase(springGroup, 10.1, 0.0, 27.6, ['#ffb8cf', '#ffe2ec', '#ffd18a'], '#8ec472');

  // Summer: lush Setouchi greenery right outside the west & south windows + vibrant entrance planter
  const summerBushMat = new THREE.MeshStandardMaterial({ color: '#338243', roughness: 0.8 });
  const summerLeafMat = new THREE.MeshStandardMaterial({ color: '#4ca657', roughness: 0.75 });
  for (const bz of [3.5, 13.8, 19.5, 25.2]) {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), summerBushMat);
    bush.scale.set(0.65, 0.95, 1.35);
    bush.position.set(-0.55, 0.55, bz);
    summerGroup.add(bush);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), summerLeafMat);
    top.position.set(-0.48, 1.05, bz + 0.18);
    summerGroup.add(top);
  }
  addFlowerVase(summerGroup, 10.1, 0.0, 27.6, ['#ffe047', '#fff4a8', '#4ca657'], '#2c7a3b');

  // Autumn: warm cosmos, amber leaves, and harvest tones
  addFlowerVase(autumnGroup, 0.9, 0.0, 11.4, ['#de6b35', '#ebaa3b', '#c7482c'], '#a86b32');
  addFlowerVase(autumnGroup, 0.9, 0.0, 21.4, ['#ebaa3b', '#d95b38', '#f2cf66'], '#a86b32');
  addFlowerVase(autumnGroup, 10.1, 0.0, 27.6, ['#de6b35', '#f2c85b', '#c94c4c'], '#8f5a2c');

  // Winter: warm flickering red-orange kerosene stove flame & cozy hearth PointLight!
  const winterStoveGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.18, 14),
    new THREE.MeshBasicMaterial({ color: '#ff6d24' })
  );
  winterStoveGlow.position.set(1.5, 0.48, 7.5);
  winterGroup.add(winterStoveGlow);

  const winterStoveLight = new THREE.PointLight('#ff7e2e', 2.0, 7.5, 1.6);
  winterStoveLight.position.set(1.5, 0.9, 7.5);
  winterGroup.add(winterStoveLight);

  const seasonalGroups: Record<SeasonKind, THREE.Group> = {
    spring: springGroup,
    summer: summerGroup,
    autumn: autumnGroup,
    winter: winterGroup,
  };
  for (const grp of Object.values(seasonalGroups)) {
    grp.visible = false;
    root.add(grp);
  }

  // ---- 8. Post-Shift "Makanai Time" 3D Feast on Table ③ (x=2..5, y=18..19) ----
  const makanaiFeastGroup = buildMakanaiFeastGroup();
  makanaiFeastGroup.position.set(4.0, 0.79, 19.0);
  makanaiFeastGroup.visible = false;
  root.add(makanaiFeastGroup);

  return {
    root,
    raycastFloor,
    stationHighlightMeshes,
    tableHighlightMeshes,
    soupPotLiquid,
    stoveBurnerGlow,
    stoveSkillet,
    pendantLights,
    cutawayWalls,
    seasonalGroups,
    winterStoveGlow,
    winterStoveLight,
    makanaiFeastGroup,
  };
}

/** 営業後の「みんなでまかないタイム」用3Dごちそうセット（テーブル③上に配置） */
function buildMakanaiFeastGroup(): THREE.Group {
  const g = new THREE.Group();
  const trayWoodMat = new THREE.MeshStandardMaterial({ color: '#ba864e', roughness: 0.7 });
  const plateWhiteMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.35 });
  const bowlMat = new THREE.MeshStandardMaterial({ color: '#5c3b28', roughness: 0.5 });
  const soupMat = new THREE.MeshStandardMaterial({ color: '#e8a642', roughness: 0.25 });
  const saladMat = new THREE.MeshStandardMaterial({ color: '#6cb852', roughness: 0.7 });
  const mainColors = ['#d97434', '#cf5c36', '#e39b36', '#c76846'];

  // 4 colorful makanai lunch sets arranged around Table ③
  const seatOffsets: [number, number][] = [
    [-1.15, -0.45],
    [1.1, -0.45],
    [-0.95, 0.45],
    [0.95, 0.45],
  ];
  seatOffsets.forEach(([ox, oz], idx) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.46), trayWoodMat);
    t.position.set(ox, 0.02, oz);
    t.castShadow = true;
    g.add(t);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.035, 12), plateWhiteMat);
    plate.position.set(ox - 0.14, 0.055, oz);
    g.add(plate);

    const main = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: mainColors[idx % mainColors.length], roughness: 0.55 })
    );
    main.scale.set(1.2, 0.65, 0.95);
    main.position.set(ox - 0.14, 0.095, oz);
    g.add(main);

    const veg = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), saladMat);
    veg.position.set(ox + 0.08, 0.08, oz - 0.08);
    g.add(veg);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.09, 12), bowlMat);
    bowl.position.set(ox + 0.18, 0.085, oz + 0.07);
    g.add(bowl);

    const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 12), soupMat);
    soup.position.set(ox + 0.18, 0.125, oz + 0.07);
    g.add(soup);
  });

  // Central Osakishimojima mikan basket + warm teapot
  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.22, 0.12, 12),
    new THREE.MeshStandardMaterial({ color: '#c49354', roughness: 0.85 })
  );
  basket.position.set(0, 0.06, 0);
  basket.castShadow = true;
  g.add(basket);

  const mikanMat = new THREE.MeshStandardMaterial({ color: '#f58c24', roughness: 0.45 });
  const mOffsets: [number, number, number][] = [
    [-0.08, 0.14, -0.05],
    [0.09, 0.14, -0.04],
    [0, 0.14, 0.08],
    [0.01, 0.21, 0],
  ];
  for (const [mx, my, mz] of mOffsets) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), mikanMat);
    m.scale.set(1, 0.84, 1);
    m.position.set(mx, my, mz);
    g.add(m);
  }

  return g;
}

/** ご近所さんのおすそ分け3Dオブジェクト（みかん箱／採れたて野菜カゴ） */
export function createOsusowakeGiftMesh(kind: 'mikan_box' | 'veggie_basket'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'mikan_box') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.36, 0.52),
      new THREE.MeshStandardMaterial({ color: '#cfa167', roughness: 0.85 })
    );
    box.position.y = 0.18;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);

    const mikanMat = new THREE.MeshStandardMaterial({ color: '#f5891f', roughness: 0.45 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#4d9c44', roughness: 0.7 });
    const spots: [number, number, number][] = [
      [-0.18, 0.38, -0.1],
      [0, 0.39, -0.1],
      [0.18, 0.38, -0.1],
      [-0.14, 0.38, 0.1],
      [0.06, 0.39, 0.1],
      [0.2, 0.38, 0.08],
      [-0.04, 0.47, 0.0],
    ];
    for (const [x, y, z] of spots) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), mikanMat);
      m.scale.set(1, 0.84, 1);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
    }
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.05), leafMat);
    leaf.position.set(0.02, 0.55, 0);
    leaf.rotation.z = 0.3;
    g.add(leaf);
  } else {
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.28, 0.32, 12),
      new THREE.MeshStandardMaterial({ color: '#b58449', roughness: 0.88 })
    );
    basket.position.y = 0.16;
    basket.castShadow = true;
    basket.receiveShadow = true;
    g.add(basket);

    // Cabbage, tomatoes, potatoes, green leek peeking out
    const cabbage = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#78bf56', roughness: 0.7 })
    );
    cabbage.position.set(-0.1, 0.34, -0.05);
    g.add(cabbage);

    const potatoMat = new THREE.MeshStandardMaterial({ color: '#c49860', roughness: 0.8 });
    const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), potatoMat);
    p1.scale.set(1.2, 0.85, 0.9);
    p1.position.set(0.12, 0.33, 0.08);
    g.add(p1);

    const tomatoMat = new THREE.MeshStandardMaterial({ color: '#e04f3e', roughness: 0.4 });
    const t1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), tomatoMat);
    t1.position.set(0.12, 0.35, -0.09);
    g.add(t1);
    const t2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), tomatoMat);
    t2.position.set(-0.08, 0.35, 0.13);
    g.add(t2);

    const carrot = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: '#eb7923', roughness: 0.6 })
    );
    carrot.position.set(0.02, 0.42, 0.02);
    carrot.rotation.z = -0.45;
    g.add(carrot);
  }
  return g;
}

function createAntiqueChairMesh(legMat: THREE.Material, seatMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.07, 12), seatMat);
  seat.position.y = 0.42;
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);

  for (const [lx, lz] of [
    [-0.14, -0.14],
    [0.14, -0.14],
    [-0.14, 0.14],
    [0.14, 0.14],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.4, 6), legMat);
    leg.position.set(lx, 0.2, lz);
    g.add(leg);
  }

  // Low rounded backrest so seated cats sit warmly above it without clipping
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.05), legMat);
  back.position.set(0, 0.5, -0.22);
  back.castShadow = true;
  g.add(back);
  return g;
}

function createThreeSeaterSofaMesh(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: '#5c3923', roughness: 0.78 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#8f6043', roughness: 0.88 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, d), frameMat);
  base.position.y = 0.17;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // 3 cozy seat cushions
  const cw = (w - 0.24) / 3;
  for (let i = 0; i < 3; i++) {
    const cush = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.04, 0.14, d - 0.14), cushionMat);
    cush.position.set(-w / 2 + 0.12 + cw / 2 + i * cw, 0.4, -0.02);
    cush.castShadow = true;
    g.add(cush);
  }

  // Low backrest on south edge so it never blocks cats seated on the sofa!
  const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, 0.16), cushionMat);
  back.position.set(0, 0.48, d / 2 - 0.08);
  back.castShadow = true;
  g.add(back);

  return g;
}
