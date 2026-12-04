import type { PreprocessMode } from '../types/ocr';

/**
 * Compute target dimensions with smart upscaling for small text
 * and downscaling for oversized mobile camera photos.
 */
function computeTargetSize(
  srcW: number,
  srcH: number,
  minMaxDim: number,
  maxMaxDim: number,
  maxUpscale: number
): { width: number; height: number } {
  const maxDim = Math.max(srcW, srcH);
  if (maxDim === 0) return { width: srcW, height: srcH };

  if (maxDim < minMaxDim) {
    const scale = Math.min(maxUpscale, minMaxDim / maxDim);
    return {
      width: Math.round(srcW * scale),
      height: Math.round(srcH * scale),
    };
  }

  if (maxDim > maxMaxDim) {
    const scale = maxMaxDim / maxDim;
    return {
      width: Math.round(srcW * scale),
      height: Math.round(srcH * scale),
    };
  }

  return { width: srcW, height: srcH };
}

/**
 * Draw an ImageBitmap onto a canvas with optional 90-degree-step rotation and white padding.
 */
function drawRotatedWithPadding(
  bitmap: ImageBitmap,
  targetW: number,
  targetH: number,
  rotation: number,
  padding: number
): HTMLCanvasElement {
  const normRot = ((rotation % 360) + 360) % 360;
  const swapAxes = normRot === 90 || normRot === 270;
  const contentW = swapAxes ? targetH : targetW;
  const contentH = swapAxes ? targetW : targetH;

  const canvas = document.createElement('canvas');
  canvas.width = contentW + padding * 2;
  canvas.height = contentH + padding * 2;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normRot * Math.PI) / 180);
  ctx.drawImage(bitmap, -targetW / 2, -targetH / 2, targetW, targetH);
  ctx.restore();

  return canvas;
}

/**
 * Percentile-based contrast stretching on grayscale array.
 * Handles dim/yellowish mobile photos and washed-out scans much better than fixed linear contrast.
 */
function stretchContrastGray(
  gray: Uint8Array,
  lowPct = 0.015,
  highPct = 0.985,
  minSpan = 40
): Uint8Array {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[gray[i]]++;
  }

  const total = gray.length;
  const lowTarget = Math.floor(total * lowPct);
  const highTarget = Math.floor(total * highPct);

  let cum = 0;
  let low = 0;
  for (let i = 0; i < 256; i++) {
    cum += hist[i];
    if (cum >= lowTarget) {
      low = i;
      break;
    }
  }

  cum = 0;
  let high = 255;
  for (let i = 0; i < 256; i++) {
    cum += hist[i];
    if (cum >= highTarget) {
      high = i;
      break;
    }
  }

  if (high - low < minSpan) {
    return gray;
  }

  const out = new Uint8Array(gray.length);
  const scale = 255 / (high - low);
  for (let i = 0; i < gray.length; i++) {
    const v = Math.round((gray[i] - low) * scale);
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

/**
 * Lightweight 3x3 unsharp mask on grayscale buffer to crisp up blurry text edges.
 */
function unsharpMaskGray(
  gray: Uint8Array,
  width: number,
  height: number,
  amount = 0.45
): Uint8Array {
  const out = new Uint8Array(gray);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const blur =
        (gray[idx - width - 1] +
          2 * gray[idx - width] +
          gray[idx - width + 1] +
          2 * gray[idx - 1] +
          4 * gray[idx] +
          2 * gray[idx + 1] +
          gray[idx + width - 1] +
          2 * gray[idx + width] +
          gray[idx + width + 1]) /
        16;
      const sharpened = Math.round(gray[idx] + amount * (gray[idx] - blur));
      out[idx] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
    }
  }
  return out;
}

/**
 * Gentle 3x3 Gaussian blur to suppress paper grain before adaptive thresholding.
 */
function smoothGray3x3(gray: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(gray);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      out[idx] = Math.round(
        (gray[idx - width - 1] +
          2 * gray[idx - width] +
          gray[idx - width + 1] +
          2 * gray[idx - 1] +
          4 * gray[idx] +
          2 * gray[idx + 1] +
          gray[idx + width - 1] +
          2 * gray[idx + width] +
          gray[idx + width + 1]) /
          16
      );
    }
  }
  return out;
}

/**
 * Bradley-Roth adaptive thresholding using an integral image.
 * Eliminates uneven lighting, shadows, and faint lined/grid paper backgrounds
 * so handwritten strokes stand out cleanly.
 */
