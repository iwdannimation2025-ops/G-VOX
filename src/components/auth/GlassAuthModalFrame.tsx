import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';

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
          className="fixed inset-0 z-50 bg-[#111111]/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-contain"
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
            className={`relative bg-white rounded-t-3xl sm:rounded-2xl border border-[#F36B14]/25 shadow-[0_28px_72px_-16px_rgba(17,17,17,0.52),0_12px_28px_-8px_rgba(243,107,20,0.24)] text-[#111111] flex flex-col overflow-hidden w-full max-w-full sm:max-w-[calc(100vw-2rem)] max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)] ${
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
            {/* Signature Top G-VOX Executive Crown Bar */}
            <div
              className="h-[3px] w-full bg-gradient-to-r from-[#F36B14] via-[#F87A26] to-[#D95A0B] shrink-0"
              aria-hidden="true"
            />

            {/* Fixed Executive-Dark Modal Title Bar */}
            <div className="shrink-0 px-3.5 sm:px-5 py-3 sm:py-3.5 bg-[#111111] text-white border-b border-white/12 flex items-center justify-between gap-2.5 sm:gap-4">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F36B14] text-white border border-[#F87A26]/50 shadow-[0_4px_12px_-3px_rgba(243,107,20,0.5)] flex items-center justify-center shrink-0"
                >
                  {badgeIcon}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#F36B14] truncate">
                    {eyebrow}
                  </p>
                  <h2
                    id={ariaLabelledBy}
                    className="text-sm sm:text-base font-extrabold tracking-tight leading-snug text-white truncate"
                  >
                    {title}
                  </h2>
                  {subtitle && (
                    <p
                      id={ariaDescribedBy}
                      className="text-[11px] font-medium text-white/75 truncate mt-0.5"
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Screen-Adaptive S / M / L Width Presets */}
                <div
                  className="hidden md:inline-flex items-center gap-0.5 rounded-xl p-0.5 border bg-white/12 border-white/22"
                  role="group"
                  aria-label="Modal viewing size"
                >
                  {(
                    [
                      { key: 'compact', label: 'S', title: 'Compact viewing width' },
                      { key: 'standard', label: 'M', title: 'Standard viewing width' },
                      { key: 'wide', label: 'L', title: 'Wide viewing width' },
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
                        className={`admin-cmd-btn !rounded-lg !px-2 !py-1 text-[10px] font-extrabold ${
                          isActive
                            ? 'bg-white text-[#111111] shadow-xs'
                            : 'text-white/85 hover:text-white hover:bg-white/12 border-transparent shadow-none'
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
                  className="admin-cmd-btn admin-cmd-btn-header-glass !w-9 !h-9 !p-0 shrink-0"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (!closeDisabled) onClose();
                  }}
                  disabled={closeDisabled}
                  title="Close modal"
                  aria-label={closeAriaLabel}
                  className="admin-cmd-btn admin-cmd-btn-close-dark shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Modal Body — Zero Clipping on Any Screen */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white px-5 sm:px-7 py-5 space-y-5">
              {children}
            </div>

            {/* Pinned Executive Footer */}
            {footer && (
              <div className="shrink-0 px-4 sm:px-6 py-3.5 pb-safe border-t border-[#F36B14]/15 bg-[#FFFBF7]">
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
                  className="w-3 h-3 text-[#F36B14]/45 group-hover:text-[#F36B14] transition-colors"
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
