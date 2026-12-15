import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  FlipHorizontal,
  RefreshCcw,
  Move,
  Check,
  X,
} from 'lucide-react';
import { optimizePassportPhoto } from '../../utils/imageOptimizer';

export type CropAspectRatio = '3/4' | '1/1' | '4/3';

export interface CropTransformState {
  zoom: number;
  offsetX: number; // normalized fraction of container width (-0.5..0.5)
  offsetY: number; // normalized fraction of container height (-0.5..0.5)
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
}

export const DEFAULT_CROP_STATE: CropTransformState = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  flipX: false,
};

function getOutputDimensions(aspectRatio: CropAspectRatio): { width: number; height: number } {
  if (aspectRatio === '1/1') return { width: 640, height: 640 };
  if (aspectRatio === '4/3') return { width: 800, height: 600 };
  return { width: 600, height: 800 };
}

/**
 * Renders the source image with zoom, pan, rotation, and horizontal flip
 * onto an offscreen canvas matching the selected aspect ratio, then compresses it cleanly.
 */
export async function exportCroppedImageDataUrl(
  imageSrc: string,
  state: CropTransformState,
  aspectRatio: CropAspectRatio = '3/4'
): Promise<string> {
  const { width: outW, height: outH } = getOutputDimensions(aspectRatio);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load image for cropping.'));
    el.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return imageSrc;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const isQuarterTurn = state.rotation === 90 || state.rotation === 270;
  const effectiveImgW = isQuarterTurn ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const effectiveImgH = isQuarterTurn ? img.naturalWidth || img.width : img.naturalHeight || img.height;

  // Base cover scale so image fills the crop box at zoom = 1
  const baseCoverScale = Math.max(outW / effectiveImgW, outH / effectiveImgH);
  const totalScale = baseCoverScale * Math.max(1, state.zoom);

  ctx.save();
  ctx.translate(outW / 2 + state.offsetX * outW, outH / 2 + state.offsetY * outH);
  if (state.flipX) {
    ctx.scale(-1, 1);
  }
  if (state.rotation !== 0) {
    ctx.rotate((state.rotation * Math.PI) / 180);
  }

  const drawW = (img.naturalWidth || img.width) * totalScale;
  const drawH = (img.naturalHeight || img.height) * totalScale;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const rawDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  try {
    const optimized = await optimizePassportPhoto(rawDataUrl, {
      maxWidth: outW,
      maxHeight: outH,
      quality: 0.88,
    });
    return optimized.optimizedBase64;
  } catch {
    return rawDataUrl;
  }
}

export interface ImageCropAdjusterProps {
  imageSrc: string;
  aspectRatio?: CropAspectRatio;
  showOvalGuide?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  secondaryActionLabel?: string;
  onConfirm: (croppedDataUrl: string) => void;
  onSecondaryAction?: () => void;
  onCancel?: () => void;
  compact?: boolean;
  className?: string;
}

