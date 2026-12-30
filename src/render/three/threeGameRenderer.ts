import * as THREE from 'three';
import { MAP_COLS, MAP_ROWS, STATIONS, TABLES, TRAY_SLOTS } from '../../data/mapLayout';
import type { GameEngine, GameSnapshot } from '../../engine/gameEngine';
import { createCatStand, disposeCatStand, type CatStandHandle } from './catBillboard';
import { buildKominkaDiorama, type DioramaHandles } from './dioramaBuilder';
import {
  buildCarryPropGroup,
  createDirtyDishesMesh,
  createTeacupMesh,
  createTrayVisual,
  syncTrayVisual,
  type TrayVisualGroup,
} from './foodMiniatures';
import { ParticleSystem3D } from './particleSystem';

/**
 * 3Dジオラマ画面のメインレンダラー（Three.js WebGL）
 * - プレイヤー猫中心の斜め見下ろしズームカメラ（仰角約52度・FOV 40度・柔らかいLerp追従）
 * - PCFSoftShadowMap による柔らかい影＋格子窓の陽光＋電球色ペンダントライト
 * - Raycaster によるマウスクリック／タップ移動＆インタラクト
 * - 視界内オブジェクトの頭上ラベル・進捗バー投影 ＆ 視界外ターゲットの「画面端方向マーカー」算出
 */

export type EdgeMarkerKind = 'tea_order' | 'ready_food' | 'sleep' | 'play' | 'dirty' | 'chef_memo' | 'wash' | 'cupboard';

export interface EdgeMarker {
  id: string;
  kind: EdgeMarkerKind;
  icon: string;
  badge: string;
  screenX: number;
  screenY: number;
  angleRad: number; // Points toward offscreen target
  priority: number;
}

export interface InWorldBubble {
  id: string;
  screenX: number;
  screenY: number;
  text: string;
  tone: 'tea' | 'orderA' | 'orderB' | 'wait' | 'sleep' | 'play' | 'eat' | 'ready' | 'dirty' | 'speech' | 'chef' | 'dressing';
}

export interface InWorldProgress {
  screenX: number;
  screenY: number;
  label: string;
  progress: number;
  color: string;
}

export interface ProjectedOverlayData {
  edgeMarkers: EdgeMarker[];
  bubbles: InWorldBubble[];
  progressBars: InWorldProgress[];
  floatingTexts: Array<{ id: number; screenX: number; screenY: number; text: string; color: string; alpha: number }>;
}

interface TableMiniatures {
  teaCup: THREE.Group;
  mealTray: TrayVisualGroup;
  dirtyStack: THREE.Group;
}

