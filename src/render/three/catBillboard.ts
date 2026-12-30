import * as THREE from 'three';
import { getCatSprite, type LoadedSprite } from '../../assets/spriteLoader';

/**
 * 手描き猫イラストの3Dペーパースタンド表現
 * - 透過済み Canvas をそのままトリミングして CanvasTexture 化
 * - alphaTest: 0.5 ＋ カスタム MeshDepthMaterial により、猫の輪郭どおりの影が床に落ちる
 * - 斜め見下ろしカメラ方向へ少しだけ傾けて立てることで、正面1枚絵の可愛さと立体感を両立
 */

const textureCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

function getOrCreateCatTexture(catId: string): { tex: THREE.CanvasTexture; aspect: number } | null {
  const existing = textureCache.get(catId);
  if (existing) return existing;

  const sp: LoadedSprite | undefined = getCatSprite(catId);
  if (!sp) return null;

  const { bounds } = sp;
  const pad = 4;
  const cw = bounds.w + pad * 2;
  const ch = bounds.h + pad * 2;
  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const ctx = cropped.getContext('2d');
  if (ctx) {
    ctx.drawImage(sp.canvas, bounds.x, bounds.y, bounds.w, bounds.h, pad, pad, bounds.w, bounds.h);
  }

  const tex = new THREE.CanvasTexture(cropped);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const entry = { tex, aspect: cw / Math.max(1, ch) };
  textureCache.set(catId, entry);
  return entry;
}

export interface CatStandHandle {
  root: THREE.Group; // Positioned at world (x, 0, z)
  pivot: THREE.Group; // Animated for hop, tilt, facing flip, sleeping curl
  mesh: THREE.Mesh;
  ring: THREE.Mesh | null;
  carryMount: THREE.Group;
  height: number;
}

export function createCatStand(
  catId: string,
  targetHeight: number,
  withPlayerRing = false,
  ringColor = '#f5be49'
): CatStandHandle {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const texInfo = getOrCreateCatTexture(catId);
  const aspect = texInfo ? Math.min(1.42, Math.max(0.68, texInfo.aspect)) : 1.0;
  const width = targetHeight * aspect;

  // Plane anchored so its bottom edge sits at y = 0 (feet on floor!)
  const geo = new THREE.PlaneGeometry(width, targetHeight);
  geo.translate(0, targetHeight / 2, 0);

  const mat = new THREE.MeshStandardMaterial({
    map: texInfo?.tex ?? null,
    alphaTest: 0.5,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
    // Gentle self-lit warmth so hand-drawn white cats stay crisp & cheerful under angled sun!
    emissive: new THREE.Color('#fff9f0'),
    emissiveMap: texInfo?.tex ?? null,
    emissiveIntensity: 0.24,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;

  // Custom depth material ensures PCFSoftShadowMap casts the EXACT cat cutout silhouette!
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texInfo?.tex ?? null,
    alphaTest: 0.5,
  });

  // Slight tilt back toward the 52° elevated camera so faces read generously without clipping north walls
  mesh.rotation.x = -0.24;
  mesh.position.z = 0.08;
  pivot.add(mesh);

  // Soft contact shadow disk right at feet so every cat feels warmly grounded
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(targetHeight * 0.34, 18),
    new THREE.MeshBasicMaterial({
      color: '#29170b',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Optional glowing ground ring (gold in solo; 1P red / 2P blue / 3P yellow in multiplayer!)
  let ring: THREE.Mesh | null = null;
  if (withPlayerRing) {
    ring = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.58, 28),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.022;
    root.add(ring);
  }

  // Mount point in front of the cat for carrying 3D miniature dishes/teacup/tray
  const carryMount = new THREE.Group();
  carryMount.position.set(0, 0.56, 0.42);
  root.add(carryMount);

  return { root, pivot, mesh, ring, carryMount, height: targetHeight };
}

export function disposeCatStand(stand: CatStandHandle): void {
  stand.mesh.geometry.dispose();
  (stand.mesh.material as THREE.Material).dispose();
  stand.mesh.customDepthMaterial?.dispose();
}