export const ImageCropAdjuster: React.FC<ImageCropAdjusterProps> = ({
  imageSrc,
  aspectRatio = '3/4' as CropAspectRatio,
  showOvalGuide = true,
  confirmLabel = 'Use This Photo',
  cancelLabel = 'Cancel',
  secondaryActionLabel,
  onConfirm,
  onSecondaryAction,
  onCancel,
  compact = false,
  className = '',
}) => {
  const [transform, setTransform] = useState<CropTransformState>(DEFAULT_CROP_STATE);
  const [isApplying, setIsApplying] = useState(false);
  const [imgDimensions, setImgDimensions] = useState<{ w: number; h: number }>({ w: 600, h: 800 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  // Reset crop state whenever a new image source arrives
  useEffect(() => {
    setTransform(DEFAULT_CROP_STATE);
    const img = new Image();
    img.onload = () => {
      setImgDimensions({
        w: img.naturalWidth || img.width || 600,
        h: img.naturalHeight || img.height || 800,
      });
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const clampOffsets = useCallback(
    (nextX: number, nextY: number, zoom: number, rotation: CropTransformState['rotation']) => {
      const box = containerRef.current;
      const boxW = box?.clientWidth || (aspectRatio === '4/3' ? 280 : aspectRatio === '1/1' ? 220 : 210);
      const boxH = box?.clientHeight || (aspectRatio === '4/3' ? 210 : aspectRatio === '1/1' ? 220 : 280);

      const isQuarterTurn = rotation === 90 || rotation === 270;
      const effW = isQuarterTurn ? imgDimensions.h : imgDimensions.w;
      const effH = isQuarterTurn ? imgDimensions.w : imgDimensions.h;
      const coverScale = Math.max(boxW / effW, boxH / effH);
      const renderedW = effW * coverScale * zoom;
      const renderedH = effH * coverScale * zoom;

      const maxFracX = Math.max(0.05, (renderedW - boxW) / (2 * boxW));
      const maxFracY = Math.max(0.05, (renderedH - boxH) / (2 * boxH));

      return {
        offsetX: Math.max(-maxFracX, Math.min(maxFracX, nextX)),
        offsetY: Math.max(-maxFracY, Math.min(maxFracY, nextY)),
      };
    },
    [aspectRatio, imgDimensions.h, imgDimensions.w]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: transform.offsetX,
      origOffsetY: transform.offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - dragRef.current.startY) / Math.max(1, rect.height);
    const clamped = clampOffsets(
      dragRef.current.origOffsetX + dx,
      dragRef.current.origOffsetY + dy,
      transform.zoom,
      transform.rotation
    );
    setTransform((prev) => ({
      ...prev,
      offsetX: clamped.offsetX,
      offsetY: clamped.offsetY,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const safeZoom = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    const clamped = clampOffsets(transform.offsetX, transform.offsetY, safeZoom, transform.rotation);
    setTransform((prev) => ({
      ...prev,
      zoom: safeZoom,
      offsetX: clamped.offsetX,
      offsetY: clamped.offsetY,
    }));
  };

  const handleRotate90 = () => {
    const nextRot = ((transform.rotation + 90) % 360) as CropTransformState['rotation'];
    const clamped = clampOffsets(transform.offsetX, transform.offsetY, transform.zoom, nextRot);
    setTransform((prev) => ({
      ...prev,
      rotation: nextRot,
      offsetX: clamped.offsetX,
      offsetY: clamped.offsetY,
    }));
  };

  const handleApply = async () => {
    setIsApplying(true);
    try {
      const result = await exportCroppedImageDataUrl(imageSrc, transform, aspectRatio);
      onConfirm(result);
    } catch {
      onConfirm(imageSrc);
    } finally {
      setIsApplying(false);
    }
  };

  const frameDimensionClasses =
    aspectRatio === '1/1'
      ? compact
        ? 'w-44 h-44'
        : 'w-52 h-52 sm:w-56 sm:h-56'
      : aspectRatio === '4/3'
      ? compact
        ? 'w-56 h-42'
        : 'w-64 h-48 sm:w-72 sm:h-54'
      : compact
      ? 'w-44 h-58'
      : 'w-48 h-64 sm:w-52 sm:h-68';

  const isQuarterTurn = transform.rotation === 90 || transform.rotation === 270;
  const effImgW = isQuarterTurn ? imgDimensions.h : imgDimensions.w;
  const effImgH = isQuarterTurn ? imgDimensions.w : imgDimensions.h;
  const targetRatioNum = aspectRatio === '1/1' ? 1 : aspectRatio === '4/3' ? 4 / 3 : 3 / 4;
  const imgRatioNum = effImgW / Math.max(1, effImgH);

  // Compute CSS percentage size so image naturally covers box at zoom = 1
  const fillByHeight = imgRatioNum >= targetRatioNum;

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Crop Stage */}
      <div className="flex flex-col items-center justify-center bg-[#111111] p-3.5 sm:p-4 rounded-2xl border border-[#F36B14]/35">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative ${frameDimensionClasses} rounded-xl overflow-hidden border-2 border-[#F36B14] bg-[#1C1C1C] shadow-lg cursor-grab active:cursor-grabbing select-none touch-none`}
          title="Drag photo to adjust crop position"
        >
          <img
            src={imageSrc}
            alt="Adjust and crop preview"
            draggable={false}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: fillByHeight ? 'auto' : '100%',
              height: fillByHeight ? '100%' : 'auto',
              maxWidth: 'none',
              maxHeight: 'none',
              transform: `translate(calc(-50% + ${transform.offsetX * 100}%), calc(-50% + ${
                transform.offsetY * 100
              }%)) scale(${transform.zoom * (transform.flipX ? -1 : 1)}, ${transform.zoom}) rotate(${
                transform.rotation
              }deg)`,
              transformOrigin: 'center center',
            }}
          />

          {/* Subtle Alignment Overlay */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute inset-0 border border-white/15" />
            <div className="absolute inset-x-0 top-1/3 border-t border-white/15" />
            <div className="absolute inset-x-0 top-2/3 border-t border-white/15" />
            <div className="absolute inset-y-0 left-1/3 border-l border-white/15" />
            <div className="absolute inset-y-0 left-2/3 border-l border-white/15" />
            {showOvalGuide && aspectRatio === '3/4' && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-[72%] h-[74%] border-2 border-dashed border-[#F36B14]/75 rounded-[50%]" />
              </div>
            )}
          </div>

          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 bg-black/75 text-white text-[9px] font-bold px-2.5 py-0.5 rounded-full border border-white/15 flex items-center gap-1 pointer-events-none whitespace-nowrap">
            <Move className="w-2.5 h-2.5 text-[#F36B14]" />
            <span>Drag to reposition</span>
          </div>
        </div>
      </div>

      {/* Crop & Adjustment Controls */}
      <div className="bg-[#FFF1E6]/70 border border-[#F36B14]/25 rounded-xl p-3 space-y-2.5 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleZoomChange(transform.zoom - 0.15)}
            disabled={transform.zoom <= 1}
            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !p-1.5 !min-h-[34px] !min-w-[34px]"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5 text-[#111111]" />
          </button>

          <div className="flex-1 flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#C2510A]">
              <span>Crop Zoom</span>
              <span className="font-mono tabular-nums text-[#111111]">{transform.zoom.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={transform.zoom}
              onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
              className="w-full accent-[#F36B14] cursor-pointer h-1.5"
              aria-label="Crop Zoom Level"
            />
          </div>

          <button
            type="button"
            onClick={() => handleZoomChange(transform.zoom + 0.15)}
            disabled={transform.zoom >= 3}
            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg !p-1.5 !min-h-[34px] !min-w-[34px]"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5 text-[#111111]" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-1.5 flex-wrap pt-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleRotate90}
              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg px-2.5 py-1.5 text-[11px] gap-1"
              title="Rotate 90 degrees clockwise"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#F36B14]" />
              <span>Rotate 90°</span>
            </button>

            <button
              type="button"
              onClick={() => setTransform((prev) => ({ ...prev, flipX: !prev.flipX }))}
              className={`admin-cmd-btn !rounded-lg px-2.5 py-1.5 text-[11px] gap-1 ${
                transform.flipX ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
              }`}
              title="Flip photo horizontally"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Flip</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTransform(DEFAULT_CROP_STATE)}
            className="admin-cmd-btn admin-cmd-btn-ghost !rounded-lg px-2.5 py-1.5 text-[11px] text-[#C2510A] gap-1"
            title="Reset crop, zoom, and rotation"
          >
            <RefreshCcw className="w-3 h-3" />
            <span>Reset Crop</span>
          </button>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs gap-1.5"
          >
            <X className="w-3.5 h-3.5 text-[#111111]" />
            <span>{cancelLabel}</span>
          </button>
        )}

        {onSecondaryAction && secondaryActionLabel && (
          <button
            type="button"
            onClick={onSecondaryAction}
            disabled={isApplying}
            className="admin-cmd-btn admin-cmd-btn-soft px-4 py-2 text-xs gap-1.5"
          >
            <span>{secondaryActionLabel}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleApply}
          disabled={isApplying}
          className="admin-cmd-btn admin-cmd-btn-primary flex-1 sm:flex-initial px-5 py-2.5 text-xs gap-1.5"
        >
          <Check className="w-4 h-4 text-white shrink-0" />
          <span>{isApplying ? 'Applying Crop...' : confirmLabel}</span>
        </button>
      </div>
    </div>
  );
};
