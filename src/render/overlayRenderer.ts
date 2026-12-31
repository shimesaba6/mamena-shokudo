import type {
  EdgeMarker,
  InWorldBubble,
  InWorldProgress,
  ProjectedOverlayData,
} from './three/threeGameRenderer';

/**
 * 3Dジオラマ上に重ねる高解像度2Dオーバーレイ描画
 * - 画面端の方向マーカー（オフスクリーン・インジケーター）：視界外のタスク方向へ丸バッジ＋矢印を表示
 * - 視界内の対象頭上アイコン・吹き出し・調理／作業ゲージ・ポップアップ演出
 */

export class OverlayRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 800;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D overlay context unavailable');
    this.ctx = ctx;
  }

  public resize(width: number, height: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(320, Math.floor(width));
    this.height = Math.max(240, Math.floor(height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public render(data: ProjectedOverlayData, timeNow: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. In-world overhead bubbles for visible entities
    for (const b of data.bubbles) {
      this.drawInWorldBubble(ctx, b, timeNow);
    }

    // 2. Progress bars (cooking / dressing / washing / pouring)
    for (const bar of data.progressBars) {
      this.drawProgressBar(ctx, bar);
    }

    // 3. Floating feedback texts
    for (const ft of data.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.font = '800 15px "Zen Maru Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 252, 244, 0.96)';
      ctx.lineJoin = 'round';
      ctx.strokeText(ft.text, ft.screenX, ft.screenY);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.screenX, ft.screenY);
      ctx.restore();
    }

    // 4. Off-screen Edge Direction Markers (最優先視認性!)
    for (const m of data.edgeMarkers) {
      this.drawEdgeMarker(ctx, m, timeNow);
    }
  }

  private drawEdgeMarker(
    ctx: CanvasRenderingContext2D,
    m: EdgeMarker,
    timeNow: number
  ): void {
    let fill = '#fff8e6';
    let border = '#9e7238';
    let badgeBg = '#6e4722';
    let offsetY = 0;
    let scale = 1;

    switch (m.kind) {
      case 'tea_order':
        // Cream + warm olive/brown border
        fill = '#fff8e6';
        border = '#80a357';
        badgeBg = '#496e2c';
        offsetY = Math.sin(timeNow * 4 + m.screenX) * 2.5;
        break;
      case 'ready_food':
        // Warm bright orange + cheerful bounce!
        fill = '#ff9a3d';
        border = '#fff8e6';
        badgeBg = '#a64408';
        offsetY = -Math.abs(Math.sin(timeNow * 6.5)) * 7;
        scale = 1.05 + Math.sin(timeNow * 6.5) * 0.05;
        break;
      case 'sleep':
        // Soft sky blue + gentle floating sway
        fill = '#d9edff';
        border = '#5590d6';
        badgeBg = '#3568a6';
        offsetY = Math.sin(timeNow * 2.8 + m.screenY) * 4.5;
        break;
      case 'play':
        // Soft pastel pink + gentle floating sway
        fill = '#ffe0ee';
        border = '#e06ea0';
        badgeBg = '#b54378';
        offsetY = Math.sin(timeNow * 3.8 + m.screenX) * 4.5;
        break;
      case 'dirty':
        // Lime green
        fill = '#e2f7cf';
        border = '#68ad44';
        badgeBg = '#3d7a22';
        offsetY = Math.sin(timeNow * 4.2) * 2.5;
        break;
      case 'chef_memo':
        fill = '#ffefd4';
        border = '#d97830';
        badgeBg = '#a84f14';
        offsetY = -Math.abs(Math.sin(timeNow * 5.2)) * 4;
        break;
      case 'wash':
      case 'cupboard':
        fill = '#dff5fc';
        border = '#3c96bd';
        badgeBg = '#246c8c';
        break;
      case 'register':
        // Warm golden coin badge + lively bounce for 3-player checkout!
        fill = '#ffe88a';
        border = '#d98218';
        badgeBg = '#8c4c09';
        offsetY = -Math.abs(Math.sin(timeNow * 6.0)) * 6;
        scale = 1.06 + Math.sin(timeNow * 6.0) * 0.05;
        break;
    }

    const x = m.screenX;
    const y = m.screenY + offsetY;
    const r = 23 * scale;

    ctx.save();
    ctx.translate(x, y);

    // Directional outward pointer arrow pointing right toward the off-screen target!
    ctx.save();
    ctx.rotate(m.angleRad);
    ctx.fillStyle = border === '#fff8e6' ? '#ff9a3d' : border;
    ctx.beginPath();
    ctx.moveTo(r + 12, 0);
    ctx.lineTo(r - 2, -9);
    ctx.lineTo(r - 2, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Soft drop shadow
    ctx.fillStyle = 'rgba(34, 20, 10, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 3, r + 1, 0, Math.PI * 2);
    ctx.fill();

    // Main circular badge
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Center emoji icon
    ctx.font = '700 18px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3d281a';
    ctx.fillText(m.icon, 0, -2);

    // Seat number / short label pill at bottom of circle
    if (m.badge) {
      ctx.font = '800 10.5px "Zen Maru Gothic", sans-serif';
      const bw = Math.max(22, ctx.measureText(m.badge).width + 10);
      ctx.fillStyle = badgeBg;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, r - 10, bw, 16, 8);
      ctx.fill();
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.badge, 0, r - 1.5);
    }

    ctx.restore();
  }

  private drawInWorldBubble(
    ctx: CanvasRenderingContext2D,
    b: InWorldBubble,
    timeNow: number
  ): void {
    const palette: Record<InWorldBubble['tone'], { bg: string; fg: string; border: string }> = {
      tea: { bg: '#f2fae9', fg: '#356127', border: '#7eb362' },
      orderA: { bg: '#fff1e3', fg: '#b54a16', border: '#e37e3c' },
      orderB: { bg: '#e8f5fc', fg: '#1d6085', border: '#4d98bf' },
      wait: { bg: '#fbf4e6', fg: '#785733', border: '#c9a97c' },
      sleep: { bg: '#ebf3ff', fg: '#3b5891', border: '#7aa2e0' },
      play: { bg: '#fff0f7', fg: '#9e3e6a', border: '#e38bb4' },
      eat: { bg: '#fff8ec', fg: '#8f5222', border: '#e0ad6e' },
      ready: { bg: '#fff3c4', fg: '#944a06', border: '#f09e24' },
      dirty: { bg: '#eef9e6', fg: '#3c7026', border: '#79b856' },
      speech: { bg: '#fffcf4', fg: '#543922', border: '#b8946e' },
      chef: { bg: '#fff6e3', fg: '#7a3f15', border: '#d98a3b' },
      dressing: { bg: '#f4fce8', fg: '#3c6e22', border: '#7ebf4b' },
      register: { bg: '#fff6d6', fg: '#7a4508', border: '#e39a24' },
      neighbor: { bg: '#fff7e8', fg: '#804114', border: '#e08d3c' },
      emote_meow: { bg: '#fff9e0', fg: '#7a480a', border: '#e6a82e' },
      emote_purr: { bg: '#fff0f5', fg: '#9c2d5b', border: '#eb7aa8' },
      emote_bow: { bg: '#eafaf2', fg: '#1e6948', border: '#52b886' },
      p1: { bg: '#ef5350', fg: '#ffffff', border: '#ffffff' },
      p2: { bg: '#3b82f6', fg: '#ffffff', border: '#ffffff' },
      p3: { bg: '#eab308', fg: '#3b2406', border: '#ffffff' },
      p4: { bg: '#22c55e', fg: '#ffffff', border: '#ffffff' },
    };

    const st = palette[b.tone];
    const bob =
      b.tone === 'ready' ||
      b.tone === 'orderA' ||
      b.tone === 'orderB' ||
      b.tone === 'tea' ||
      b.tone === 'register' ||
      b.tone === 'emote_meow' ||
      b.tone === 'emote_purr' ||
      b.tone === 'neighbor'
        ? Math.sin(timeNow * 5 + b.screenX * 0.02) * 3
        : 0;
    const x = Math.max(64, Math.min(this.width - 64, b.screenX));
    const y = Math.max(46, Math.min(this.height - 54, b.screenY + bob));

    ctx.save();
    ctx.font = '800 12.5px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxBubbleW = b.tone === 'register' || b.tone === 'neighbor' || b.tone === 'chef' ? 290 : 210;
    const w = Math.min(maxBubbleW, ctx.measureText(b.text).width + 18);
    const h = 25;

    ctx.fillStyle = 'rgba(32, 18, 9, 0.22)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2 + 2.5, w, h, 12);
    ctx.fill();

    ctx.fillStyle = st.bg;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = st.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Small speech pointer
    ctx.fillStyle = st.bg;
    ctx.beginPath();
    ctx.moveTo(x - 5, y + h / 2 - 1);
    ctx.lineTo(x + 5, y + h / 2 - 1);
    ctx.lineTo(x, y + h / 2 + 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = st.fg;
    ctx.fillText(b.text, x, y + 0.5, w - 12);
    ctx.restore();
  }

  private drawProgressBar(ctx: CanvasRenderingContext2D, bar: InWorldProgress): void {
    const x = Math.max(64, Math.min(this.width - 64, bar.screenX));
    const y = Math.max(42, Math.min(this.height - 42, bar.screenY));
    const w = 122;
    const h = 34;

    ctx.save();
    ctx.fillStyle = 'rgba(42, 26, 15, 0.88)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#fff9eb';
    ctx.font = '700 11px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bar.label, x, y - 6);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + 10, y + 5, w - 20, 7, 4);
    ctx.fill();

    ctx.fillStyle = bar.color;
    ctx.beginPath();
    ctx.roundRect(
      x - w / 2 + 10,
      y + 5,
      Math.max(0, Math.min(1, bar.progress)) * (w - 20),
      7,
      4
    );
    ctx.fill();
    ctx.restore();
  }
}
