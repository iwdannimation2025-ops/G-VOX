export interface OptimizedBannerImage {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
  originalName: string;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB raw selection limit before optimization
const MAX_OUTPUT_WIDTH = 1920;
const MAX_OUTPUT_HEIGHT = 1080;

/**
 * Validates and optimizes a device-uploaded banner image into a web-ready 16:9-friendly
 * WebP (or JPEG fallback) payload without awkward distortion or excessive byte weight.
 */
export async function optimizeBannerImageFile(file: File): Promise<OptimizedBannerImage> {
  if (!file) {
    throw new Error('Please choose an image file from your device.');
  }

  const normalizedType = (file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(normalizedType)) {
    throw new Error('Unsupported file format. Please upload a JPEG, PNG, or WebP image.');
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('Selected image exceeds 10 MB. Please choose a smaller image.');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode the selected image file.'));
      image.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    if (naturalW < 640 || naturalH < 320) {
      throw new Error(
        `Image resolution (${naturalW}×${naturalH}) is too small for a full-width hero banner. Use at least 1280×640 for crisp presentation.`
      );
    }

    let targetW = naturalW;
    let targetH = naturalH;

    if (targetW > MAX_OUTPUT_WIDTH || targetH > MAX_OUTPUT_HEIGHT) {
      const ratio = Math.min(MAX_OUTPUT_WIDTH / targetW, MAX_OUTPUT_HEIGHT / targetH);
      targetW = Math.round(targetW * ratio);
      targetH = Math.round(targetH * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser image processor unavailable.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for crisp full-width compression; fallback to JPEG if browser returns PNG
    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
    let quality = 0.86;
    let dataUrl = canvas.toDataURL('image/webp', quality);

    if (!dataUrl.startsWith('data:image/webp')) {
      mimeType = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    }

    const estimateBytes = (url: string) => {
      const b64 = url.split(',')[1] || '';
      return Math.floor((b64.length * 3) / 4);
    };

    let sizeBytes = estimateBytes(dataUrl);
    while (sizeBytes > 2.2 * 1024 * 1024 && quality > 0.58) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL(mimeType, quality);
      sizeBytes = estimateBytes(dataUrl);
    }

    if (sizeBytes > 2.5 * 1024 * 1024) {
      throw new Error('Optimized banner image is still larger than 2.5 MB. Please upload a lighter image.');
    }

    return {
      dataUrl,
      mimeType,
      width: targetW,
      height: targetH,
      sizeBytes,
      originalName: file.name,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isValidBannerDestination(value?: string): boolean {
  if (!value || !value.trim()) return true; // destination is optional
  const trimmed = value.trim();
  if (['cast-vote', 'results', 'how-it-works', 'dashboard'].includes(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
