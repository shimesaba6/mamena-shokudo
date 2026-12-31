import * as THREE from 'three';
import { createGlyphTexture } from './textures';

/**
 * オーバークック風の気持ちいい3D手触りパーティクルシステム
 * - 足元の白い丸いホコリ（パフパーティクル）
 * - コンロ＆スープの湯気、洗い場の泡・水しぶき、ドレッシングのキラキラ
 * - 寝ている猫の3D浮遊「Zzz」、遊んでいる猫の「♪」「✨」
 */

interface MeshParticle {
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  fadeMat: THREE.Material & { opacity: number };
}

export class ParticleSystem3D {
  public readonly root = new THREE.Group();
  private particles: MeshParticle[] = [];

  private sphereGeo = new THREE.SphereGeometry(0.12, 8, 8);
  private sparkleGeo = new THREE.OctahedronGeometry(0.08, 0);
  private rainGeo = new THREE.BoxGeometry(0.025, 0.36, 0.025);
  private zzzTex = createGlyphTexture('Zzz', '#5b78b8');
  private noteTex = createGlyphTexture('♪', '#e3872b');
  private starTex = createGlyphTexture('✨', '#f2b824');
  private heartTex = createGlyphTexture('♥', '#eb6b93');
  private goldHeartTex = createGlyphTexture('💛', '#f29e2e');

  private spawnSphere(
    x: number,
    y: number,
    z: number,
    color: string,
    opts: {
      vx?: number;
      vy?: number;
      vz?: number;
      life?: number;
      startScale?: number;
      endScale?: number;
      gravity?: number;
      opacity?: number;
      isSparkle?: boolean;
    }
  ): void {
    if (this.particles.length > 140) return;

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: opts.opacity ?? 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(opts.isSparkle ? this.sparkleGeo : this.sphereGeo, mat);
    mesh.position.set(x, y, z);
    const startScale = opts.startScale ?? 0.5;
    mesh.scale.setScalar(startScale);
    this.root.add(mesh);

    this.particles.push({
      mesh,
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0.8,
      vz: opts.vz ?? 0,
      life: opts.life ?? 0.65,
      maxLife: opts.life ?? 0.65,
      startScale,
      endScale: opts.endScale ?? 1.4,
      gravity: opts.gravity ?? 0,
      fadeMat: mat,
    });
  }

  private spawnGlyph(
    x: number,
    y: number,
    z: number,
    tex: THREE.CanvasTexture,
    life = 1.4,
    scale = 0.52
  ): void {
    if (this.particles.length > 140) return;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    this.root.add(sp);

    this.particles.push({
      mesh: sp,
      vx: (Math.random() - 0.5) * 0.25,
      vy: 0.62,
      vz: (Math.random() - 0.5) * 0.12,
      life,
      maxLife: life,
      startScale: scale * 0.75,
      endScale: scale * 1.15,
      gravity: 0,
      fadeMat: mat,
    });
  }

  /** 歩行時の白い丸いホコリ（オーバークック風パフ） */
  public emitFootstepDust(x: number, z: number): void {
    for (let i = 0; i < 2; i++) {
      this.spawnSphere(
        x + (Math.random() - 0.5) * 0.28,
        0.1,
        z + (Math.random() - 0.5) * 0.28,
        '#fff9ee',
        {
          vx: (Math.random() - 0.5) * 0.45,
          vy: 0.35 + Math.random() * 0.25,
          vz: (Math.random() - 0.5) * 0.45,
          life: 0.48,
          startScale: 0.65,
          endScale: 1.45,
          opacity: 0.72,
        }
      );
    }
  }

  /** コンロやスープ鍋の湯気 */
  public emitSteam(x: number, y: number, z: number): void {
    this.spawnSphere(
      x + (Math.random() - 0.5) * 0.24,
      y,
      z + (Math.random() - 0.5) * 0.24,
      '#fffdf7',
      {
        vx: (Math.random() - 0.5) * 0.18,
        vy: 0.9 + Math.random() * 0.35,
        vz: (Math.random() - 0.5) * 0.18,
        life: 0.9,
        startScale: 0.55,
        endScale: 1.65,
        opacity: 0.48,
      }
    );
  }