export class ThreeGameRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private engine: GameEngine;
  private diorama: DioramaHandles;
  private particles: ParticleSystem3D;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  // Cat paper-stands
  private playerStand: CatStandHandle | null = null;
  private chefStand: CatStandHandle | null = null;
  private customerStands = new Map<number, CatStandHandle>();
  private lastCarryKey = '';

  // Dynamic 3D miniature dishes
  private trayVisuals = new Map<number, TrayVisualGroup>();
  private tableMiniatures = new Map<number, TableMiniatures>();

  // Target floor highlight ring & click-path dots
  private highlightRing: THREE.Mesh;
  private pathGroup = new THREE.Group();
  private highlightedMaterials = new Set<THREE.MeshStandardMaterial>();

  // Camera smooth Lerp target
  private camFocus = new THREE.Vector3(11.5, 0.35, 22.5);
  private camInitialized = false;

  // Raycaster
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  // Particle timers
  private dustAccum = 0;
  private steamAccum = 0;
  private sleepZzzAccum = 0;
  private playNoteAccum = 0;
  private busyParticleAccum = 0;

  // Reusable math objects
  private tmpVec = new THREE.Vector3();
  private viewW = 1280;
  private viewH = 800;
  private touchControlsActive = false;

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.engine = engine;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#473524');

    // Angled top-down perspective camera (FOV 41°, ~54° elevation, pulled back ~1.42x!)
    this.camera = new THREE.PerspectiveCamera(41, 16 / 10, 0.5, 90);

    // ---- Cozy Kominka Lighting Rig ----
    this.hemiLight = new THREE.HemisphereLight('#fff6e3', '#8c5f3d', 0.96);
    this.scene.add(this.hemiLight);

    // Warm sunlight streaming through the west/south-west lattice windows
    this.sunLight = new THREE.DirectionalLight('#fff0d1', 1.42);
    this.sunLight.position.set(-10, 19, 17);
    this.sunLight.target.position.set(11, 0, 15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 55;
    this.sunLight.shadow.camera.left = -22;
    this.sunLight.shadow.camera.right = 22;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -24;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool-neutral gentle fill light from east kitchen side so stainless counters gleam
    const fillLight = new THREE.DirectionalLight('#dceeff', 0.34);
    fillLight.position.set(28, 12, 10);
    this.scene.add(fillLight);

    // ---- Build 3D Kominka Diorama ----
    this.diorama = buildKominkaDiorama(engine.map);
    this.scene.add(this.diorama.root);

    // ---- Table Miniatures (teacups, meal trays, dirty dish stacks) ----
    for (const tbl of TABLES) {
      const cx = tbl.x + tbl.w / 2;
      const cz = tbl.y + tbl.h / 2;
      const tableTopY = 0.79;

      const teaCup = createTeacupMesh();
      teaCup.position.set(cx - 0.38, tableTopY, cz - 0.16);
      teaCup.visible = false;
      this.scene.add(teaCup);

      const mealTray = createTrayVisual();
      mealTray.root.position.set(cx + 0.14, tableTopY, cz + 0.04);
      mealTray.root.scale.setScalar(0.86);
      mealTray.root.visible = false;
      this.scene.add(mealTray.root);

      const dirtyStack = createDirtyDishesMesh();
      dirtyStack.position.set(cx + 0.14, tableTopY, cz + 0.04);
      dirtyStack.visible = false;
      this.scene.add(dirtyStack);

      this.tableMiniatures.set(tbl.id, { teaCup, mealTray, dirtyStack });
    }

    // ---- Interactive Target Highlight Ring ----
    this.highlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.76, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffd147',
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.highlightRing.rotation.x = -Math.PI / 2;
    this.highlightRing.position.y = 0.035;
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    this.scene.add(this.pathGroup);

    // ---- 3D Particle System ----
    this.particles = new ParticleSystem3D();
    this.scene.add(this.particles.root);
  }

  public initCharacterStands(): void {
    if (this.playerStand) {
      this.scene.remove(this.playerStand.root);
      disposeCatStand(this.playerStand);
    }
    if (this.chefStand) {
      this.scene.remove(this.chefStand.root);
      disposeCatStand(this.chefStand);
    }
    // Generous cute cat scales relative to 0.74-high tables!
    this.playerStand = createCatStand('player', 1.38, true);
    this.scene.add(this.playerStand.root);

    this.chefStand = createCatStand('chef', 1.56, false);
    this.scene.add(this.chefStand.root);
  }

  public resetForNewShift(): void {
    for (const stand of this.customerStands.values()) {
      this.scene.remove(stand.root);
      disposeCatStand(stand);
    }
    this.customerStands.clear();

    for (const vis of this.trayVisuals.values()) {
      this.scene.remove(vis.root);
    }
    this.trayVisuals.clear();

    this.particles.clear();
    this.lastCarryKey = '';
    this.camInitialized = false;
    if (!this.playerStand || !this.chefStand) {
      this.initCharacterStands();
    }
  }

  public setTouchControlsActive(active: boolean): void {
    this.touchControlsActive = active;
  }

  public resize(width: number, height: number): void {
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.camera.aspect = this.viewW / this.viewH;
    this.camera.updateProjectionMatrix();
  }

  /** Three.js Raycaster: convert pointer click/tap into world tile (x, y) */
  public screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObject(this.diorama.raycastFloor, false);
    if (hits.length === 0) return null;
    const pt = hits[0].point;
    return { x: pt.x, y: pt.z };
  }

  public render(dt: number, timeNow: number): ProjectedOverlayData {
    const snap = this.engine.getSnapshot();

    // 1. Update zoomed player-centered angled diorama camera
    this.updateCamera(snap, dt);

    // 2. Subtle warm lighting evolution from 11:30 -> 14:00
    const afternoon = Math.min(1, snap.elapsedSec / 300);
    this.sunLight.color.setRGB(1.0, 0.94 - afternoon * 0.08, 0.82 - afternoon * 0.16);
    for (const pt of this.diorama.pendantLights) {
      pt.intensity = 1.55 + afternoon * 0.65;
    }

    // 3. Sync Player, Chef, Customers 3D paper-stands & animations
    this.syncPlayer(snap, dt, timeNow);
    this.syncChef(snap, dt, timeNow);
    this.syncCustomers(snap, dt, timeNow);

    // 4. Sync 3D miniature dishes on Tables & Kitchen Prep Counters + Stove flame
    this.syncTablesAndTrays(snap, dt, timeNow);

    // 5. Sync interaction highlight glow & floor ring + dotted click path
    this.syncHighlightsAndPath(snap, timeNow);

    // 6. Update 3D particles (dust puffs, steam, bubbles, sparkles, Zzz)
    this.particles.update(dt);

    // 7. Render Three.js WebGL frame!
    this.renderer.render(this.scene, this.camera);

    // 8. Compute projected 2D overlay positions (overhead bubbles, progress bars & OFF-SCREEN EDGE MARKERS!)
    return this.computeProjectedOverlay(snap);
  }

  private updateCamera(snap: GameSnapshot, dt: number): void {
    // Player world center
    const px = snap.player.x + 0.5;
    const pz = snap.player.y + 0.5;

    // Gentle edge clamping tuned for the pulled-back diorama view
    const clampedX = Math.max(5.8, Math.min(MAP_COLS - 5.8, px));
    const clampedZ = Math.max(5.0, Math.min(MAP_ROWS - 4.4, pz));

    if (!this.camInitialized) {
      this.camFocus.set(clampedX, 0.35, clampedZ);
      this.camInitialized = true;
    } else {
      const smooth = 1 - Math.exp(-dt * 5.8);
      this.camFocus.x += (clampedX - this.camFocus.x) * smooth;
      this.camFocus.z += (clampedZ - this.camFocus.z) * smooth;
    }

    // Pulled-back angled diorama camera (~1.42x farther than 10.6 -> ~15.0 on PC, ~13.8 on ultra-wide landscape phones!)
    const aspect = this.viewW / Math.max(1, this.viewH);
    const pitchRad = THREE.MathUtils.degToRad(54);
    const camDist = aspect > 1.85 ? 13.8 : 15.0;
    const heightY = Math.sin(pitchRad) * camDist;
    const backZ = Math.cos(pitchRad) * camDist;

    this.camera.position.set(this.camFocus.x, heightY, this.camFocus.z + backZ);
    this.camera.lookAt(this.camFocus.x, 0.35, this.camFocus.z);
    this.camera.updateMatrixWorld();
  }

  private syncPlayer(snap: GameSnapshot, dt: number, timeNow: number): void {
    if (!this.playerStand) return;
    const p = snap.player;
    const px = p.x + 0.5;
    const pz = p.y + 0.5;

    this.playerStand.root.position.set(px, 0, pz);

    const hop = p.isMoving
      ? Math.abs(Math.sin(p.animTime)) * 0.2
      : Math.sin(p.animTime) * 0.025;
    const tilt = p.isMoving
      ? Math.sin(p.animTime) * 0.1
      : p.busyAction
        ? Math.sin(timeNow * 14) * 0.11
        : 0;

    this.playerStand.pivot.position.y = hop;
    this.playerStand.pivot.rotation.z = tilt;
    this.playerStand.pivot.scale.set(p.facing < 0 ? -1 : 1, 1, 1);

    // Subtle pulse on player ground ring
    if (this.playerStand.ring) {
      const s = 1 + Math.sin(timeNow * 4) * 0.04;
      this.playerStand.ring.scale.set(s, s, 1);
    }

    // Footstep white dust puffs (Overcooked juice!)
    if (p.isMoving) {
      this.dustAccum += dt;
      if (this.dustAccum >= 0.17) {
        this.dustAccum = 0;
        this.particles.emitFootstepDust(px, pz);
      }
    } else {
      this.dustAccum = 0.12;
    }

    // Busy action particles (washing bubbles / dressing sparkles / tea steam)
    if (p.busyAction) {
      this.busyParticleAccum += dt;
      if (this.busyParticleAccum >= 0.09) {
        this.busyParticleAccum = 0;
        if (p.busyAction.kind === 'washing') {
          this.particles.emitWashBubbles(p.busyAction.x, 0.9, p.busyAction.y);
        } else if (p.busyAction.kind === 'dressing') {
          this.particles.emitSparkle(p.busyAction.x, 1.05, p.busyAction.y, '#c8f065');
          this.particles.emitSparkle(p.busyAction.x, 1.05, p.busyAction.y, '#ffd84d');
        } else {
          this.particles.emitSteam(p.busyAction.x, 1.05, p.busyAction.y);
        }
      }
    }

    // Sync 3D miniature carried prop in front of player cat!
    const carryKey =
      p.carry.kind === 'side'
        ? `side:${p.carry.sideType}`
        : p.carry.kind === 'tray_ready'
          ? `tray:${p.carry.tableId}:${p.carry.menuChoice}`
          : p.carry.kind;
    if (carryKey !== this.lastCarryKey) {
      this.lastCarryKey = carryKey;
      while (this.playerStand.carryMount.children.length > 0) {
        this.playerStand.carryMount.remove(this.playerStand.carryMount.children[0]);
      }
      const prop = buildCarryPropGroup(p.carry, snap.menu);
      if (prop) {
        this.playerStand.carryMount.add(prop);
      }
    }
    this.playerStand.carryMount.position.set(p.facing * 0.34, 0.56 + hop * 0.7, 0.42);
  }

  private syncChef(snap: GameSnapshot, _dt: number, timeNow: number): void {
    if (!this.chefStand) return;
    const chef = snap.chef;
    const cx = chef.x + 0.5;
    const cz = chef.y + 0.5;

    this.chefStand.root.position.set(cx, 0, cz);
    const isWalking = chef.path.length > 0;
    const isCooking = chef.state === 'cooking' || chef.state === 'plating';

    const hop = isWalking
      ? Math.abs(Math.sin(chef.animTime)) * 0.17
      : isCooking
        ? Math.abs(Math.sin(timeNow * 10)) * 0.08
        : Math.sin(timeNow * 2.3) * 0.02;
    const tilt = isWalking
      ? Math.sin(chef.animTime) * 0.08
      : isCooking
        ? Math.sin(timeNow * 10) * 0.07
        : 0;

    this.chefStand.pivot.position.y = hop;
    this.chefStand.pivot.rotation.z = tilt;
    this.chefStand.pivot.scale.set(chef.facing < 0 ? -1 : 1, 1, 1);
  }

  private syncCustomers(snap: GameSnapshot, dt: number, timeNow: number): void {
    const activeUids = new Set<number>();

    this.sleepZzzAccum += dt;
    this.playNoteAccum += dt;
    const shouldEmitZzz = this.sleepZzzAccum >= 0.85;
    if (shouldEmitZzz) this.sleepZzzAccum = 0;
    const shouldEmitPlay = this.playNoteAccum >= 0.6;
    if (shouldEmitPlay) this.playNoteAccum = 0;

    for (const c of snap.customers) {
      activeUids.add(c.uid);
      let stand = this.customerStands.get(c.uid);
      if (!stand) {
        stand = createCatStand(c.catId, 1.32, false);
        this.customerStands.set(c.uid, stand);
        this.scene.add(stand.root);
      }

      const cx = c.x + 0.5;
      const cz = c.y + 0.5;
      stand.root.position.set(cx, 0, cz);

      const isWalking =
        c.state === 'entering' || c.state === 'walking_to_register' || c.state === 'leaving';
      const isSeated =
        !isWalking && c.state !== 'waiting_register' && c.state !== 'paying';
      const seatLift = isSeated ? 0.2 : 0;

      let hop = 0;
      let tilt = 0;
      let sx = c.facing < 0 ? -1 : 1;
      let sy = 1;

      if (isWalking) {
        hop = Math.abs(Math.sin(c.animTime)) * 0.16;
        tilt = Math.sin(c.animTime) * 0.09;
      } else if (c.state === 'sleeping') {
        // Curled / tilted sideways with gentle breathing + floating 3D Zzz!
        const breathe = Math.sin(timeNow * 2.1 + c.uid) * 0.06;
        tilt = c.facing >= 0 ? -1.18 : 1.18;
        sx = (c.facing < 0 ? -1 : 1) * (1 + breathe);
        sy = 0.88 - breathe * 0.6;
        hop = 0.18;
        if (shouldEmitZzz && Math.random() < 0.75) {
          this.particles.emitSleepZzz(cx, 1.15, cz);
        }
      } else if (c.state === 'playing') {
        // Happy playful bounce & sway + 3D notes/sparkles!
        hop = Math.abs(Math.sin(timeNow * 7.2 + c.uid)) * 0.24;
        tilt = Math.sin(timeNow * 7.2 + c.uid) * 0.17;
        if (shouldEmitPlay && Math.random() < 0.7) {
          this.particles.emitPlayNote(cx, 1.28, cz);
        }
      } else if (c.state === 'waking_up') {
        hop = Math.sin(Math.min(1, (0.45 - c.stateTimer) / 0.45) * Math.PI) * 0.42;
        sy = 1.12;
      } else if (c.state === 'eating') {
        hop = Math.abs(Math.sin(timeNow * 5 + c.uid)) * 0.08;
        sy = 1 - Math.abs(Math.sin(timeNow * 5 + c.uid)) * 0.05;
      } else {
        sy = 1 + Math.sin(timeNow * 2.8 + c.uid) * 0.025;
      }

      stand.pivot.position.y = seatLift + hop;
      stand.pivot.rotation.z = tilt;
      stand.pivot.scale.set(sx, sy, 1);
    }

    // Cleanup departed customers
    for (const [uid, stand] of this.customerStands.entries()) {
      if (!activeUids.has(uid)) {
        this.scene.remove(stand.root);
        disposeCatStand(stand);
        this.customerStands.delete(uid);
      }
    }
  }

  private syncTablesAndTrays(snap: GameSnapshot, dt: number, timeNow: number): void {
    // Tables ①〜⑦ miniature cups / served meals / dirty dishes
    for (const rt of snap.tables) {
      const mini = this.tableMiniatures.get(rt.tableId);
      if (!mini) continue;
      mini.teaCup.visible = rt.hasTeaCup && !rt.dirty;
      mini.dirtyStack.visible = rt.dirty;

      if (rt.hasServedMeal && !rt.dirty && rt.servedMenuChoice) {
        mini.mealTray.root.visible = true;
        const lunch = rt.servedMenuChoice === 'A' ? snap.menu.lunchA : snap.menu.lunchB;
        mini.mealTray.saladGroup.visible = lunch.sideType === 'salad';
        mini.mealTray.dressingDots.visible = lunch.sideType === 'salad';
        mini.mealTray.kobachiGroup.visible = lunch.sideType === 'kobachi';
        mini.mealTray.soupGroup.visible = true;
        (mini.mealTray.soupLiquid.material as THREE.MeshStandardMaterial).color.set(snap.menu.soupColor);
        mini.mealTray.mainGroup.visible = true;
        (mini.mealTray.mainFood.material as THREE.MeshStandardMaterial).color.set(lunch.mainColor);
        mini.mealTray.glowRing.visible = false;
      } else {
        mini.mealTray.root.visible = false;
      }
    }

    // Kitchen Prep Counter trays (TRAY_SLOTS 0..6)
    const activeSlots = new Set<number>();
    for (const tray of snap.trays) {
      activeSlots.add(tray.slotId);
      let vis = this.trayVisuals.get(tray.slotId);
      if (!vis) {
        vis = createTrayVisual();
        const slot = TRAY_SLOTS[tray.slotId];
        vis.root.position.set(slot.x + 0.5, 0.92, slot.y + 0.5);
        this.trayVisuals.set(tray.slotId, vis);
        this.scene.add(vis.root);
      }
      syncTrayVisual(vis, tray, snap.menu, timeNow);
    }
    for (const [sid, vis] of this.trayVisuals.entries()) {
      if (!activeSlots.has(sid)) {
        this.scene.remove(vis.root);
        this.trayVisuals.delete(sid);
      }
    }

    // Update 3D soup pot liquid color on north end of upper prep counter!
    (this.diorama.soupPotLiquid.material as THREE.MeshStandardMaterial).color.set(
      snap.menu.soupColor
    );

    // Stove cooking animation + soup pot steam!
    const cookingOrder = snap.chefOrders.find((o) => o.status === 'cooking');
    this.diorama.stoveBurnerGlow.visible = Boolean(cookingOrder);
    this.diorama.stoveSkillet.visible = Boolean(cookingOrder);
    this.steamAccum += dt;
    if (cookingOrder) {
      const fl = 0.85 + Math.sin(timeNow * 22) * 0.18;
      this.diorama.stoveBurnerGlow.scale.set(fl, 1, fl);
      this.diorama.stoveSkillet.rotation.y = Math.sin(timeNow * 12) * 0.08;
      if (this.steamAccum >= 0.22) {
        this.steamAccum = 0;
        this.particles.emitSteam(20.5, 1.15, 16.0);
        if (Math.random() < 0.45) {
          this.particles.emitSparkle(20.5, 1.1, 16.0, '#ffae3b');
        }
        // Subtle steam from the soup pot on upper prep counter too
        if (Math.random() < 0.4) {
          this.particles.emitSteam(17.0, 1.4, 8.5);
        }
      }
    } else if (this.steamAccum >= 0.5) {
      this.steamAccum = 0;
      // Gentle cozy soup pot steam on north end of upper prep counter (x=16..17, y=8)
      this.particles.emitSteam(17.0, 1.4, 8.5);
    }
  }

  private syncHighlightsAndPath(snap: GameSnapshot, timeNow: number): void {
    // Reset previous emissive highlights
    for (const m of this.highlightedMaterials) {
      m.emissive.set('#000000');
      m.emissiveIntensity = 0;
    }
    this.highlightedMaterials.clear();

    const hint = snap.activeHint;
    if (hint && !snap.player.busyAction) {
      this.highlightRing.visible = true;
      const pulse = 1 + Math.sin(timeNow * 6) * 0.09;
      this.highlightRing.scale.set(pulse, pulse, 1);

      if (hint.target.kind === 'table') {
        const targetTableId = hint.target.tableId;
        const tbl = TABLES.find((t) => t.id === targetTableId);
        if (tbl) {
          this.highlightRing.position.set(tbl.x + tbl.w / 2, 0.035, tbl.y + tbl.h / 2);
          const meshes = this.diorama.tableHighlightMeshes.get(tbl.id) ?? [];
          this.applyEmissivePulse(meshes, timeNow);
        }
      } else if (hint.target.kind === 'station') {
        const targetStationId = hint.target.stationId;
        const st = STATIONS.find((s) => s.id === targetStationId);
        if (st) {
          const sx = hint.target.slotId !== undefined ? TRAY_SLOTS[hint.target.slotId].x + 0.5 : st.x + st.w / 2;
          const sz = hint.target.slotId !== undefined ? TRAY_SLOTS[hint.target.slotId].y + 0.5 : st.y + st.h / 2;
          this.highlightRing.position.set(sx, 0.035, sz);
          const meshes = this.diorama.stationHighlightMeshes.get(st.id) ?? [];
          this.applyEmissivePulse(meshes, timeNow);
        }
      } else if (hint.target.kind === 'chef') {
        this.highlightRing.position.set(snap.chef.x + 0.5, 0.035, snap.chef.y + 0.5);
      }
    } else {
      this.highlightRing.visible = false;
    }

    // Dotted paw-path markers when walking via mouse click
    while (this.pathGroup.children.length > 0) {
      const c = this.pathGroup.children[0] as THREE.Mesh;
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
      this.pathGroup.remove(c);
    }
    if (snap.player.path.length > 0) {
      for (let i = 0; i < snap.player.path.length; i++) {
        const pt = snap.player.path[i];
        const isLast = i === snap.player.path.length - 1;
        const dot = new THREE.Mesh(
          new THREE.CircleGeometry(isLast ? 0.22 : 0.11, 14),
          new THREE.MeshBasicMaterial({
            color: isLast ? '#ffd257' : '#fff5d9',
            transparent: true,
            opacity: isLast ? 0.85 : 0.6,
            depthWrite: false,
          })
        );
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(pt.x + 0.5, 0.03, pt.y + 0.5);
        this.pathGroup.add(dot);
      }
    }
  }

  private applyEmissivePulse(meshes: THREE.Mesh[], timeNow: number): void {
    const strength = 0.2 + Math.sin(timeNow * 6) * 0.1;
    for (const mesh of meshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) {
        mat.emissive.set('#ffd275');
        mat.emissiveIntensity = strength;
        this.highlightedMaterials.add(mat);
      }
    }
  }

  private projectWorld(wx: number, wy: number, wz: number): {
    sx: number;
    sy: number;
    inView: boolean;
    behind: boolean;
  } {
    this.tmpVec.set(wx, wy, wz);
    this.tmpVec.project(this.camera);
    const behind = this.tmpVec.z > 1;
    let ndcX = this.tmpVec.x;
    let ndcY = this.tmpVec.y;
    if (behind) {
      ndcX = -ndcX;
      ndcY = -ndcY;
    }
    const sx = (ndcX * 0.5 + 0.5) * this.viewW;
    const sy = (-ndcY * 0.5 + 0.5) * this.viewH;
    const margin = 12;
    const inView =
      !behind &&
      sx >= margin &&
      sx <= this.viewW - margin &&
      sy >= margin &&
      sy <= this.viewH - margin;
    return { sx, sy, inView, behind };
  }

  private clampToScreenEdge(sx: number, sy: number): { x: number; y: number; angleRad: number } {
    const cx = this.viewW / 2;
    const cy = this.viewH / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const angleRad = Math.atan2(dy, dx);

    const padX = 34;
    const padTop = 36;
    const padBottom = 38;
    const halfW = cx - padX;
    const halfHTop = cy - padTop;
    const halfHBot = cy - padBottom;

    const scaleX = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
    const scaleY =
      dy < -0.001 ? halfHTop / Math.abs(dy) : dy > 0.001 ? halfHBot / Math.abs(dy) : Infinity;
    const t = Math.min(scaleX, scaleY);

    let x = cx + dx * t;
    let y = cy + dy * t;

    const compactLandscape = this.viewH <= 480;
    const ticketSafeY = compactLandscape ? 106 : 148;
    const ticketSafeX = compactLandscape ? Math.min(430, this.viewW * 0.56) : 540;
    const clockSafeY = compactLandscape ? 78 : 92;

    // Keep clear of enlarged top-left order tickets & top-right clock/score pill
    if (y < ticketSafeY && x < ticketSafeX) {
      y = ticketSafeY;
    } else if (y < clockSafeY && x > this.viewW - 340) {
      y = clockSafeY;
    }

    // Keep clear of bottom-center carry/action pills
    const bottomCenterSafe = compactLandscape ? 108 : 140;
    if (y > this.viewH - bottomCenterSafe && Math.abs(x - cx) < 210) {
      y = this.viewH - bottomCenterSafe;
    }

    // Keep clear of mobile bottom-left virtual joystick & bottom-right action button
    if (this.touchControlsActive) {
      if (x < 168 && y > this.viewH - 168) {
        y = Math.min(y, this.viewH - 172);
      }
      if (x > this.viewW - 156 && y > this.viewH - 158) {
        y = Math.min(y, this.viewH - 162);
      }
    }

    return { x, y, angleRad };
  }

  private computeProjectedOverlay(snap: GameSnapshot): ProjectedOverlayData {
    const edgeMarkers: EdgeMarker[] = [];
    const bubbles: InWorldBubble[] = [];
    const progressBars: InWorldProgress[] = [];
    const floatingTexts: ProjectedOverlayData['floatingTexts'] = [];

    const addTarget = (
      id: string,
      wx: number,
      wy: number,
      wz: number,
      edgeInfo: { kind: EdgeMarkerKind; icon: string; badge: string; priority: number } | null,
      bubbleInfo: { text: string; tone: InWorldBubble['tone'] } | null
    ) => {
      // Check body visibility near mid-height (wy * 0.55) so edge markers vanish the moment the cat enters view!
      const bodyProj = this.projectWorld(wx, Math.max(0.55, wy * 0.55), wz);
      const headProj = this.projectWorld(wx, wy, wz);
      if (bodyProj.inView || headProj.inView) {
        if (bubbleInfo) {
          bubbles.push({
            id,
            screenX: headProj.sx,
            screenY: headProj.sy,
            text: bubbleInfo.text,
            tone: bubbleInfo.tone,
          });
        }
      } else if (edgeInfo) {
        const edge = this.clampToScreenEdge(bodyProj.sx, bodyProj.sy);
        edgeMarkers.push({
          id,
          kind: edgeInfo.kind,
          icon: edgeInfo.icon,
          badge: edgeInfo.badge,
          screenX: edge.x,
          screenY: edge.y,
          angleRad: edge.angleRad,
          priority: edgeInfo.priority,
        });
      }
    };

    // 1. Customers (overhead status/bubbles + off-screen direction markers!)
    for (const c of snap.customers) {
      const badge = TABLES.find((t) => t.id === c.tableId)?.badge ?? `${c.tableId}`;
      const wx = c.x + 0.5;
      const wz = c.y + 0.5;

      if (c.state === 'waiting_tea') {
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.75,
          wz,
          { kind: 'tea_order', icon: '🍵', badge, priority: 8 },
          { text: `${badge} 🍵お茶まち`, tone: 'tea' }
        );
      } else if (c.state === 'waiting_order' && c.menuChoice) {
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.75,
          wz,
          { kind: 'tea_order', icon: '✋', badge: `${badge}${c.menuChoice}`, priority: 9 },
          {
            text: `${badge} ✋${c.menuChoice}ランチ!`,
            tone: c.menuChoice === 'A' ? 'orderA' : 'orderB',
          }
        );
      } else if (c.state === 'sleeping') {
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.55,
          wz,
          { kind: 'sleep', icon: '💤', badge, priority: 9 },
          { text: '💤 ぐうぐう…（声かけOK）', tone: 'sleep' }
        );
      } else if (c.state === 'playing') {
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.8,
          wz,
          { kind: 'play', icon: '🎵', badge, priority: 8 },
          { text: c.bubbleText ?? 'るんるん♪', tone: 'play' }
        );
      } else if (c.state === 'waiting_food' && c.menuChoice) {
        const holdingTheirTray =
          snap.player.carry.kind === 'tray_ready' && snap.player.carry.tableId === c.tableId;
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.72,
          wz,
          holdingTheirTray
            ? { kind: 'ready_food', icon: '🍽️', badge, priority: 10 }
            : null,
          { text: holdingTheirTray ? `${badge} 🍽️お届け！` : `${badge} ⏳${c.menuChoice}まち`, tone: holdingTheirTray ? 'ready' : 'wait' }
        );
      } else if (c.state === 'eating') {
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.72,
          wz,
          null,
          { text: c.bubbleText ?? '😋 もぐもぐ♪', tone: 'eat' }
        );
      } else if (c.bubbleText) {
        addTarget(`cust-${c.uid}`, wx, 1.75, wz, null, { text: c.bubbleText, tone: 'speech' });
      }
    }

    // 2. Dirty Tables (lime-green offscreen marker 🧼 + overhead badge)
    for (const rt of snap.tables) {
      if (rt.dirty && rt.occupantUid === null) {
        const tbl = TABLES.find((t) => t.id === rt.tableId)!;
        addTarget(
          `dirty-${rt.tableId}`,
          tbl.x + tbl.w / 2,
          1.35,
          tbl.y + tbl.h / 2,
          { kind: 'dirty', icon: '🧼', badge: tbl.badge, priority: 7 },
          { text: `${tbl.badge} 🧼片付けまち`, tone: 'dirty' }
        );
      }
    }

    // 3. Kitchen Trays (Ready food orange marker 🍽️ + undressed salad tag!)
    for (const tray of snap.trays) {
      const slot = TRAY_SLOTS[tray.slotId];
      const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? `${tray.tableId}`;
      const complete = this.engine.isTrayComplete(tray);
      if (complete) {
        addTarget(
          `tray-${tray.slotId}`,
          slot.x + 0.5,
          1.45,
          slot.y + 0.5,
          { kind: 'ready_food', icon: '🍽️', badge, priority: 10 },
          { text: `${badge} ✨配膳OK!`, tone: 'ready' }
        );
      } else if (tray.sideState === 'salad_undressed') {
        addTarget(`tray-d-${tray.slotId}`, slot.x + 0.5, 1.4, slot.y + 0.5, null, {
          text: `${badge} 🥗ドレッシング!`,
          tone: 'dressing',
        });
      }
    }

    // 4. Chef speech bubble + memo relay offscreen pointer when player carries order slips
    const chefWx = snap.chef.x + 0.5;
    const chefWz = snap.chef.y + 0.5;
    addTarget(
      'chef-main',
      chefWx,
      1.95,
      chefWz,
      snap.player.memos.length > 0
        ? { kind: 'chef_memo', icon: '📝', badge: `${snap.player.memos.length}件`, priority: 9 }
        : null,
      snap.chef.bubbleText ? { text: snap.chef.bubbleText, tone: 'chef' } : null
    );

    // 5. Helpful offscreen kitchen pointers when carrying dirty/clean dishes
    if (snap.player.carry.kind === 'dirty_dishes') {
      addTarget(
        'guide-sink',
        13.5,
        1.2,
        12.5,
        { kind: 'wash', icon: '🫧', badge: '洗う', priority: 8 },
        null
      );
    } else if (snap.player.carry.kind === 'clean_dishes') {
      addTarget(
        'guide-cupboard',
        13.5,
        1.4,
        9.5,
        { kind: 'cupboard', icon: '✨', badge: '戻す', priority: 8 },
        null
      );
    }

    // 6. Stove cooking progress & player busy progress bars
    const cookingOrder = snap.chefOrders.find((o) => o.status === 'cooking');
    if (cookingOrder) {
      const sp = this.projectWorld(20.5, 1.65, 16.0);
      if (sp.inView) {
        const badge = TABLES.find((t) => t.id === cookingOrder.tableId)?.badge ?? '';
        progressBars.push({
          screenX: sp.sx,
          screenY: sp.sy,
          label: `🔥 ${badge}${cookingOrder.menuChoice}調理中`,
          progress: cookingOrder.cookProgress,
          color: '#f0822b',
        });
      }
    }
    if (snap.player.busyAction) {
      const act = snap.player.busyAction;
      const ap = this.projectWorld(act.x, 1.65, act.y);
      const label =
        act.kind === 'dressing'
          ? '🥗 ドレッシング中…'
          : act.kind === 'washing'
            ? '🫧 食器洗い中…'
            : act.kind === 'pouring_tea'
              ? '🍵 お茶を注ぎ中…'
              : '🍲 スープよそい中…';
      progressBars.push({
        screenX: ap.sx,
        screenY: ap.sy,
        label,
        progress: act.progress,
        color: act.kind === 'washing' ? '#49b4e3' : '#f0b835',
      });
    }

    // 7. Floating feedback effects
    for (const ef of snap.effects) {
      const ep = this.projectWorld(ef.x, 1.85 + (1 - ef.life / ef.maxLife) * 0.7, ef.y);
      if (ep.inView) {
        floatingTexts.push({
          id: ef.id,
          screenX: ep.sx,
          screenY: ep.sy,
          text: ef.text,
          color: ef.color,
          alpha: Math.max(0, Math.min(1, ef.life / ef.maxLife)),
        });
      }
    }

    // 8. De-overlap edge markers so two offscreen indicators never hide each other!
    this.resolveEdgeMarkerOverlaps(edgeMarkers);

    return { edgeMarkers, bubbles, progressBars, floatingTexts };
  }

  private resolveEdgeMarkerOverlaps(markers: EdgeMarker[]): void {
    markers.sort((a, b) => b.priority - a.priority);
    const minDist = 58;
    const padX = 34;
    const padTop = 76;
    const padBottom = 64;

    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < markers.length; i++) {
        for (let j = i + 1; j < markers.length; j++) {
          const a = markers[i];
          const b = markers[j];
          const dx = b.screenX - a.screenX;
          const dy = b.screenY - a.screenY;
          const dist = Math.hypot(dx, dy);
          if (dist < minDist) {
            const push = (minDist - dist) * 0.55;
            // Push tangentially along whichever border they're sitting near
            const nearVerticalEdge =
              a.screenX <= padX + 10 || a.screenX >= this.viewW - padX - 10;
            if (nearVerticalEdge) {
              const dir = dy >= 0 ? 1 : -1;
              a.screenY = Math.max(padTop, Math.min(this.viewH - padBottom, a.screenY - dir * push));
              b.screenY = Math.max(padTop, Math.min(this.viewH - padBottom, b.screenY + dir * push));
            } else {
              const dir = dx >= 0 ? 1 : -1;
              a.screenX = Math.max(padX, Math.min(this.viewW - padX, a.screenX - dir * push));
              b.screenX = Math.max(padX, Math.min(this.viewW - padX, b.screenX + dir * push));
            }
          }
        }
      }
    }
  }
}
