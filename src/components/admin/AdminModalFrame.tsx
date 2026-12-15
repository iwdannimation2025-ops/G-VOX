import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';

export type AdminModalDefaultSize =
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | '2xl'
  | '3xl'
  | '4xl'
  | '5xl'
  | 'full';

export type AdminModalSizePreset = 'compact' | 'standard' | 'wide' | 'full';
export type AdminModalHeaderTone = 'executive-dark' | 'orange' | 'porcelain';

export interface AdminModalFrameProps {
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerTone?: AdminModalHeaderTone;
  defaultSize?: AdminModalDefaultSize;
  zIndexClass?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  footerClassName?: string;
  customBodyLayout?: boolean;
  bodyClassName?: string;
  closeDisabled?: boolean;
  allowBackdropClose?: boolean;
  hideSizeControls?: boolean;
  id?: string;
  ariaLabelledBy?: string;
  printHiddenChrome?: boolean;
  mobileFullScreen?: boolean;
  children: React.ReactNode;
}

const DEFAULT_WIDTH_PX: Record<AdminModalDefaultSize, number> = {
  sm: 400,
  md: 468,
  lg: 548,
  xl: 620,
  '2xl': 720,
  '3xl': 840,
  '4xl': 960,
  '5xl': 1100,
  full: 1400,
};

const PRESET_WIDTH_CLASS: Record<AdminModalSizePreset, string> = {
  compact: 'max-w-[min(440px,calc(100vw-1rem))] sm:max-w-[min(440px,calc(100vw-2rem))]',
  standard: '',
  wide: 'max-w-[min(1060px,calc(100vw-1rem))] sm:max-w-[min(1060px,calc(100vw-2rem))]',
  full: 'w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)] max-w-none max-h-none',
};

const DEFAULT_SIZE_CLASS: Record<AdminModalDefaultSize, string> = {
  sm: 'max-w-[min(400px,calc(100vw-1rem))] sm:max-w-[min(400px,calc(100vw-2rem))]',
  md: 'max-w-[min(468px,calc(100vw-1rem))] sm:max-w-[min(468px,calc(100vw-2rem))]',
  lg: 'max-w-[min(548px,calc(100vw-1rem))] sm:max-w-[min(548px,calc(100vw-2rem))]',
  xl: 'max-w-[min(620px,calc(100vw-1rem))] sm:max-w-[min(620px,calc(100vw-2rem))]',
  '2xl': 'max-w-[min(720px,calc(100vw-1rem))] sm:max-w-[min(720px,calc(100vw-2rem))]',
  '3xl': 'max-w-[min(840px,calc(100vw-1rem))] sm:max-w-[min(840px,calc(100vw-2rem))]',
  '4xl': 'max-w-[min(960px,calc(100vw-1rem))] sm:max-w-[min(960px,calc(100vw-2rem))]',
  '5xl': 'max-w-[min(1100px,calc(100vw-1rem))] sm:max-w-[min(1100px,calc(100vw-2rem))]',
  full: 'w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)] max-w-none max-h-none',
};

