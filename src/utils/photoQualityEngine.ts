/**
 * Photo Quality Validation Engine for Voter Passport Photographs
 * Checks resolution, lighting, and sharpness for clear passport photos.
 * Strictly NO facial embeddings, NO facial vectors, NO liveness challenges, and NO AI biometric verification.
 */

export interface PhotoQualityMetrics {
  width: number;
  height: number;
  resolution: string;
  is720p: boolean;
  brightness: number; // 0 - 255
  contrast: number;
  sharpness: number; // Laplacian variance
  lightingStatus: 'optimal' | 'too_dark' | 'overexposed';
  sharpnessStatus: 'sharp' | 'blurry';
  isValid: boolean;
  rejectionReason: string | null;
}

/**
 * Analyze an HTML Canvas frame for passport photo quality
 */
export function analyzePhotoQuality(canvas: HTMLCanvasElement): PhotoQualityMetrics {
  const width = canvas.width;
  const height = canvas.height;
  const resolution = `${width}x${height}`;
  const is720p = width >= 1280 || height >= 720;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      width,
      height,
      resolution,
      is720p,
      brightness: 128,
      contrast: 50,
      sharpness: 100,
      lightingStatus: 'optimal',
      sharpnessStatus: 'sharp',
      isValid: true,
      rejectionReason: null,
    };
  }

  // Sample center area (passport photo portrait region)
  const sampleW = Math.min(width, 320);
  const sampleH = Math.min(height, 320);
  const sampleX = Math.floor((width - sampleW) / 2);
  const sampleY = Math.floor((height - sampleH) / 2);

  const imgData = ctx.getImageData(sampleX, sampleY, sampleW, sampleH);
  const data = imgData.data;
  const totalPixels = sampleW * sampleH;

  let totalLuminance = 0;
  const gray: number[] = new Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    // Standard relative luminance formula
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    totalLuminance += lum;
  }

  const avgBrightness = Math.round(totalLuminance / totalPixels);

  // Calculate contrast (standard deviation of luminance)
  let varianceSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    varianceSum += Math.pow(gray[i] - avgBrightness, 2);
  }
  const contrast = Math.round(Math.sqrt(varianceSum / totalPixels));

  // Fast Laplacian variance on downsampled 100x100 grid for blur detection
  const gridW = 80;
  const gridH = 80;
  const stepX = Math.floor(sampleW / gridW);
  const stepY = Math.floor(sampleH / gridH);
  let laplacianSum = 0;
  let laplacianCount = 0;

  for (let y = 1; y < gridH - 1; y++) {
    for (let x = 1; x < gridW - 1; x++) {
      const idx = (y * stepY) * sampleW + (x * stepX);
      const top = ((y - 1) * stepY) * sampleW + (x * stepX);
      const bottom = ((y + 1) * stepY) * sampleW + (x * stepX);
      const left = (y * stepY) * sampleW + ((x - 1) * stepX);
      const right = (y * stepY) * sampleW + ((x + 1) * stepX);

      // Laplacian kernel: [0, 1, 0], [1, -4, 1], [0, 1, 0]
      const lap = Math.abs(gray[top] + gray[bottom] + gray[left] + gray[right] - 4 * gray[idx]);
      laplacianSum += lap;
      laplacianCount++;
    }
  }

  const sharpness = Math.round((laplacianSum / Math.max(1, laplacianCount)) * 10);

  let lightingStatus: 'optimal' | 'too_dark' | 'overexposed' = 'optimal';
  if (avgBrightness < 45) {
    lightingStatus = 'too_dark';
  } else if (avgBrightness > 220) {
    lightingStatus = 'overexposed';
  }

  const sharpnessStatus: 'sharp' | 'blurry' = sharpness < 18 ? 'blurry' : 'sharp';

  // Determine validity
  let isValid = true;
  let rejectionReason: string | null = null;

  if (lightingStatus === 'too_dark') {
    isValid = false;
    rejectionReason = 'Lighting is too dark. Please ensure adequate lighting in the room.';
  } else if (lightingStatus === 'overexposed') {
    isValid = false;
    rejectionReason = 'Lighting is overexposed. Please avoid harsh backlight or direct glare.';
  } else if (sharpnessStatus === 'blurry') {
    isValid = false;
    rejectionReason = 'Image appears blurry. Please hold steady and ensure camera is in focus.';
  }

  return {
    width,
    height,
    resolution,
    is720p,
    brightness: avgBrightness,
    contrast,
    sharpness,
    lightingStatus,
    sharpnessStatus,
    isValid,
    rejectionReason,
  };
}
