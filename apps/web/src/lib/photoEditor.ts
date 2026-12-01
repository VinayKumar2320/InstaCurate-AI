import type { EditingParameters } from '@instacurate/shared-schemas';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function computeTargetCropRect(
  srcW: number,
  srcH: number,
  cropAspect: EditingParameters['cropAspect']
): { sx: number; sy: number; sw: number; sh: number } {
  if (cropAspect === 'original' || srcW <= 0 || srcH <= 0) {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }
  const targetRatio = cropAspect === '4:5' ? 0.8 : cropAspect === '1:1' ? 1.0 : 1.91;
  const srcRatio = srcW / srcH;

  if (srcRatio > targetRatio) {
    const sw = Math.round(srcH * targetRatio);
    return { sx: Math.round((srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  const sh = Math.round(srcW / targetRatio);
  return { sx: 0, sy: Math.round((srcH - sh) / 2), sw: srcW, sh };
}

/**
 * Renders nondestructive EditingParameters onto a Canvas.
 * Uses small maxDimension (e.g. 540px) for fast interactive preview and full resolution (up to 2048px)
 * only on explicit export. Drawing via Canvas strips EXIF metadata cleanly when stripExifOnExport is true.
 */
export async function renderEditedBlob(
  sourceBlob: Blob,
  edits: EditingParameters,
  maxDimension = 1600,
  quality = 0.92
): Promise<Blob> {
  const bitmap = await createImageBitmap(sourceBlob);
  try {
    const crop = computeTargetCropRect(bitmap.width, bitmap.height, edits.cropAspect);
    const scale = Math.min(1, maxDimension / Math.max(crop.sw, crop.sh));
    const outW = Math.max(1, Math.round(crop.sw * scale));
    const outH = Math.max(1, Math.round(crop.sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');

    ctx.save();
    if (edits.rotationDeg !== 0) {
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((edits.rotationDeg * Math.PI) / 180);
      const rad = Math.abs((edits.rotationDeg * Math.PI) / 180);
      const zoom = 1 + Math.sin(rad) * 0.25;
      ctx.scale(zoom, zoom);
      ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, -outW / 2, -outH / 2, outW, outH);
    } else {
      ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);
    }
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, outW, outH);
    const d = imgData.data;

    const expFactor = Math.pow(2, edits.exposure * 1.1);
    const contrastFactor = 1 + edits.contrast * 0.85;
    const satFactor = 1 + edits.saturation * 0.9;
    const tempShift = edits.temperature * 28;
    const tintShift = edits.tint * 18;
    const shadowLift = edits.shadows * 32;
    const highlightAdjust = edits.highlights * 32;
    const grainAmt = edits.grain * 24;

    for (let i = 0; i < d.length; i += 4) {
      let r = (d[i] ?? 0) * expFactor + tempShift;
      let g = (d[i + 1] ?? 0) * expFactor + tintShift;
      let b = (d[i + 2] ?? 0) * expFactor - tempShift;

      // Shadows & highlights curve
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 110) {
        const w = (110 - lum) / 110;
        r += shadowLift * w;
        g += shadowLift * w;
        b += shadowLift * w;
      } else if (lum > 155) {
        const w = (lum - 155) / 100;
        r += highlightAdjust * w;
        g += highlightAdjust * w;
        b += highlightAdjust * w;
      }

      // Contrast
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;

      // Saturation
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * satFactor;
      g = gray + (g - gray) * satFactor;
      b = gray + (b - gray) * satFactor;

      if (grainAmt > 0.5) {
        const noise = (Math.random() - 0.5) * grainAmt;
        r += noise;
        g += noise;
        b += noise;
      }

      d[i] = clampByte(r);
      d[i + 1] = clampByte(g);
      d[i + 2] = clampByte(b);
    }

    ctx.putImageData(imgData, 0, 0);

    // Subtle radial vignette
    if (edits.vignette > 0.01) {
      const grad = ctx.createRadialGradient(
        outW / 2,
        outH / 2,
        Math.min(outW, outH) * 0.3,
        outW / 2,
        outH / 2,
        Math.max(outW, outH) * 0.72
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.65, edits.vignette * 0.75)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode edited image'))),
        'image/jpeg',
        quality
      );
    });
  } finally {
    bitmap.close();
  }
}