  /** 洗い場の泡＆水しぶき */
  public emitWashBubbles(x: number, y: number, z: number): void {
    this.spawnSphere(
      x + (Math.random() - 0.5) * 0.4,
      y,
      z + (Math.random() - 0.5) * 0.4,
      Math.random() < 0.5 ? '#d9f6ff' : '#ffffff',
      {
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.2 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.8,
        life: 0.6,
        startScale: 0.5,
        endScale: 1.15,
        gravity: -1.8,
        opacity: 0.82,
      }
    );
  }

  /** ドレッシングかけ・完成時のキラキラ */
  public emitSparkle(x: number, y: number, z: number, color = '#ffe052'): void {
    this.spawnSphere(
      x + (Math.random() - 0.5) * 0.35,
      y,
      z + (Math.random() - 0.5) * 0.35,
      color,
      {
        vx: (Math.random() - 0.5) * 0.9,
        vy: 1.15 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.9,
        life: 0.55,
        startScale: 0.85,
        endScale: 0.15,
        gravity: -1.2,
        opacity: 0.95,
        isSparkle: true,
      }
    );
  }

  /** ぐうぐう寝ている猫の3D浮遊「Zzz」 */
  public emitSleepZzz(x: number, y: number, z: number): void {
    this.spawnGlyph(x + 0.15, y, z, this.zzzTex, 1.55, 0.55);
  }

  /** 遊んでいる猫の「♪」「✨」 */
  public emitPlayNote(x: number, y: number, z: number): void {
    this.spawnGlyph(
      x + (Math.random() - 0.5) * 0.4,
      y,
      z,
      Math.random() < 0.6 ? this.noteTex : this.starTex,
      1.1,
      0.46
    );
  }

  /** おすそ分け・ごろごろ・まかないタイムのほっこりハート */
  public emitHeart(x: number, y: number, z: number, golden = false): void {
    this.spawnGlyph(
      x + (Math.random() - 0.5) * 0.45,
      y,
      z + (Math.random() - 0.5) * 0.2,
      golden ? this.goldHeartTex : this.heartTex,
      1.25,
      0.48
    );
  }

  /** 窓の外に降る控えめな雨粒パーティクル */
  public emitRaindrop(x: number, y: number, z: number): void {
    if (this.particles.length > 155) return;
    const mat = new THREE.MeshBasicMaterial({
      color: '#b8dcfa',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.rainGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.z = 0.14;
    this.root.add(mesh);

    this.particles.push({
      mesh,
      vx: -0.65,
      vy: -7.2,
      vz: 0.15,
      life: 0.55,
      maxLife: 0.55,
      startScale: 1,
      endScale: 0.9,
      gravity: 0,
      fadeMat: mat,
    });
  }

  /** 窓の外に舞うやわらかな雪パーティクル */
  public emitSnowflake(x: number, y: number, z: number): void {
    this.spawnSphere(x, y, z, '#ffffff', {
      vx: -0.35 + (Math.random() - 0.5) * 0.45,
      vy: -1.15 - Math.random() * 0.45,
      vz: (Math.random() - 0.5) * 0.35,
      life: 2.1,
      startScale: 0.55,
      endScale: 0.35,
      opacity: 0.85,
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.root.remove(p.mesh);
        p.fadeMat.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      const t = 1 - p.life / p.maxLife;
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      if (p.mesh instanceof THREE.Sprite) {
        p.mesh.scale.set(sc, sc, 1);
      } else {
        p.mesh.scale.setScalar(sc);
      }
      p.fadeMat.opacity = Math.max(0, (1 - t) * 0.88);
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.root.remove(p.mesh);
      p.fadeMat.dispose();
    }
    this.particles = [];
  }
}
