import * as THREE from 'three';
import { createDefaultEnvironment, type IslandEnvironment } from '../../data/islandWeather';
import { MAP_COLS, MAP_ROWS, STATIONS, TABLES, TRAY_SLOTS } from '../../data/mapLayout';
import type { GameEngine, GameSnapshot } from '../../engine/gameEngine';
import {
  PLAYER_SLOT_COLORS,
  type CustomerCarryKind,
  type CustomerState,
  type PlayerSlot,
} from '../../types/game';
import { createCatStand, disposeCatStand, type CatStandHandle } from './catBillboard';
import {
  buildKominkaDiorama,
  createOsusowakeGiftMesh,
  type DioramaHandles,
} from './dioramaBuilder';
import {
  buildCarryPropGroup,
  createCakeSliceMesh,
  createCleanDishesMesh,
  createCoffeeMugMesh,
  createDirtyDishesMesh,
  createEventDishMesh,
  createMikanPeelClusterMesh,
  createPuddingMesh,
  createTeacupMesh,
  createTrayVisual,
  syncTrayVisual,
  type TrayVisualGroup,
} from './foodMiniatures';
import { ParticleSystem3D } from './particleSystem';

export type EdgeMarkerKind =
  | 'tea_order'
  | 'ready_food'
  | 'sleep'
  | 'play'
  | 'dirty'
  | 'chef_memo'
  | 'wash'
  | 'cupboard'
  | 'register';

export interface EdgeMarker {
  id: string;
  kind: EdgeMarkerKind;
  icon: string;
  badge: string;
  screenX: number;
  screenY: number;
  angleRad: number;
  priority: number;
}

export interface InWorldBubble {
  id: string;
  screenX: number;
  screenY: number;
  text: string;
  tone:
    | 'tea'
    | 'orderA'
    | 'orderB'
    | 'wait'
    | 'sleep'
    | 'play'
    | 'eat'
    | 'ready'
    | 'dirty'
    | 'speech'
    | 'chef'
    | 'dressing'
    | 'register'
    | 'neighbor'
    | 'emote_meow'
    | 'emote_purr'
    | 'emote_bow'
    | 'p1'
    | 'p2'
    | 'p3'
    | 'p4';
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
  floatingTexts: Array<{
    id: number;
    screenX: number;
    screenY: number;
    text: string;
    color: string;
    alpha: number;
  }>;
}

interface TableMiniatures {
  teaCup: THREE.Group;
  mealTray: TrayVisualGroup;
  eventDish: THREE.Group;
  cafeCoffee: THREE.Group;
  cafeCake: THREE.Group;
  cafePudding: THREE.Group;
  dirtyStack: THREE.Group;
}

interface PlayerVisualEntry {
  stand: CatStandHandle;
  catId: string;
  lastCarryKey: string;
  dustAccum: number;
  busyAccum: number;
  smoothX: number;
  smoothZ: number;
  initialized: boolean;
  isCoopColor: boolean;
}

interface SmoothCustEntry {
  stand: CatStandHandle;
  smoothX: number;
  smoothZ: number;
  initialized: boolean;
  lastCarryKind: CustomerCarryKind;
  dirtyMesh: THREE.Group | null;
  cleanMesh: THREE.Group | null;
  washParticleAccum: number;
  prevState: CustomerState;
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

  // Cat paper-stands (supports 1P, 2P, 3P + smooth Lerp interpolation!)
  private playerVisuals = new Map<PlayerSlot, PlayerVisualEntry>();
  private chefStand: CatStandHandle | null = null;
  private chefSmoothX = 18.5;
  private chefSmoothZ = 15.5;
  private chefSmoothInit = false;
  private customerStands = new Map<number, SmoothCustEntry>();

  // Dynamic 3D miniature dishes, Osusowake gifts, Hangout props & neighbor visitor
  private trayVisuals = new Map<number, TrayVisualGroup>();
  private tableMiniatures = new Map<number, TableMiniatures>();
  private giftMeshes = new Map<number, THREE.Group>();
  private hangoutTeaMeshes = new Map<number, THREE.Group>();
  private hangoutPeelMeshes = new Map<number, THREE.Group>();
  private hangoutNpcStands = new Map<number, CatStandHandle>();
  private hangoutTeaSteamAccum = 0;
  private neighborVisual: {
    uid: number;
    stand: CatStandHandle;
    smoothX: number;
    smoothZ: number;
  } | null = null;
  private seenEmoteSeq = new Map<PlayerSlot, number>();
  private activeEnv: IslandEnvironment = createDefaultEnvironment();
  private weatherParticleAccum = 0;
  private makanaiFxAccum = 0;
  private neighborHeartAccum = 0;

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
  private steamAccum = 0;
  private sleepZzzAccum = 0;
  private playNoteAccum = 0;

  // Viewport & virtual 90° rotation state
  private tmpVec = new THREE.Vector3();
  private viewW = 1280;
  private viewH = 800;
  private touchControlsActive = false;
  private virtualLandscape = false;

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

    this.camera = new THREE.PerspectiveCamera(41, 16 / 10, 0.5, 90);

    // Cozy Kominka Lighting Rig
    this.hemiLight = new THREE.HemisphereLight('#fff6e3', '#8c5f3d', 0.96);
    this.scene.add(this.hemiLight);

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

    const fillLight = new THREE.DirectionalLight('#dceeff', 0.34);
    fillLight.position.set(28, 12, 10);
    this.scene.add(fillLight);

    this.diorama = buildKominkaDiorama(engine.map);
    this.scene.add(this.diorama.root);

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

      const eventDish = createEventDishMesh('#d98a36');
      eventDish.position.set(cx + 0.1, tableTopY, cz + 0.04);
      eventDish.visible = false;
      this.scene.add(eventDish);

      const cafeCoffee = createCoffeeMugMesh();
      cafeCoffee.position.set(cx - 0.14, tableTopY, cz + 0.08);
      cafeCoffee.visible = false;
      this.scene.add(cafeCoffee);

      const cafeCake = createCakeSliceMesh();
      cafeCake.position.set(cx + 0.22, tableTopY, cz + 0.06);
      cafeCake.visible = false;
      this.scene.add(cafeCake);

      const cafePudding = createPuddingMesh();
      cafePudding.position.set(cx + 0.22, tableTopY, cz + 0.06);
      cafePudding.visible = false;
      this.scene.add(cafePudding);

      const dirtyStack = createDirtyDishesMesh();
      dirtyStack.position.set(cx + 0.14, tableTopY, cz + 0.04);
      dirtyStack.visible = false;
      this.scene.add(dirtyStack);