function applyAdaptiveThreshold(gray: Uint8Array, width: number, height: number): Uint8Array {
  const integral = new Uint32Array(width * height);

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      rowSum += gray[rowOffset + x];
      integral[rowOffset + x] = y === 0 ? rowSum : integral[(y - 1) * width + x] + rowSum;
    }
  }

  const out = new Uint8Array(width * height);
  const windowSize = Math.max(17, Math.floor(Math.min(width, height) / 18));
  const half = Math.floor(windowSize / 2);
  const thresholdFactor = 0.88; // Pixel is ink if < 88% of local mean

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - half);
    const y2 = Math.min(height - 1, y + half);
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - half);
      const x2 = Math.min(width - 1, x + half);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      let sum = integral[y2 * width + x2];
      if (y1 > 0) sum -= integral[(y1 - 1) * width + x2];
      if (x1 > 0) sum -= integral[y2 * width + (x1 - 1)];
      if (y1 > 0 && x1 > 0) sum += integral[(y1 - 1) * width + (x1 - 1)];

      const idx = rowOffset + x;
      out[idx] = gray[idx] * count < sum * thresholdFactor ? 0 : 255;
    }
  }

  return out;
}

/**
 * Remove isolated 1-pixel ink noise dots (paper grain / grid intersections)
 * while preserving connected handwriting strokes.
 */
function despeckleBinary(bin: Uint8Array, width: number, height: number): Uint8Array {
  const cleaned = new Uint8Array(bin);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      if (bin[idx] === 0) {
        let darkNeighbors = 0;
        if (bin[idx - 1] === 0) darkNeighbors++;
        if (bin[idx + 1] === 0) darkNeighbors++;
        if (bin[idx - width] === 0) darkNeighbors++;
        if (bin[idx + width] === 0) darkNeighbors++;
        if (bin[idx - width - 1] === 0) darkNeighbors++;
        if (bin[idx - width + 1] === 0) darkNeighbors++;
        if (bin[idx + width - 1] === 0) darkNeighbors++;
        if (bin[idx + width + 1] === 0) darkNeighbors++;

        if (darkNeighbors <= 1) {
          cleaned[idx] = 255;
        }
      }
    }
  }
  return cleaned;
}

/**
 * Preprocess an image File using an offscreen Canvas according to the selected mode and rotation.
 */
export async function preprocessImageForOcr(
  file: File,
  mode: PreprocessMode,
  rotation = 0
): Promise<Blob> {
  const normRot = ((rotation % 360) + 360) % 360;
  if (mode === 'off' && normRot === 0) return file;

  const bitmap = await createImageBitmap(file);
  const { width: targetW, height: targetH } =
    mode === 'off'
      ? { width: bitmap.width, height: bitmap.height }
      : computeTargetSize(bitmap.width, bitmap.height, 1800, 2600, 2.0);

  const padding = mode === 'off' ? 0 : 16;
  const canvas = drawRotatedWithPadding(bitmap, targetW, targetH, normRot, padding);
  bitmap.close();

  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  if (mode !== 'off') {
    const w = canvas.width;
    const h = canvas.height;
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const pixelCount = w * h;

    const gray = new Uint8Array(pixelCount);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }

    let processed: Uint8Array;
    if (mode === 'auto') {
      const stretched = stretchContrastGray(gray, 0.01, 0.99, 50);
      processed = unsharpMaskGray(stretched, w, h, 0.35);
    } else if (mode === 'document') {
      const stretched = stretchContrastGray(gray, 0.02, 0.98, 30);
      processed = unsharpMaskGray(stretched, w, h, 0.55);
    } else {
      // handwriting
      const smoothed = smoothGray3x3(gray, w, h);
      const binary = applyAdaptiveThreshold(smoothed, w, h);
      processed = despeckleBinary(binary, w, h);
    }

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const val = processed[p];
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);
  }

  return new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), 'image/png');
  });
}

/**
 * Prepare an image for Gemini Vision API: applies rotation and downscales huge
 * mobile photos (> 2048px) to speed up upload and avoid payload limits.
 */
export async function prepareImageForGemini(
  file: File,
  rotation = 0
): Promise<{ base64: string; mimeType: string }> {
  const normRot = ((rotation % 360) + 360) % 360;
  const bitmap = await createImageBitmap(file);
  const maxDim = Math.max(bitmap.width, bitmap.height);

  if (normRot === 0 && maxDim <= 2048 && file.size <= 3 * 1024 * 1024) {
    bitmap.close();
    return fileToBase64(file);
  }

  const { width: targetW, height: targetH } = computeTargetSize(
    bitmap.width,
    bitmap.height,
    0,
    2048,
    1
  );
  const canvas = drawRotatedWithPadding(bitmap, targetW, targetH, normRot, 0);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.92);
  });

  return blobToBase64(blob, 'image/jpeg');
}

export function blobToBase64(
  blob: Blob,
  fallbackMime = 'image/png'
): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({ base64, mimeType: blob.type || fallbackMime });
    };
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.readAsDataURL(blob);
  });
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return blobToBase64(file, file.type || 'image/png');
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