export const AdminModalFrame: React.FC<AdminModalFrameProps> = ({
  onClose,
  title,
  subtitle,
  icon,
  headerTone = 'executive-dark',
  defaultSize = 'lg',
  zIndexClass = 'z-50',
  headerActions,
  footer,
  footerClassName = 'justify-end',
  customBodyLayout = false,
  bodyClassName = 'p-4 sm:p-6 space-y-4',
  closeDisabled = false,
  allowBackdropClose = false,
  hideSizeControls = false,
  id,
  ariaLabelledBy,
  printHiddenChrome = false,
  mobileFullScreen = false,
  children,
}) => {
  const initialPreset: AdminModalSizePreset =
    defaultSize === 'full' ? 'full' : 'standard';

  const [sizePreset, setSizePreset] = useState<AdminModalSizePreset>(initialPreset);
  const [customDimensions, setCustomDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isDraggingResize, setIsDraggingResize] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);

  // Lock background page scroll while modal is open
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Close on Escape unless locked
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabled) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, closeDisabled]);

  // Keep custom dragged dimensions strictly clamped inside the viewing screen on viewport resize
  useEffect(() => {
    const handleViewportResize = () => {
      setCustomDimensions((prev) => {
        if (!prev) return null;
        const maxW = Math.max(320, window.innerWidth - 24);
        const maxH = Math.max(260, window.innerHeight - 24);
        return {
          width: Math.min(prev.width, maxW),
          height: Math.min(prev.height, maxH),
        };
      });
    };
    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, []);

  const handleSelectPreset = (preset: AdminModalSizePreset) => {
    setCustomDimensions(null);
    setSizePreset(preset);
  };

  const handleToggleFullscreen = () => {
    setCustomDimensions(null);
    setSizePreset((prev) => (prev === 'full' ? 'standard' : 'full'));
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = dialogRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = rect.width;
    const startHeight = rect.height;

    setIsDraggingResize(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const maxW = Math.max(320, window.innerWidth - 24);
      const maxH = Math.max(260, window.innerHeight - 24);
      const nextWidth = Math.min(
        maxW,
        Math.max(320, Math.round(startWidth + (moveEvent.clientX - startX) * 2))
      );
      const nextHeight = Math.min(
        maxH,
        Math.max(260, Math.round(startHeight + (moveEvent.clientY - startY) * 2))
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

  const isDarkOrOrangeHeader =
    headerTone === 'executive-dark' || headerTone === 'orange';

  const headerClasses =
    headerTone === 'executive-dark'
      ? 'bg-[#111111] text-white border-b border-white/12'
      : headerTone === 'orange'
      ? 'bg-gradient-to-r from-[#F87A26] via-[#F36B14] to-[#D95A0B] text-white border-b border-[#B84905]'
      : 'bg-gradient-to-b from-[#FFFFFF] to-[#FFFBF7] text-[#111111] border-b border-[#F36B14]/20';

  const iconBoxClasses =
    headerTone === 'executive-dark'
      ? 'bg-[#F36B14] text-white border border-[#F87A26]/50 shadow-[0_4px_12px_-3px_rgba(243,107,20,0.5)]'
      : headerTone === 'orange'
      ? 'bg-white/18 text-white border border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
      : 'bg-[#FFF1E6] text-[#F36B14] border border-[#F36B14]/25';

  const subtitleClasses =
    headerTone === 'executive-dark'
      ? 'text-white/75'
      : headerTone === 'orange'
      ? 'text-white/90'
      : 'text-[#111111]/70';

  const widthClass = customDimensions
    ? ''
    : sizePreset === 'standard'
    ? DEFAULT_SIZE_CLASS[defaultSize]
    : PRESET_WIDTH_CLASS[sizePreset];

  const isFullscreen = !customDimensions && sizePreset === 'full';
  const showCompactPreset = DEFAULT_WIDTH_PX[defaultSize] > 460;

  return (
    <div
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onClick={() => {
        if (allowBackdropClose && !closeDisabled) {
          onClose();
        }
      }}
      className={`fixed inset-0 ${zIndexClass} bg-[#111111]/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-contain animate-in fade-in duration-150 ${
        printHiddenChrome ? 'print:static print:bg-white print:p-0 print:block print:overflow-visible' : ''
      }`}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        style={
          customDimensions
            ? {
                width: `${customDimensions.width}px`,
                height: `${customDimensions.height}px`,
              }
            : undefined
        }
        className={`relative bg-white ${
          mobileFullScreen
            ? 'rounded-none sm:rounded-2xl'
            : 'rounded-t-3xl sm:rounded-2xl'
        } border border-[#F36B14]/25 shadow-[0_28px_72px_-16px_rgba(17,17,17,0.52),0_12px_28px_-8px_rgba(243,107,20,0.24)] flex flex-col overflow-hidden text-[#111111] ${
          customDimensions
            ? 'max-w-[calc(100vw-0.5rem)] sm:max-w-[calc(100vw-2rem)] max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)]'
            : isFullscreen
            ? widthClass
            : mobileFullScreen
            ? `w-full h-[100dvh] max-h-[100dvh] sm:h-auto ${widthClass} sm:max-h-[calc(100dvh-2rem)]`
            : `w-full ${widthClass} max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)]`
        } ${isDraggingResize ? 'select-none transition-none' : 'transition-[width,max-width,height] duration-200 ease-out'} ${
          printHiddenChrome
            ? 'print:w-full print:max-w-none print:max-h-none print:h-auto print:border-none print:shadow-none print:rounded-none print:overflow-visible'
            : ''
        }`}
      >
        {/* Signature Top G-VOX Executive Crown Bar */}
        {headerTone !== 'orange' && (
          <div
            className={`h-[3px] w-full bg-gradient-to-r from-[#F36B14] via-[#F87A26] to-[#D95A0B] shrink-0 ${
              printHiddenChrome ? 'print:hidden' : ''
            }`}
            aria-hidden="true"
          />
        )}

        {/* Fixed Executive Modal Header */}
        <div
          className={`shrink-0 px-3.5 sm:px-5 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-4 ${headerClasses} ${
            printHiddenChrome ? 'print:hidden' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {icon && (
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBoxClasses}`}
              >
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <div
                id={ariaLabelledBy}
                className={`text-sm sm:text-base font-extrabold tracking-tight leading-snug truncate ${
                  isDarkOrOrangeHeader ? 'text-white' : 'text-[#111111]'
                }`}
              >
                {title}
              </div>
              {subtitle && (
                <div
                  className={`text-[11px] font-medium truncate mt-0.5 ${subtitleClasses}`}
                >
                  {subtitle}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {headerActions}

            {!hideSizeControls && (
              <>
                {/* Desktop / Tablet Segmented Size Switcher */}
                <div
                  className={`hidden md:inline-flex items-center gap-0.5 rounded-xl p-0.5 border ${
                    isDarkOrOrangeHeader
                      ? 'bg-white/12 border-white/22'
                      : 'bg-[#FFF1E6]/75 border-[#F36B14]/25'
                  }`}
                  role="group"
                  aria-label="Modal viewing size"
                >
                  {showCompactPreset && (
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('compact')}
                      title="Compact viewing width"
                      className={`admin-cmd-btn !rounded-lg !px-2 !py-1 text-[10px] font-extrabold ${
                        !customDimensions && sizePreset === 'compact'
                          ? isDarkOrOrangeHeader
                            ? 'bg-white text-[#111111] shadow-xs'
                            : 'admin-cmd-btn-primary'
                          : isDarkOrOrangeHeader
                          ? 'text-white/85 hover:text-white hover:bg-white/12 border-transparent shadow-none'
                          : 'admin-cmd-btn-ghost text-[#111111]'
                      }`}
                    >
                      S
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectPreset('standard')}
                    title="Standard viewing width"
                    className={`admin-cmd-btn !rounded-lg !px-2 !py-1 text-[10px] font-extrabold ${
                      !customDimensions && sizePreset === 'standard'
                        ? isDarkOrOrangeHeader
                          ? 'bg-white text-[#111111] shadow-xs'
                          : 'admin-cmd-btn-primary'
                        : isDarkOrOrangeHeader
                        ? 'text-white/85 hover:text-white hover:bg-white/12 border-transparent shadow-none'
                        : 'admin-cmd-btn-ghost text-[#111111]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPreset('wide')}
                    title="Wide viewing width"
                    className={`admin-cmd-btn !rounded-lg !px-2 !py-1 text-[10px] font-extrabold ${
                      !customDimensions && sizePreset === 'wide'
                        ? isDarkOrOrangeHeader
                          ? 'bg-white text-[#111111] shadow-xs'
                          : 'admin-cmd-btn-primary'
                        : isDarkOrOrangeHeader
                        ? 'text-white/85 hover:text-white hover:bg-white/12 border-transparent shadow-none'
                        : 'admin-cmd-btn-ghost text-[#111111]'
                    }`}
                  >
                    L
                  </button>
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
                  className={`admin-cmd-btn shrink-0 ${
                    isDarkOrOrangeHeader
                      ? 'admin-cmd-btn-header-glass !w-9 !h-9 !p-0'
                      : 'admin-cmd-btn-icon !w-9 !h-9 text-[#111111]'
                  }`}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              disabled={closeDisabled}
              title="Close modal"
              aria-label="Close modal"
              className={`admin-cmd-btn shrink-0 ${
                isDarkOrOrangeHeader
                  ? 'admin-cmd-btn-close-dark'
                  : 'admin-cmd-btn-close'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {customBodyLayout ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {children}
          </div>
        ) : (
          <div
            className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName} ${
              printHiddenChrome ? 'print:overflow-visible print:p-0' : ''
            }`}
          >
            {children}
          </div>
        )}

        {/* Optional Fixed Footer */}
        {footer && (
          <div
            className={`shrink-0 px-4 sm:px-6 py-3.5 pb-safe border-t border-[#F36B14]/15 bg-[#FFFBF7] flex items-center gap-2.5 flex-wrap ${footerClassName} ${
              printHiddenChrome ? 'print:hidden' : ''
            }`}
          >
            {footer}
          </div>
        )}

        {/* Desktop Interactive Bottom-Right Corner Resize Grip */}
        {!hideSizeControls && !isFullscreen && (
          <div
            onPointerDown={handleStartResize}
            title="Drag corner to resize modal to suit your screen"
            aria-hidden="true"
            className={`hidden sm:flex items-end justify-end absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize z-30 group p-1 ${
              printHiddenChrome ? 'print:hidden' : ''
            }`}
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
      </div>
    </div>
  );
};
