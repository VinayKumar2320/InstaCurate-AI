import type { PhotoAssetReference } from '@instacurate/shared-schemas';
import { CURRENT_SCHEMA_VERSION } from '@instacurate/shared-schemas';

export interface DemoPhotoBundle {
  asset: PhotoAssetReference;
  blob: Blob;
}

function drawCard(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  paint(ctx, w, h);
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('Canvas encode failed'))), 'image/jpeg', 0.9)
  );
}

/**
 * Generates clearly-labeled synthetic sample photographs locally in the browser
 * so visitors can test the full analysis & 3-draft pipeline without picking personal photos first.
 */
export async function createLabeledDemoPack(): Promise<DemoPhotoBundle[]> {
  const baseTs = Date.UTC(2026, 9, 12, 9, 30, 0);

  const specs: Array<{
    id: string;
    fileName: string;
    w: number;
    h: number;
    offsetMin: number;
    isFav?: boolean;
    paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  }> = [
    {
      id: 'demo_coastal_golden',
      fileName: 'DEMO_01_coastal_sunset.jpg',
      w: 960,
      h: 1200,
      offsetMin: 0,
      isFav: true,
      paint: (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#4E7AA8');
        g.addColorStop(0.55, '#E29E6B');
        g.addColorStop(1, '#233245');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FFE4A3';
        ctx.beginPath();
        ctx.arc(w * 0.62, h * 0.44, 72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1D2938';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.72);
        ctx.lineTo(w * 0.35, h * 0.58);
        ctx.lineTo(w * 0.72, h * 0.68);
        ctx.lineTo(w, h * 0.62);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.fill();
      },
    },
    {
      id: 'demo_portrait_warm',
      fileName: 'DEMO_02_portrait_frame.jpg',
      w: 960,
      h: 1200,
      offsetMin: 18,
      isFav: true,
      paint: (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#D9C5B2');
        g.addColorStop(1, '#8D6954');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2B2523';
        ctx.beginPath();
        ctx.roundRect(w * 0.25, h * 0.48, w * 0.5, h * 0.52, 80);
        ctx.fill();
        ctx.fillStyle = '#D99B7E';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.34, 118, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#332924';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.28, 122, Math.PI, 0);
        ctx.fill();
      },
    },
    {
      id: 'demo_cafe_table',
      fileName: 'DEMO_03_espresso_table.jpg',
      w: 1080,
      h: 1080,
      offsetMin: 42,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#E8DFD1';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#C78A52';
        ctx.fillRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
        ctx.fillStyle = '#FAF8F5';
        ctx.beginPath();
        ctx.arc(w * 0.42, h * 0.48, 150, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#53331F';
        ctx.beginPath();
        ctx.arc(w * 0.42, h * 0.48, 95, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#D4944A';
        ctx.beginPath();
        ctx.ellipse(w * 0.72, h * 0.62, 110, 62, 0.35, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      id: 'demo_arch_lines',
      fileName: 'DEMO_04_arch_gallery.jpg',
      w: 960,
      h: 1200,
      offsetMin: 140,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#7AA7D9';
        ctx.fillRect(0, 0, w, h * 0.48);
        ctx.fillStyle = '#F2EFE9';
        ctx.fillRect(0, h * 0.48, w, h * 0.52);
        ctx.fillStyle = '#C9BFB3';
        for (let i = 0; i < 4; i++) {
          ctx.fillRect(w * (0.1 + i * 0.22), h * 0.24, w * 0.14, h * 0.76);
        }
        ctx.fillStyle = '#2B2B2B';
        ctx.fillRect(w * 0.32, h * 0.66, w * 0.14, h * 0.34);
      },
    },
    {
      id: 'demo_group_evening',
      fileName: 'DEMO_05_friends_terrace.jpg',
      w: 1280,
      h: 960,
      offsetMin: 240,
      paint: (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#3D4866');
        g.addColorStop(1, '#A66348');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        const xs = [0.24, 0.46, 0.68];
        const colors = ['#D79878', '#C68567', '#E3AE8E'];
        xs.forEach((xr, idx) => {
          ctx.fillStyle = '#242936';
          ctx.beginPath();
          ctx.roundRect(w * xr - 70, h * 0.48, 140, h * 0.52, 40);
          ctx.fill();
          ctx.fillStyle = colors[idx]!;
          ctx.beginPath();
          ctx.arc(w * xr, h * 0.38, 62, 0, Math.PI * 2);
          ctx.fill();
        });
      },
    },
    {
      id: 'demo_forest_trail',
      fileName: 'DEMO_06_pine_trail.jpg',
      w: 960,
      h: 1200,
      offsetMin: 1800,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#9BC2DE';
        ctx.fillRect(0, 0, w, h * 0.4);
        ctx.fillStyle = '#385C3E';
        ctx.fillRect(0, h * 0.4, w, h * 0.6);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#27422B' : '#4C7A4D';
          ctx.beginPath();
          ctx.moveTo(w * (0.08 + i * 0.16), h * 0.18);
          ctx.lineTo(w * (0.01 + i * 0.16), h * 0.72);
          ctx.lineTo(w * (0.19 + i * 0.16), h * 0.72);
          ctx.fill();
        }
        ctx.fillStyle = '#9E7D5B';
        ctx.beginPath();
        ctx.moveTo(w * 0.36, h);
        ctx.lineTo(w * 0.48, h * 0.55);
        ctx.lineTo(w * 0.54, h * 0.55);
        ctx.lineTo(w * 0.68, h);
        ctx.fill();
      },
    },
    {
      id: 'demo_night_street',
      fileName: 'DEMO_07_neon_crosswalk.jpg',
      w: 960,
      h: 1200,
      offsetMin: 1920,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#121521';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#E06B47';
        ctx.fillRect(w * 0.12, h * 0.2, 120, 48);
        ctx.fillStyle = '#5EB2D6';
        ctx.fillRect(w * 0.64, h * 0.28, 150, 52);
        ctx.fillStyle = '#ECECEC';
        for (let i = 0; i < 4; i++) {
          ctx.fillRect(w * (0.14 + i * 0.22), h * 0.78, w * 0.12, 34);
        }
      },
    },
    {
      id: 'demo_coastal_burst_2',
      fileName: 'DEMO_08_coastal_sunset_burst.jpg',
      w: 960,
      h: 1200,
      offsetMin: 0.02, // 1.2s after first photo -> burst duplicate demo!
      paint: (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#4F7BA9');
        g.addColorStop(0.55, '#E09D6A');
        g.addColorStop(1, '#243346');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FFE4A3';
        ctx.beginPath();
        ctx.arc(w * 0.62, h * 0.44, 70, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1D2938';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.72);
        ctx.lineTo(w * 0.35, h * 0.58);
        ctx.lineTo(w * 0.72, h * 0.68);
        ctx.lineTo(w, h * 0.62);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.fill();
      },
    },
    {
      id: 'demo_detail_ceramics',
      fileName: 'DEMO_09_ceramic_still.jpg',
      w: 960,
      h: 1200,
      offsetMin: 1850,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#EFE9E0';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#C45A32';
        ctx.beginPath();
        ctx.ellipse(w * 0.48, h * 0.6, 170, 140, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FAF8F5';
        ctx.fillRect(w * 0.39, h * 0.35, 180, 130);
      },
    },
    {
      id: 'demo_screenshot_test',
      fileName: 'Screenshot_2026-10-12_map.png',
      w: 820,
      h: 1600,
      offsetMin: 200,
      paint: (ctx, w, h) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(40, 120, w - 80, 180);
        ctx.fillRect(40, 340, w - 80, 180);
      },
    },
  ];

  const bundles: DemoPhotoBundle[] = [];
  for (const s of specs) {
    const blob = await drawCard(s.w, s.h, s.paint);
    const ts = baseTs + Math.round(s.offsetMin * 60_000);
    bundles.push({
      asset: {
        id: s.id,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        platform: 'web',
        nativeUri: `demo://${s.id}`,
        fileName: s.fileName,
        mimeType: 'image/jpeg',
        width: s.w,
        height: s.h,
        orientation: 1,
        fileSizeBytes: blob.size,
        createdAt: ts,
        modifiedAt: ts,
        isFavorite: Boolean(s.isFav),
        albumNames: ['Demo Sample Pack'],
        mediaType: 'image',
        accessible: true,
      },
      blob,
    });
  }
  return bundles;
}
