import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { GVoxLogo } from '../common/GVoxLogo';

type GlassModalSizePreset = 'compact' | 'standard' | 'wide' | 'full';

export interface GlassAuthModalFrameProps {
  isOpen: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  eyebrow: string;
  title: string;
  subtitle: string;
  badgeIcon: React.ReactNode;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  closeAriaLabel?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const PRESET_WIDTH_CLASSES: Record<Exclude<GlassModalSizePreset, 'full'>, string> = {
  compact:
    'w-full max-w-[min(410px,calc(100vw-1rem))] sm:max-w-[min(410px,calc(100vw-2rem))]',
  standard:
    'w-full max-w-[min(496px,calc(100vw-1rem))] sm:max-w-[min(496px,calc(100vw-2rem))]',
  wide:
    'w-full max-w-[min(660px,calc(100vw-1rem))] sm:max-w-[min(660px,calc(100vw-2rem))]',
};

export const GlassAuthModalFrame: React.FC<GlassAuthModalFrameProps> = ({
  isOpen,
  onClose,
  closeDisabled = false,
  eyebrow,
  title,
  subtitle,
  badgeIcon,
  ariaLabelledBy,
  ariaDescribedBy,
  closeAriaLabel = 'Close modal',
  footer,
  children,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);

  const [sizePreset, setSizePreset] = useState<GlassModalSizePreset>('standard');
  const [customDimensions, setCustomDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isDraggingResize, setIsDraggingResize] = useState(false);

  // Lock background scroll & reset size cleanly each time modal opens
  useEffect(() => {
    if (!isOpen) return;
    setSizePreset('standard');
    setCustomDimensions(null);
    setIsDraggingResize(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Clamp custom dimensions if viewport is resized
  useEffect(() => {
    if (!isOpen || !customDimensions) return;
    const handleWindowResize = () => {
      const maxW = Math.max(320, window.innerWidth - 24);
      const maxH = Math.max(300, window.innerHeight - 24);
      setCustomDimensions((prev) =>
        prev
          ? {
              width: Math.min(prev.width, maxW),
              height: Math.min(prev.height, maxH),
            }
          : null
      );
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [isOpen, customDimensions]);

  const handleSelectPreset = (preset: Exclude<GlassModalSizePreset, 'full'>) => {
    setCustomDimensions(null);
    setSizePreset(preset);
  };

  const handleToggleFullscreen = () => {
    setCustomDimensions(null);
    setSizePreset((prev) => (prev === 'full' ? 'standard' : 'full'));
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !cardRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = cardRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = rect.width;
    const startHeight = rect.height;

    setIsDraggingResize(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const maxW = Math.max(320, window.innerWidth - 24);
      const maxH = Math.max(300, window.innerHeight - 24);
      const nextWidth = Math.min(
        maxW,
        Math.max(320, Math.round(startWidth + (moveEvent.clientX - startX) * 2))
      );
      const nextHeight = Math.min(
        maxH,
        Math.max(300, Math.round(startHeight + (moveEvent.clientY - startY) * 2))
      );
      setCustomDimensions({ width: nextWidth, height: nextHeight });
    };

    const onPointerUp = () => {
      setIsDraggingResize(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const isFullscreen = !customDimensions && sizePreset === 'full';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !closeDisabled) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 bg-[#111111]/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
        >
          <motion.div
            ref={cardRef}
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.96, y: 18 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 14 }
            }
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            style={
              customDimensions
                ? {
                    width: `${customDimensions.width}px`,
                    height: `${customDimensions.height}px`,
                  }
                : undefined
            }
            className={`relative rounded-t-3xl sm:rounded-3xl bg-[#111111]/88 sm:bg-[#111111]/82 backdrop-blur-2xl border border-white/25 shadow-[0_32px_90px_-15px_rgba(17,17,17,0.88),0_0_55px_-20px_rgba(243,107,20,0.52)] text-white flex flex-col overflow-hidden w-full max-w-full sm:max-w-[calc(100vw-2rem)] max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)] ${
              customDimensions
                ? ''
                : isFullscreen
                ? 'sm:w-[calc(100vw-2rem)] h-[92dvh] sm:h-[calc(100dvh-2rem)]'
                : PRESET_WIDTH_CLASSES[sizePreset]
            } ${
              isDraggingResize
                ? 'select-none transition-none'
                : 'transition-[width,max-width,height] duration-200 ease-out'
            }`}
          >
            {/* Ambient Glass Specular Glows */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 rounded-full bg-[#F36B14]/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-20 w-48 h-48 rounded-full bg-[#FFF1E6]/10 blur-3xl"
            />

            {/* Luminous Animated G-VOX Top Accent Strip */}
            <div className="relative z-10 h-1 w-full bg-white/15 overflow-hidden shrink-0">
              <motion.div
                initial={shouldReduceMotion ? { scaleX: 1 } : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: 'left' }}
                className="h-full w-full bg-gradient-to-r from-[#D95A0B] via-[#F36B14] to-[#FFF1E6]/85"
              />
            </div>

            {/* Pinned Executive Glass Control Header */}
            <div className="relative z-10 shrink-0 px-4 sm:px-6 py-3 border-b border-white/12 bg-white/[0.04] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <GVoxLogo size="sm" variant="light" />
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-xl bg-[#F36B14]/25 border border-[#F36B14]/55 backdrop-blur-xs flex items-center justify-center shrink-0 shadow-[0_4px_14px_-4px_rgba(243,107,20,0.65)]"
                >
                  {badgeIcon}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Screen-Adaptive S / M / L Width Presets */}
                <div
                  className="hidden sm:inline-flex items-center gap-0.5 rounded-xl p-0.5 bg-white/10 border border-white/20"
                  role="group"
                  aria-label="Modal viewing size"
                >
                  {(
                    [
                      { key: 'compact', label: 'S', title: 'Compact width' },
                      { key: 'standard', label: 'M', title: 'Standard width' },
                      { key: 'wide', label: 'L', title: 'Wide width' },
                    ] as const
                  ).map((preset) => {
                    const isActive =
                      !customDimensions && sizePreset === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => handleSelectPreset(preset.key)}
                        title={preset.title}
                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[#F36B14] text-white shadow-xs'
                            : 'text-white/80 hover:text-white hover:bg-white/12'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Expand / Restore Full Viewing Screen Button */}
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title={
                    isFullscreen
                      ? 'Restore default modal size'
                      : 'Expand modal to fit viewing screen'
                  }
                  aria-label={
                    isFullscreen
                      ? 'Restore default modal size'
                      : 'Expand modal to fit viewing screen'
                  }
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white/85 hover:text-white flex items-center justify-center cursor-pointer transition-all"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (!closeDisabled) onClose();
                  }}
                  disabled={closeDisabled}
                  aria-label={closeAriaLabel}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-[#F36B14] border border-white/20 hover:border-[#F36B14] text-white/85 hover:text-white flex items-center justify-center cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Modal Body — Zero Clipping on Any Screen */}
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 space-y-5">
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F36B14]">
                  {eyebrow}
                </p>
                <h2
                  id={ariaLabelledBy}
                  className="text-2xl sm:text-[1.7rem] font-extrabold text-white tracking-tight leading-tight"
                >
                  {title}
                </h2>
                <p
                  id={ariaDescribedBy}
                  className="text-xs sm:text-sm text-[#FFF1E6]/80 leading-relaxed"
                >
                  {subtitle}
                </p>
              </div>

              {children}
            </div>

            {/* Pinned Glass Footer */}
            {footer && (
              <div className="relative z-10 shrink-0 px-5 sm:px-7 py-3 pb-safe bg-white/[0.04] border-t border-white/15">
                {footer}
              </div>
            )}

            {/* Desktop Interactive Bottom-Right Corner Resize Grip */}
            {!isFullscreen && (
              <div
                onPointerDown={handleStartResize}
                title="Drag corner to resize modal to suit your screen"
                aria-hidden="true"
                className="hidden sm:flex items-end justify-end absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize z-30 group p-1"
              >
                <svg
                  viewBox="0 0 12 12"
                  className="w-3 h-3 text-[#F36B14]/60 group-hover:text-[#F36B14] transition-colors"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                >
                  <path d="M10 3L3 10M10 7L7 10" />
                </svg>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