      this.tableMiniatures.set(tbl.id, {
        teaCup,
        mealTray,
        eventDish,
        cafeCoffee,
        cafeCake,
        cafePudding,
        dirtyStack,
      });
    }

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

    this.particles = new ParticleSystem3D();
    this.scene.add(this.particles.root);
  }

  public initCharacterStands(): void {
    if (this.chefStand) {
      this.scene.remove(this.chefStand.root);
      disposeCatStand(this.chefStand);
    }
    this.chefStand = createCatStand('chef', 1.56, false);
    this.scene.add(this.chefStand.root);
  }

  public resetForNewShift(): void {
    for (const pv of this.playerVisuals.values()) {
      this.scene.remove(pv.stand.root);
      disposeCatStand(pv.stand);
    }
    this.playerVisuals.clear();

    for (const entry of this.customerStands.values()) {
      this.scene.remove(entry.stand.root);
      disposeCatStand(entry.stand);
    }
    this.customerStands.clear();

    for (const vis of this.trayVisuals.values()) {
      this.scene.remove(vis.root);
    }
    this.trayVisuals.clear();

    for (const gm of this.giftMeshes.values()) {
      this.scene.remove(gm);
    }
    this.giftMeshes.clear();

    for (const tm of this.hangoutTeaMeshes.values()) {
      this.scene.remove(tm);
    }
    this.hangoutTeaMeshes.clear();

    for (const pm of this.hangoutPeelMeshes.values()) {
      this.scene.remove(pm);
    }
    this.hangoutPeelMeshes.clear();

    for (const st of this.hangoutNpcStands.values()) {
      this.scene.remove(st.root);
      disposeCatStand(st);
    }
    this.hangoutNpcStands.clear();

    if (this.neighborVisual) {
      this.scene.remove(this.neighborVisual.stand.root);
      disposeCatStand(this.neighborVisual.stand);
      this.neighborVisual = null;
    }
    this.seenEmoteSeq.clear();
    this.diorama.makanaiFeastGroup.visible = false;

    this.particles.clear();
    this.camInitialized = false;
    this.chefSmoothInit = false;
    if (!this.chefStand) {
      this.initCharacterStands();
    }
  }

  public setEnvironment(env: IslandEnvironment): void {
    this.activeEnv = { ...env };
    for (const [s, grp] of Object.entries(this.diorama.seasonalGroups)) {
      grp.visible = s === env.season;
    }
  }

  public setTouchControlsActive(active: boolean): void {
    this.touchControlsActive = active;
  }

  public setVirtualLandscape(active: boolean): void {
    this.virtualLandscape = active;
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

  /** Three.js Raycaster: supports BOTH normal orientation AND 90° rotated Virtual Landscape Mode! */
  public screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (this.virtualLandscape) {
      // #app is rotated +90deg CW: logical u along +clientY, logical v along -clientX
      const u = clientY - rect.top;
      const v = rect.right - clientX;
      this.pointerNdc.x = (u / Math.max(1, rect.height)) * 2 - 1;
      this.pointerNdc.y = -(v / Math.max(1, rect.width)) * 2 + 1;
    } else {
      this.pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    }

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.diorama.raycastFloor, false);
    if (hits.length === 0) return null;
    const pt = hits[0].point;
    return { x: pt.x, y: pt.z };
  }

  public render(
    dt: number,
    timeNow: number,
    snapshotOverride?: GameSnapshot,
    localSlot: PlayerSlot = 1,
    isGuestInterpolated = false
  ): ProjectedOverlayData {
    const snap = snapshotOverride ?? this.engine.getSnapshot(localSlot);

    // Sync weather & season from snapshot (Host-authoritative for multiplayer!)
    if (
      snap.environment.weather !== this.activeEnv.weather ||
      snap.environment.season !== this.activeEnv.season
    ) {
      this.setEnvironment(snap.environment);
    } else if (!this.diorama.seasonalGroups[this.activeEnv.season].visible) {
      this.setEnvironment(snap.environment);
    }

    // 1. Sync all active players (1P..4P) with smooth Lerp + Emote & Makanai animations
    this.syncPlayers(snap, dt, timeNow, localSlot, isGuestInterpolated);

    // 2. Camera follows LOCAL player in 'play', or glides warmly onto Table ③ in 'makanai'!
    this.updateCamera(snap, dt, localSlot);

    // 3. Daytime-fixed Osakishimojima Weather & Seasonal Lighting (NEVER dark sunset/night!)
    this.updateDaytimeWeatherLighting(dt, timeNow);

    // 4. Sync Chef, Customers, Neighbor Visitor & Placed Osusowake Gifts
    this.syncChef(snap, dt, timeNow, isGuestInterpolated);
    this.syncCustomers(snap, dt, timeNow, isGuestInterpolated);
    this.syncNeighborAndGifts(snap, dt, timeNow, isGuestInterpolated);

    // 5. Sync 3D miniature dishes on Tables & Kitchen Prep Counters + Makanai Feast + Hangout Props
    this.syncTablesAndTrays(snap, dt, timeNow);
    this.syncMakanaiFeast(snap, dt);
    this.syncHangoutProps(snap, dt, timeNow);

    // 6. Sync local player's interaction highlight & click path
    this.syncHighlightsAndPath(snap, timeNow);

    // 7. Update 3D particles
    this.particles.update(dt);

    // 8. Render Three.js WebGL frame!
    this.renderer.render(this.scene, this.camera);

    // 9. Compute projected 2D overlay positions (tags, emotes, neighbor bubbles & edge markers!)
    return this.computeProjectedOverlay(snap, localSlot);
  }

  private updateDaytimeWeatherLighting(dt: number, timeNow: number): void {
    const w = this.activeEnv.weather;
    const s = this.activeEnv.season;

    if (w === 'sunny') {
      const summerBoost = s === 'summer' ? 0.1 : 0;
      this.sunLight.color.set(s === 'autumn' ? '#ffe8bd' : '#fff3d6');
      this.sunLight.intensity = 1.48 + summerBoost;
      this.hemiLight.color.set('#fff8e8');
      this.hemiLight.groundColor.set('#8f623e');
      this.hemiLight.intensity = 1.0 + summerBoost * 0.5;
      for (const pt of this.diorama.pendantLights) pt.intensity = 1.5;
    } else if (w === 'cloudy') {
      this.sunLight.color.set('#ebf1f7');
      this.sunLight.intensity = 1.05;
      this.hemiLight.color.set('#e8eef5');
      this.hemiLight.groundColor.set('#7d6752');
      this.hemiLight.intensity = 1.08;
      for (const pt of this.diorama.pendantLights) pt.intensity = 1.72;
    } else if (w === 'rainy') {
      this.sunLight.color.set('#cde0f2');
      this.sunLight.intensity = 0.9;
      this.hemiLight.color.set('#d8e8f7');
      this.hemiLight.groundColor.set('#6e5c4c');
      this.hemiLight.intensity = 1.0;
      for (const pt of this.diorama.pendantLights) pt.intensity = 1.98;
    } else {
      // snowy crisp daytime
      this.sunLight.color.set('#f2f7ff');
      this.sunLight.intensity = 1.16;
      this.hemiLight.color.set('#eef6ff');
      this.hemiLight.groundColor.set('#7d6c5d');
      this.hemiLight.intensity = 1.1;
      for (const pt of this.diorama.pendantLights) pt.intensity = 1.85;
    }

    // Winter kerosene stove gentle cozy fire flicker
    if (s === 'winter') {
      const flicker = 0.9 + Math.sin(timeNow * 13) * 0.1 + Math.sin(timeNow * 21.7) * 0.06;
      this.diorama.winterStoveLight.intensity = 2.1 * flicker;
      this.diorama.winterStoveGlow.scale.set(1, 0.92 + flicker * 0.12, 1);
    }

    // Lightweight outdoor rain / snow particles right outside West & South windows
    if (w === 'rainy') {
      this.weatherParticleAccum += dt;
      if (this.weatherParticleAccum >= 0.075) {
        this.weatherParticleAccum = 0;
        const wz = Math.max(1, Math.min(28, this.camFocus.z + (Math.random() - 0.5) * 14));
        this.particles.emitRaindrop(-0.35 - Math.random() * 0.45, 4.8 + Math.random() * 1.4, wz);
        if (this.camFocus.z > 16) {
          const wx = Math.max(0.5, Math.min(10, this.camFocus.x + (Math.random() - 0.5) * 10));
          this.particles.emitRaindrop(wx, 4.8 + Math.random() * 1.2, 29.7 + Math.random() * 0.45);
        }
      }
    } else if (w === 'snowy') {
      this.weatherParticleAccum += dt;
      if (this.weatherParticleAccum >= 0.18) {
        this.weatherParticleAccum = 0;
        const wz = Math.max(1, Math.min(28, this.camFocus.z + (Math.random() - 0.5) * 14));
        this.particles.emitSnowflake(-0.3 - Math.random() * 0.6, 4.2 + Math.random() * 1.4, wz);
      }
    }
  }

  private syncNeighborAndGifts(
    snap: GameSnapshot,
    dt: number,
    timeNow: number,
    isGuestInterpolated: boolean
  ): void {
    // 1. Placed 3D Osusowake Gifts (mikan crate / fresh veggie basket)
    const activeGiftIds = new Set<number>();
    for (const gift of snap.placedGifts) {
      activeGiftIds.add(gift.id);
      if (!this.giftMeshes.has(gift.id)) {
        const mesh = createOsusowakeGiftMesh(gift.kind);
        mesh.position.set(gift.x, 0, gift.y);
        this.scene.add(mesh);
        this.giftMeshes.set(gift.id, mesh);
        // Celebrate newly placed gift with warm hearts!
        this.particles.emitHeart(gift.x, 0.85, gift.y, true);
        this.particles.emitHeart(gift.x + 0.18, 1.0, gift.y, false);
      }
    }
    for (const [gid, mesh] of this.giftMeshes.entries()) {
      if (!activeGiftIds.has(gid)) {
        this.scene.remove(mesh);
        this.giftMeshes.delete(gid);
      }
    }

    // 2. Visiting Neighbor Cat
    const nv = snap.neighborVisitor;
    if (!nv) {
      if (this.neighborVisual) {
        this.scene.remove(this.neighborVisual.stand.root);
        disposeCatStand(this.neighborVisual.stand);
        this.neighborVisual = null;
      }
      return;
    }

    if (!this.neighborVisual || this.neighborVisual.uid !== nv.uid) {
      if (this.neighborVisual) {
        this.scene.remove(this.neighborVisual.stand.root);
        disposeCatStand(this.neighborVisual.stand);
      }
      const stand = createCatStand(nv.catId, 1.32, false);
      this.scene.add(stand.root);
      this.neighborVisual = {
        uid: nv.uid,
        stand,
        smoothX: nv.x + 0.5,
        smoothZ: nv.y + 0.5,
      };
    }

    const targetX = nv.x + 0.5;
    const targetZ = nv.y + 0.5;
    if (!isGuestInterpolated) {
      this.neighborVisual.smoothX = targetX;
      this.neighborVisual.smoothZ = targetZ;
    } else {
      const k = 1 - Math.exp(-dt * 14);
      this.neighborVisual.smoothX += (targetX - this.neighborVisual.smoothX) * k;
      this.neighborVisual.smoothZ += (targetZ - this.neighborVisual.smoothZ) * k;
    }

    this.neighborVisual.stand.root.position.set(
      this.neighborVisual.smoothX,
      0,
      this.neighborVisual.smoothZ
    );

    const isGreeting = nv.phase === 'greeting';
    const hop = isGreeting
      ? Math.abs(Math.sin(timeNow * 7.5)) * 0.25
      : Math.abs(Math.sin(nv.animTime)) * 0.16;
    const tilt = isGreeting ? Math.sin(timeNow * 7.5) * 0.14 : Math.sin(nv.animTime) * 0.08;
    this.neighborVisual.stand.pivot.position.y = hop;
    this.neighborVisual.stand.pivot.rotation.z = tilt;
    this.neighborVisual.stand.pivot.scale.set(nv.facing < 0 ? -1 : 1, 1, 1);

    if (isGreeting) {
      this.neighborHeartAccum += dt;
      if (this.neighborHeartAccum >= 0.75) {
        this.neighborHeartAccum = 0;
        this.particles.emitHeart(this.neighborVisual.smoothX, 1.35, this.neighborVisual.smoothZ, true);
      }
    }
  }

  private syncMakanaiFeast(snap: GameSnapshot, dt: number): void {
    const isMakanai = snap.phase === 'makanai';
    this.diorama.makanaiFeastGroup.visible = isMakanai;
    if (!isMakanai) return;

    this.makanaiFxAccum += dt;
    if (this.makanaiFxAccum >= 0.42) {
      this.makanaiFxAccum = 0;
      // Cozy rising steam from Makanai soup bowls on Table ③
      this.particles.emitSteam(
        4.0 + (Math.random() - 0.5) * 2.2,
        1.05,
        19.0 + (Math.random() - 0.5) * 0.9
      );
      // Floating cheerful notes & warm hearts around the gathered team!
      if (Math.random() < 0.65) {
        const px = 4.0 + (Math.random() - 0.5) * 3.0;
        const pz = 18.8 + (Math.random() - 0.5) * 2.6;
        if (Math.random() < 0.5) {
          this.particles.emitHeart(px, 1.45, pz, Math.random() < 0.5);
        } else {
          this.particles.emitPlayNote(px, 1.45, pz);
        }
      }
    }
  }

  private syncHangoutProps(snap: GameSnapshot, dt: number, timeNow: number): void {
    const ho = snap.mode === 'hangout' ? snap.hangout : null;

    // 1. Placed Hangout Teacups on tables (with gentle steam!)
    const activeTeaIds = new Set<number>();
    if (ho) {
      this.hangoutTeaSteamAccum += dt;
      const emitSteamNow = this.hangoutTeaSteamAccum >= 0.65;
      if (emitSteamNow) this.hangoutTeaSteamAccum = 0;

      for (const tea of ho.tableTeas) {
        activeTeaIds.add(tea.id);
        let mesh = this.hangoutTeaMeshes.get(tea.id);
        if (!mesh) {
          mesh =
            tea.kind === 'pudding'
              ? createPuddingMesh()
              : tea.kind === 'coffee'
                ? createCoffeeMugMesh()
                : createTeacupMesh();
          mesh.scale.setScalar(1.18);
          mesh.position.set(tea.x, 0.79, tea.y);
          this.scene.add(mesh);
          this.hangoutTeaMeshes.set(tea.id, mesh);
        }
        if (tea.kind !== 'pudding' && emitSteamNow && Math.random() < 0.55) {
          this.particles.emitSteam(tea.x, 1.02, tea.y);
        }
      }
    }
    for (const [id, mesh] of this.hangoutTeaMeshes.entries()) {
      if (!activeTeaIds.has(id)) {
        this.scene.remove(mesh);
        this.hangoutTeaMeshes.delete(id);
      }
    }

    // 2. Cute Mikan Peels resting on table or floor
    const activePeelIds = new Set<number>();
    if (ho) {
      for (const peel of ho.mikanPeels) {
        activePeelIds.add(peel.id);
        if (!this.hangoutPeelMeshes.has(peel.id)) {
          const mesh = createMikanPeelClusterMesh();
          mesh.position.set(peel.x, peel.tableId !== null ? 0.79 : 0.02, peel.y);
          this.scene.add(mesh);
          this.hangoutPeelMeshes.set(peel.id, mesh);
        }
      }
    }
    for (const [id, mesh] of this.hangoutPeelMeshes.entries()) {
      if (!activePeelIds.has(id)) {
        this.scene.remove(mesh);
        this.hangoutPeelMeshes.delete(id);
      }
    }

    // 3. Friendly Island NPC Cats sitting at the table during Solo Babanuki
    const activeNpcIds = new Set<number>();
    if (ho) {
      for (const npc of ho.npcCats) {
        activeNpcIds.add(npc.uid);
        let st = this.hangoutNpcStands.get(npc.uid);
        if (!st) {
          st = createCatStand(npc.catId, 1.34, false);
          this.scene.add(st.root);
          this.hangoutNpcStands.set(npc.uid, st);
        }
        st.root.position.set(npc.x + 0.5, 0, npc.y + 0.5);
        st.pivot.position.y = 0.16 + Math.abs(Math.sin(timeNow * 2.8 + npc.uid)) * 0.05;
        st.pivot.rotation.z = Math.sin(timeNow * 2.2 + npc.uid) * 0.04;
        st.pivot.scale.set(npc.facing < 0 ? -1 : 1, 1, 1);
      }
    }
    for (const [uid, st] of this.hangoutNpcStands.entries()) {
      if (!activeNpcIds.has(uid)) {
        this.scene.remove(st.root);
        disposeCatStand(st);
        this.hangoutNpcStands.delete(uid);
      }
    }
  }

  private updateCamera(snap: GameSnapshot, dt: number, localSlot: PlayerSlot): void {
    const isMakanai = snap.phase === 'makanai';
    const localPv = this.playerVisuals.get(localSlot);
    const px = isMakanai ? 4.0 : localPv ? localPv.smoothX : snap.player.x + 0.5;
    const pz = isMakanai ? 18.85 : localPv ? localPv.smoothZ : snap.player.y + 0.5;

    const clampedX = isMakanai ? px : Math.max(4.6, Math.min(MAP_COLS - 4.2, px));
    const clampedZ = isMakanai ? pz : Math.max(4.8, Math.min(MAP_ROWS - 2.1, pz));

    if (!this.camInitialized) {
      this.camFocus.set(clampedX, 0.35, clampedZ);
      this.camInitialized = true;
    } else {
      const smooth = 1 - Math.exp(-dt * (isMakanai ? 3.2 : 5.8));
      this.camFocus.x += (clampedX - this.camFocus.x) * smooth;
      this.camFocus.z += (clampedZ - this.camFocus.z) * smooth;
    }

    const aspect = this.viewW / Math.max(1, this.viewH);
    const pitchRad = THREE.MathUtils.degToRad(isMakanai ? 49 : 54);
    const camDist = isMakanai
      ? aspect > 1.85
        ? 10.2
        : 11.2
      : aspect > 1.85
        ? 13.8
        : 15.0;
    const heightY = Math.sin(pitchRad) * camDist;
    const backZ = Math.cos(pitchRad) * camDist;

    this.camera.position.set(this.camFocus.x, heightY, this.camFocus.z + backZ);
    this.camera.lookAt(this.camFocus.x, 0.35, this.camFocus.z);
    this.camera.updateMatrixWorld();
  }

  private syncPlayers(
    snap: GameSnapshot,
    dt: number,
    timeNow: number,
    localSlot: PlayerSlot,
    isGuestInterpolated: boolean
  ): void {
    const isCoop = snap.players.length > 1;
    const activeSlots = new Set<PlayerSlot>();

    for (const p of snap.players) {
      if (!p.active) continue;
      activeSlots.add(p.slot);

      let pv = this.playerVisuals.get(p.slot);
      const desiredCatId = p.catId || 'player';
      if (!pv || pv.isCoopColor !== isCoop || pv.catId !== desiredCatId) {
        if (pv) {
          this.scene.remove(pv.stand.root);
          disposeCatStand(pv.stand);
        }
        const ringColor = isCoop ? PLAYER_SLOT_COLORS[p.slot].ring : '#f5be49';
        const stand = createCatStand(desiredCatId, 1.38, true, ringColor);
        this.scene.add(stand.root);
        pv = {
          stand,
          catId: desiredCatId,
          lastCarryKey: '',
          dustAccum: 0,
          busyAccum: 0,
          smoothX: p.x + 0.5,
          smoothZ: p.y + 0.5,
          initialized: true,
          isCoopColor: isCoop,
        };
        this.playerVisuals.set(p.slot, pv);
      }

      const targetX = p.x + 0.5;
      const targetZ = p.y + 0.5;
      const shouldLerp = isGuestInterpolated || p.slot !== localSlot;
      if (!pv.initialized || !shouldLerp) {
        pv.smoothX = targetX;
        pv.smoothZ = targetZ;
        pv.initialized = true;
      } else {
        const k = 1 - Math.exp(-dt * 15);
        pv.smoothX += (targetX - pv.smoothX) * k;
        pv.smoothZ += (targetZ - pv.smoothZ) * k;
      }

      pv.stand.root.position.set(pv.smoothX, 0, pv.smoothZ);

      const isMakanai = snap.phase === 'makanai';
      let hop = isMakanai
        ? Math.abs(Math.sin(p.animTime)) * 0.1
        : p.isMoving
          ? Math.abs(Math.sin(p.animTime)) * 0.2
          : Math.sin(p.animTime) * 0.025;
      let tilt = isMakanai
        ? Math.sin(p.animTime * 0.8) * 0.06
        : p.isMoving
          ? Math.sin(p.animTime) * 0.1
          : p.busyAction
            ? Math.sin(timeNow * 14) * 0.11
            : 0;
      let bowPitch = 0;

      // Cat Meow / Purr / Bow Emote Animations & Burst Particles!
      if (p.emote && p.emote.remainingSec > 0) {
        const elapsed = Math.max(0, 2.0 - p.emote.remainingSec);
        const prevSeq = this.seenEmoteSeq.get(p.slot) ?? 0;
        const justTriggered = p.emote.seq !== prevSeq;
        if (justTriggered) {
          this.seenEmoteSeq.set(p.slot, p.emote.seq);
          if (p.emote.kind === 'purr') {
            this.particles.emitHeart(pv.smoothX, 1.32, pv.smoothZ, true);
            this.particles.emitHeart(pv.smoothX + 0.18, 1.48, pv.smoothZ, false);
          } else if (p.emote.kind === 'meow') {
            this.particles.emitPlayNote(pv.smoothX, 1.38, pv.smoothZ);
          } else {
            this.particles.emitSparkle(pv.smoothX, 1.25, pv.smoothZ, '#9ae6b4');
          }
        }
        if (p.emote.kind === 'meow' && elapsed < 0.7) {
          hop += Math.abs(Math.sin((elapsed / 0.35) * Math.PI)) * 0.28;
        } else if (p.emote.kind === 'purr') {
          tilt += Math.sin(timeNow * 11) * 0.13;
        } else if (p.emote.kind === 'bow' && elapsed < 0.9) {
          bowPitch = Math.sin((elapsed / 0.9) * Math.PI) * 0.44;
        }
      }

      const isSeatedPose = isMakanai || Boolean(p.seated);
      pv.stand.pivot.position.y = (isSeatedPose ? 0.16 : 0) + hop;
      pv.stand.pivot.rotation.z = tilt;
      pv.stand.pivot.rotation.x = bowPitch;
      pv.stand.pivot.scale.set(p.facing < 0 ? -1 : 1, 1, 1);

      if (pv.stand.ring) {
        const s = 1 + Math.sin(timeNow * 4 + p.slot) * 0.04;
        pv.stand.ring.scale.set(s, s, 1);
      }

      if (p.isMoving) {
        pv.dustAccum += dt;
        if (pv.dustAccum >= 0.18) {
          pv.dustAccum = 0;
          this.particles.emitFootstepDust(pv.smoothX, pv.smoothZ);
        }
      } else {
        pv.dustAccum = 0.12;
      }

      if (p.busyAction) {
        pv.busyAccum += dt;
        if (pv.busyAccum >= 0.09) {
          pv.busyAccum = 0;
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

      const carryKey =
        p.carry.kind === 'side'
          ? `side:${p.carry.sideType}`
          : p.carry.kind === 'mikan'
            ? `mikan:${p.carry.peelStage}`
            : p.carry.kind === 'event_dish'
              ? `event:${p.carry.eventId}`
              : p.carry.kind === 'tray_ready'
                ? `tray:${p.carry.tableId}:${p.carry.menuChoice}`
                : p.carry.kind === 'pudding'
                  ? `pudding:${p.carry.recipeId}`
                  : p.carry.kind === 'cafe_pudding_set'
                    ? `cafe_pudding:${p.carry.recipeId}`
                    : p.carry.kind;
      if (carryKey !== pv.lastCarryKey) {
        pv.lastCarryKey = carryKey;
        while (pv.stand.carryMount.children.length > 0) {
          pv.stand.carryMount.remove(pv.stand.carryMount.children[0]);
        }
        const prop = buildCarryPropGroup(p.carry, snap.menu);
        if (prop) {
          pv.stand.carryMount.add(prop);
        }
      }
      pv.stand.carryMount.position.set(p.facing * 0.34, 0.56 + hop * 0.7, 0.42);
    }

    // Remove visuals for disconnected guests
    for (const [slot, pv] of this.playerVisuals.entries()) {
      if (!activeSlots.has(slot)) {
        this.scene.remove(pv.stand.root);
        disposeCatStand(pv.stand);
        this.playerVisuals.delete(slot);
      }
    }
  }

  private syncChef(
    snap: GameSnapshot,
    dt: number,
    timeNow: number,
    isGuestInterpolated: boolean
  ): void {
    if (!this.chefStand) return;
    const chef = snap.chef;
    const targetX = chef.x + 0.5;
    const targetZ = chef.y + 0.5;

    if (!this.chefSmoothInit || !isGuestInterpolated) {
      this.chefSmoothX = targetX;
      this.chefSmoothZ = targetZ;
      this.chefSmoothInit = true;
    } else {
      const k = 1 - Math.exp(-dt * 14);
      this.chefSmoothX += (targetX - this.chefSmoothX) * k;
      this.chefSmoothZ += (targetZ - this.chefSmoothZ) * k;
    }

    this.chefStand.root.position.set(this.chefSmoothX, 0, this.chefSmoothZ);
    const isWalking = chef.path.length > 0 || chef.state.startsWith('walking_');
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

  private syncCustomers(
    snap: GameSnapshot,
    dt: number,
    timeNow: number,
    isGuestInterpolated: boolean
  ): void {
    const activeUids = new Set<number>();

    this.sleepZzzAccum += dt;
    this.playNoteAccum += dt;
    const shouldEmitZzz = this.sleepZzzAccum >= 0.85;
    if (shouldEmitZzz) this.sleepZzzAccum = 0;
    const shouldEmitPlay = this.playNoteAccum >= 0.6;
    if (shouldEmitPlay) this.playNoteAccum = 0;

    for (const c of snap.customers) {
      activeUids.add(c.uid);
      let entry = this.customerStands.get(c.uid);
      if (!entry) {
        const stand = createCatStand(c.catId, 1.32, false);
        entry = {
          stand,
          smoothX: c.x + 0.5,
          smoothZ: c.y + 0.5,
          initialized: true,
          lastCarryKind: 'none',
          dirtyMesh: null,
          cleanMesh: null,
          washParticleAccum: 0,
          prevState: c.state,
        };
        this.customerStands.set(c.uid, entry);
        this.scene.add(stand.root);
      }

      const targetX = c.x + 0.5;
      const targetZ = c.y + 0.5;
      if (!entry.initialized || !isGuestInterpolated) {
        entry.smoothX = targetX;
        entry.smoothZ = targetZ;
        entry.initialized = true;
      } else {
        const k = 1 - Math.exp(-dt * 14);
        entry.smoothX += (targetX - entry.smoothX) * k;
        entry.smoothZ += (targetZ - entry.smoothZ) * k;
      }

      entry.stand.root.position.set(entry.smoothX, 0, entry.smoothZ);

      const isWalking =
        c.state === 'entering' ||
        c.state === 'walking_to_register' ||
        c.state === 'leaving' ||
        ((c.state === 'waiting_register' ||
          c.state === 'self_to_sink' ||
          c.state === 'self_to_cupboard') &&
          c.path.length > 0);
      const isSeated =
        !isWalking &&
        c.state !== 'waiting_register' &&
        c.state !== 'register_sleeping' &&
        c.state !== 'register_browsing' &&
        c.state !== 'paying' &&
        c.state !== 'self_to_sink' &&
        c.state !== 'self_washing' &&
        c.state !== 'self_to_cupboard';
      const seatLift = isSeated ? 0.2 : 0;

      let hop = 0;
      let tilt = 0;
      let sx = c.facing < 0 ? -1 : 1;
      let sy = 1;

      if (isWalking) {
        hop = Math.abs(Math.sin(c.animTime)) * 0.16;
        tilt = Math.sin(c.animTime) * 0.09;
      } else if (c.state === 'self_washing') {
        hop = Math.abs(Math.sin(timeNow * 10 + c.uid)) * 0.05;
        tilt = Math.sin(timeNow * 14 + c.uid) * 0.12;
        entry.washParticleAccum += dt;
        if (entry.washParticleAccum >= 0.18) {
          entry.washParticleAccum = 0;
          this.particles.emitWashBubbles(entry.smoothX - 0.55, 0.9, entry.smoothZ);
        }
      } else if (c.state === 'sleeping' || c.state === 'register_sleeping') {
        const breathe = Math.sin(timeNow * 2.1 + c.uid) * 0.06;
        tilt = c.facing >= 0 ? -1.18 : 1.18;
        sx = (c.facing < 0 ? -1 : 1) * (1 + breathe);
        sy = 0.88 - breathe * 0.6;
        hop = 0.18;
        if (shouldEmitZzz && Math.random() < 0.75) {
          this.particles.emitSleepZzz(entry.smoothX, 1.15, entry.smoothZ);
        }
      } else if (c.state === 'playing' || c.state === 'register_browsing') {
        hop = Math.abs(Math.sin(timeNow * 7.2 + c.uid)) * 0.24;
        tilt = Math.sin(timeNow * 7.2 + c.uid) * 0.17;
        if (shouldEmitPlay && Math.random() < 0.7) {
          this.particles.emitPlayNote(entry.smoothX, 1.28, entry.smoothZ);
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

      entry.stand.pivot.position.y = seatLift + hop;
      entry.stand.pivot.rotation.z = tilt;
      entry.stand.pivot.scale.set(sx, sy, 1);

      // Emit celebratory heart burst on both Host & Guest when local cat finishes storing dishes!
      if (entry.prevState === 'self_to_cupboard' && c.state === 'walking_to_register') {
        this.particles.emitHeart(entry.smoothX, 1.38, entry.smoothZ, true);
        this.particles.emitHeart(entry.smoothX + 0.18, 1.54, entry.smoothZ, false);
        this.particles.emitSparkle(entry.smoothX - 0.2, 1.25, entry.smoothZ, '#ffe066');
      }
      entry.prevState = c.state;

      // Lazy-cached carried dish meshes (ZERO per-frame geometry/material allocation!)
      const carryKind = c.carryKind ?? 'none';
      if (carryKind !== entry.lastCarryKind) {
        entry.lastCarryKind = carryKind;
        if (carryKind === 'dirty_dishes' && !entry.dirtyMesh) {
          entry.dirtyMesh = createDirtyDishesMesh();
          entry.dirtyMesh.scale.setScalar(1.18);
          entry.stand.carryMount.add(entry.dirtyMesh);
        }
        if (carryKind === 'clean_dishes' && !entry.cleanMesh) {
          entry.cleanMesh = createCleanDishesMesh();
          entry.cleanMesh.scale.setScalar(1.18);
          entry.stand.carryMount.add(entry.cleanMesh);
        }
        if (entry.dirtyMesh) entry.dirtyMesh.visible = carryKind === 'dirty_dishes';
        if (entry.cleanMesh) entry.cleanMesh.visible = carryKind === 'clean_dishes';
      }
      if (carryKind !== 'none') {
        entry.stand.carryMount.position.set(c.facing * 0.32, 0.52 + hop * 0.7, 0.4);
      }
    }

    for (const [uid, entry] of this.customerStands.entries()) {
      if (!activeUids.has(uid)) {
        this.scene.remove(entry.stand.root);
        disposeCatStand(entry.stand);
        this.customerStands.delete(uid);
      }
    }
  }

  private syncTablesAndTrays(snap: GameSnapshot, dt: number, timeNow: number): void {
    for (const rt of snap.tables) {
      const mini = this.tableMiniatures.get(rt.tableId);
      if (!mini) continue;
      mini.teaCup.visible = rt.hasTeaCup && !rt.dirty;
      mini.dirtyStack.visible = rt.dirty;

      if (rt.hasServedMeal && !rt.dirty && rt.servedMenuChoice === 'EVENT') {
        mini.mealTray.root.visible = false;
        mini.eventDish.visible = true;
      } else if (rt.hasServedMeal && !rt.dirty && rt.servedMenuChoice) {
        mini.eventDish.visible = false;
        mini.mealTray.root.visible = true;
        const lunch = rt.servedMenuChoice === 'A' ? snap.menu.lunchA : snap.menu.lunchB;
        mini.mealTray.saladGroup.visible = lunch.sideType === 'salad';
        mini.mealTray.dressingDots.visible = lunch.sideType === 'salad';
        mini.mealTray.kobachiGroup.visible = lunch.sideType === 'kobachi';
        mini.mealTray.soupGroup.visible = true;
        (mini.mealTray.soupLiquid.material as THREE.MeshStandardMaterial).color.set(
          snap.menu.soupColor
        );
        mini.mealTray.mainGroup.visible = true;
        (mini.mealTray.mainFood.material as THREE.MeshStandardMaterial).color.set(lunch.mainColor);
        mini.mealTray.glowRing.visible = false;
      } else {
        mini.mealTray.root.visible = false;
        mini.eventDish.visible = false;
      }
      mini.cafeCoffee.visible = Boolean(rt.hasCafeCoffee && !rt.dirty);
      mini.cafeCake.visible = Boolean(rt.hasCafeCake && !rt.dirty);
      mini.cafePudding.visible = Boolean(rt.hasCafePudding && !rt.dirty);
    }

    const activeSlots = new Set<number>();
    for (const tray of snap.trays) {
      const slot = TRAY_SLOTS[tray.slotId];
      if (!slot) continue;
      activeSlots.add(tray.slotId);
      let vis = this.trayVisuals.get(tray.slotId);
      if (!vis) {
        vis = createTrayVisual();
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

    (this.diorama.soupPotLiquid.material as THREE.MeshStandardMaterial).color.set(
      snap.menu.soupColor
    );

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
        if (Math.random() < 0.4) {
          this.particles.emitSteam(17.0, 1.4, 8.5);
        }
      }
    } else if (this.steamAccum >= 0.5) {
      this.steamAccum = 0;
      this.particles.emitSteam(17.0, 1.4, 8.5);
    }
  }

  private syncHighlightsAndPath(snap: GameSnapshot, timeNow: number): void {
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
          const targetSlot =
            hint.target.slotId != null ? TRAY_SLOTS[hint.target.slotId] : undefined;
          const sx = targetSlot ? targetSlot.x + 0.5 : st.x + st.w / 2;
          const sz = targetSlot ? targetSlot.y + 0.5 : st.y + st.h / 2;
          this.highlightRing.position.set(sx, 0.035, sz);
          const meshes = this.diorama.stationHighlightMeshes.get(st.id) ?? [];
          this.applyEmissivePulse(meshes, timeNow);
        }
      } else if (hint.target.kind === 'chef') {
        this.highlightRing.position.set(this.chefSmoothX, 0.035, this.chefSmoothZ);
      }
    } else {
      this.highlightRing.visible = false;
    }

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

    if (y < ticketSafeY && x < ticketSafeX) {
      y = ticketSafeY;
    } else if (y < clockSafeY && x > this.viewW - 340) {
      y = clockSafeY;
    }

    const bottomCenterSafe = compactLandscape ? 108 : 140;
    if (y > this.viewH - bottomCenterSafe && Math.abs(x - cx) < 220) {
      y = this.viewH - bottomCenterSafe;
    }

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

  private computeProjectedOverlay(
    snap: GameSnapshot,
    localSlot: PlayerSlot
  ): ProjectedOverlayData {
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

    // 0. Multiplayer 1P / 2P / 3P / 4P overhead player tags + Cat Emote Bubbles (works in Play & Makanai!)
    for (const pl of snap.players) {
      if (!pl.active) continue;
      const pv = this.playerVisuals.get(pl.slot);
      const px = pv ? pv.smoothX : pl.x + 0.5;
      const pz = pv ? pv.smoothZ : pl.y + 0.5;

      if (snap.players.length > 1) {
        const tone =
          pl.slot === 1 ? 'p1' : pl.slot === 2 ? 'p2' : pl.slot === 3 ? 'p3' : 'p4';
        const label = pl.slot === localSlot ? `${pl.slot}P（自分）` : `${pl.slot}P`;
        addTarget(`player-tag-${pl.slot}`, px, 1.85, pz, null, { text: label, tone });
      }

      if (pl.emote && pl.emote.remainingSec > 0) {
        const emoteMap = {
          meow: { text: '🐾 にゃー♪', tone: 'emote_meow' as const },
          purr: { text: '💛 ごろごろ〜', tone: 'emote_purr' as const },
          bow: { text: '🙇 ぺこり', tone: 'emote_bow' as const },
        };
        const em = emoteMap[pl.emote.kind];
        const emY = snap.players.length > 1 ? 2.38 : 1.92;
        addTarget(`player-emote-${pl.slot}`, px, emY, pz, null, em);
      } else if (pl.speechText) {
        const spY = snap.players.length > 1 ? 2.35 : 1.88;
        addTarget(`player-speech-${pl.slot}`, px, spY, pz, null, {
          text: pl.speechText,
          tone: 'speech',
        });
      }
    }

    // 0b. Neighbor Osusowake Visitor bubble
    if (snap.neighborVisitor && this.neighborVisual && snap.neighborVisitor.bubbleText) {
      addTarget(
        `neighbor-${snap.neighborVisitor.uid}`,
        this.neighborVisual.smoothX,
        1.8,
        this.neighborVisual.smoothZ,
        null,
        { text: snap.neighborVisitor.bubbleText, tone: 'neighbor' }
      );
    }

    // In Makanai Time OR Hangout Mode, keep the view super calm & cozy (zero urgent edge markers!)
    if (snap.phase === 'makanai' || snap.mode === 'hangout') {
      if (snap.chef.bubbleText) {
        addTarget('chef-cozy', this.chefSmoothX, 1.95, this.chefSmoothZ, null, {
          text: snap.chef.bubbleText,
          tone: 'chef',
        });
      }
      if (snap.mode === 'hangout' && snap.hangout) {
        for (const npc of snap.hangout.npcCats) {
          if (npc.bubbleText) {
            addTarget(`npc-${npc.uid}`, npc.x + 0.5, 1.85, npc.y + 0.5, null, {
              text: npc.bubbleText,
              tone: 'play',
            });
          }
        }
      }
      for (const pl of snap.players) {
        if (!pl.active || !pl.busyAction) continue;
        const act = pl.busyAction;
        const ap = this.projectWorld(act.x, 1.65, act.y);
        if (!ap.inView) continue;
        progressBars.push({
          screenX: ap.sx,
          screenY: ap.sy,
          label: act.kind === 'brewing_coffee' ? '☕ ドリップ中…' : '🍵 準備中…',
          progress: act.progress,
          color: '#b8763e',
        });
      }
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
      return { edgeMarkers: [], bubbles, progressBars, floatingTexts };
    }

    // 1. Customers
    const waitingRegisterCusts = snap.playerRegisterMode
      ? snap.customers.filter(
          (cu) =>
            cu.state === 'waiting_register' ||
            cu.state === 'register_sleeping' ||
            cu.state === 'register_browsing'
        )
      : [];
    let addedRegisterEdge = false;

    for (const c of snap.customers) {
      const badge = TABLES.find((t) => t.id === c.tableId)?.badge ?? `${c.tableId}`;
      const ce = this.customerStands.get(c.uid);
      const wx = ce ? ce.smoothX : c.x + 0.5;
      const wz = ce ? ce.smoothZ : c.y + 0.5;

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
        const isEv = c.menuChoice === 'EVENT' && snap.activeSeasonalEvent;
        const ev = snap.activeSeasonalEvent;
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.75,
          wz,
          {
            kind: 'tea_order',
            icon: isEv && ev ? ev.icon : '✋',
            badge: isEv ? `${badge}限定` : `${badge}${c.menuChoice}`,
            priority: 9,
          },
          {
            text: isEv && ev ? `${badge} ${ev.icon}${ev.shortName}!` : `${badge} ✋${c.menuChoice}ランチ!`,
            tone: isEv ? 'ready' : c.menuChoice === 'A' ? 'orderA' : 'orderB',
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
        const isEv = c.menuChoice === 'EVENT' && snap.activeSeasonalEvent;
        const ev = snap.activeSeasonalEvent;
        const holdingMatch = isEv
          ? snap.player.carry.kind === 'event_dish'
          : snap.player.carry.kind === 'tray_ready' && snap.player.carry.tableId === c.tableId;
        addTarget(
          `cust-${c.uid}`,
          wx,
          1.72,
          wz,
          holdingMatch
            ? { kind: 'ready_food', icon: isEv && ev ? ev.icon : '🍽️', badge, priority: 10 }
            : null,
          {
            text: holdingMatch
              ? `${badge} ${isEv && ev ? ev.icon : '🍽️'}お届け！`
              : isEv && ev
                ? `${badge} ${ev.icon}右冷蔵庫へ`
                : `${badge} ⏳${c.menuChoice}まち`,
            tone: holdingMatch ? 'ready' : 'wait',
          }
        );
      } else if (c.state === 'waiting_cafe' && c.cafeOrder) {
        const ord = c.cafeOrder;
        const icons = `${!ord.coffeeServed ? '☕' : ''}${ord.needsCake && !ord.cakeServed ? '🍰' : ''}${ord.needsPudding && !ord.puddingServed ? '🍮' : ''}`;
        const holdingMatch =
          (snap.player.carry.kind === 'cafe_set' && (!ord.coffeeServed || (ord.needsCake && !ord.cakeServed))) ||
          (snap.player.carry.kind === 'cafe_pudding_set' &&
            (!ord.coffeeServed || (ord.needsPudding && !ord.puddingServed))) ||
          (snap.player.carry.kind === 'coffee' && !ord.coffeeServed) ||
          (snap.player.carry.kind === 'cake' && ord.needsCake && !ord.cakeServed) ||
          (snap.player.carry.kind === 'pudding' && Boolean(ord.needsPudding && !ord.puddingServed));
        addTarget(
          `cust-cafe-${c.uid}`,
          wx,
          1.78,
          wz,
          {
            kind: holdingMatch ? 'ready_food' : 'tea_order',
            icon: ord.needsPudding && !ord.puddingServed ? '🍮' : '☕',
            badge: `${badge}${icons}`,
            priority: holdingMatch ? 10 : 9,
          },
          {
            text: holdingMatch
              ? `${badge} ${icons}お届け！`
              : `${badge} ${ord.needsPudding ? '☕🍮手作りプリン!' : ord.needsCake ? '☕🍰食後カフェ!' : '☕食後コーヒー!'}`,
            tone: holdingMatch ? 'ready' : 'chef',
          }
        );
      } else if (c.state === 'cafe_enjoying') {
        addTarget(`cust-${c.uid}`, wx, 1.72, wz, null, {
          text: c.bubbleText ?? '☕ ほっこりカフェ中♪',
          tone: 'eat',
        });
      } else if (c.state === 'eating') {
        addTarget(`cust-${c.uid}`, wx, 1.72, wz, null, {
          text: c.bubbleText ?? '😋 もぐもぐ♪',
          tone: 'eat',
        });
      } else if (
        snap.playerRegisterMode &&
        (c.state === 'waiting_register' ||
          c.state === 'register_sleeping' ||
          c.state === 'register_browsing')
      ) {
        const regCount = waitingRegisterCusts.length;
        const regBadge =
          regCount > 1
            ? `レジ×${regCount}`
            : c.state === 'register_sleeping'
              ? 'レジ💤'
              : 'レジ待ち';
        const showEdge = !addedRegisterEdge;
        if (showEdge) addedRegisterEdge = true;

        const bubbleText =
          c.state === 'register_sleeping'
            ? '💰💤 レジ前でぐうぐう…'
            : c.state === 'register_browsing'
              ? `💰 ${c.bubbleText ?? '島ジャムおいしそうにゃ♪'}`
              : `💰 ${c.bubbleText ?? 'お会計お願いにゃ♪'}`;
        const bubbleTone: InWorldBubble['tone'] =
          c.state === 'register_sleeping'
            ? 'sleep'
            : c.state === 'register_browsing'
              ? 'play'
              : 'register';

        addTarget(
          `reg-cust-${c.uid}`,
          wx,
          1.78,
          wz,
          showEdge ? { kind: 'register', icon: '💰', badge: regBadge, priority: 10 } : null,
          { text: bubbleText, tone: bubbleTone }
        );
      } else if (
        c.state === 'self_to_sink' ||
        c.state === 'self_washing' ||
        c.state === 'self_to_cupboard'
      ) {
        if (c.bubbleText) {
          addTarget(`cust-self-${c.uid}`, wx, 1.78, wz, null, {
            text: c.bubbleText,
            tone: 'neighbor',
          });
        }
      } else if (c.bubbleText) {
        addTarget(`cust-${c.uid}`, wx, 1.75, wz, null, {
          text: c.bubbleText,
          tone: c.state === 'paying' && snap.playerRegisterMode ? 'register' : 'speech',
        });
      }
    }

    // 2. Dirty tables
    for (const rt of snap.tables) {
      if (rt.dirty && rt.occupantUid === null) {
        const tbl = TABLES.find((t) => t.id === rt.tableId);
        if (!tbl) continue;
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

    // 3. Kitchen trays
    for (const tray of snap.trays) {
      const slot = TRAY_SLOTS[tray.slotId];
      if (!slot) continue;
      const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? `${tray.tableId}`;
      const complete =
        (tray.sideState === 'salad_dressed' || tray.sideState === 'kobachi_done') &&
        tray.hasSoup &&
        tray.hasMain;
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

    // 4. Chef bubble + memo pointer for local player
    addTarget(
      'chef-main',
      this.chefSmoothX,
      1.95,
      this.chefSmoothZ,
      snap.player.memos.length > 0
        ? { kind: 'chef_memo', icon: '📝', badge: `${snap.player.memos.length}件`, priority: 9 }
        : null,
      snap.chef.bubbleText ? { text: snap.chef.bubbleText, tone: 'chef' } : null
    );

    // 5. Sink / Cupboard pointers for local player
    if (snap.player.carry.kind === 'dirty_dishes') {
      addTarget('guide-sink', 13.5, 1.2, 12.5, { kind: 'wash', icon: '🫧', badge: '洗う', priority: 8 }, null);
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

    // 6. Stove cooking & all active players' busy action progress bars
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
    for (const pl of snap.players) {
      if (!pl.active || !pl.busyAction) continue;
      const act = pl.busyAction;
      const ap = this.projectWorld(act.x, 1.65, act.y);
      if (!ap.inView) continue;
      const label =
        act.kind === 'dressing'
          ? '🥗 ドレッシング中…'
          : act.kind === 'washing'
            ? '🫧 食器洗い中…'
            : act.kind === 'pouring_tea'
              ? '🍵 お茶を注ぎ中…'
              : act.kind === 'brewing_coffee'
                ? '☕ ドリップ中…'
                : '🍲 スープよそい中…';
      progressBars.push({
        screenX: ap.sx,
        screenY: ap.sy,
        label,
        progress: act.progress,
        color:
          act.kind === 'washing'
            ? '#49b4e3'
            : act.kind === 'brewing_coffee'
              ? '#9c5c2e'
              : '#f0b835',
      });
    }

    // 7. Floating feedback texts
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
