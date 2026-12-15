import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { HeroBanner } from '../../types';

export interface HeroBannerRenderContext {
  currentBanner: HeroBanner | null;
  activeIndex: number;
  totalBanners: number;
}

interface HeroBannerStageProps {
  banners: HeroBanner[];
  variant?: 'home' | 'results';
  pausedExternally?: boolean;
  forcedBannerId?: string | null;
  compactPreview?: boolean;
  className?: string;
  children: (ctx: HeroBannerRenderContext) => React.ReactNode;
}

const OVERLAY_CLASSES: Record<'soft' | 'medium' | 'rich', string> = {
  soft: 'bg-gradient-to-br from-[#111111]/62 via-[#B84905]/58 to-[#F36B14]/52',
  medium: 'bg-gradient-to-br from-[#111111]/74 via-[#B84905]/68 to-[#D95A0B]/62',
  rich: 'bg-gradient-to-br from-[#111111]/84 via-[#111111]/62 to-[#B84905]/74',
};

/**
 * Full-width edge-to-edge animated hero banner backdrop stage.
 * Shared across Homepage Hero, Live Results Hero, and Admin Dual-Hero Live Preview.
 */
export const HeroBannerStage: React.FC<HeroBannerStageProps> = React.memo(
  ({
    banners,
    variant = 'home',
    pausedExternally = false,
    forcedBannerId = null,
    compactPreview = false,
    className = '',
    children,
  }) => {
    const shouldReduceMotion = useReducedMotion();
    const [activeIndex, setActiveIndex] = useState(0);
    const [isHovered, setIsHovered] = useState(false);
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const safeBanners = useMemo(() => (Array.isArray(banners) ? banners : []), [banners]);

    // Sync index cleanly if forcedBannerId changes (used by Admin Live Preview) or list shrinks
    useEffect(() => {
      if (forcedBannerId) {
        const forcedIdx = safeBanners.findIndex((b) => b.id === forcedBannerId);
        if (forcedIdx >= 0) {
          setActiveIndex(forcedIdx);
          return;
        }
      }
      if (safeBanners.length === 0) {
        setActiveIndex(0);
      } else if (activeIndex >= safeBanners.length) {
        setActiveIndex(0);
      }
    }, [forcedBannerId, safeBanners, activeIndex]);

    const currentBanner =
      safeBanners.length > 0 ? safeBanners[activeIndex % safeBanners.length] : null;

    // Preload the next image silently so crossfades never flicker or stall
    useEffect(() => {
      if (safeBanners.length <= 1) return;
      const nextIdx = (activeIndex + 1) % safeBanners.length;
      const nextUrl = safeBanners[nextIdx]?.imageUrl;
      if (!nextUrl || failedUrls[nextUrl]) return;
      const img = new window.Image();
      img.src = nextUrl;
    }, [activeIndex, safeBanners, failedUrls]);

    // Calm automatic rotation using per-banner displayDurationSeconds
    useEffect(() => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      if (
        safeBanners.length <= 1 ||
        pausedExternally ||
        isHovered ||
        shouldReduceMotion ||
        Boolean(forcedBannerId)
      ) {
        return;
      }

      const durationMs = Math.min(
        60000,
        Math.max(3000, (currentBanner?.displayDurationSeconds || 6) * 1000)
      );

      timerRef.current = setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % safeBanners.length);
      }, durationMs);

      return () => {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      };
    }, [
      activeIndex,
      safeBanners.length,
      currentBanner?.displayDurationSeconds,
      pausedExternally,
      isHovered,
      shouldReduceMotion,
      forcedBannerId,
    ]);

    const handlePrev = () => {
      if (safeBanners.length <= 1) return;
      setActiveIndex((prev) => (prev - 1 + safeBanners.length) % safeBanners.length);
    };

    const handleNext = () => {
      if (safeBanners.length <= 1) return;
      setActiveIndex((prev) => (prev + 1) % safeBanners.length);
    };

    const overlayKey = currentBanner?.overlayStrength || 'medium';
    const overlayClass = OVERLAY_CLASSES[overlayKey] || OVERLAY_CLASSES.medium;
    const showImage = Boolean(currentBanner?.imageUrl && !failedUrls[currentBanner.imageUrl]);

    const heightClass = compactPreview
      ? variant === 'home'
        ? 'min-h-[340px]'
        : 'min-h-[240px]'
      : variant === 'home'
      ? 'min-h-[calc(100vh-4rem)]'
      : 'min-h-[360px]';

    const zoomDurationSec = Math.max(4, currentBanner?.displayDurationSeconds || 6);

    return (
      <section
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`relative w-full ${heightClass} flex items-center overflow-hidden bg-[#B84905] text-white ${className}`}
      >
        {/* Full-Width Edge-to-Edge Animated Photographic Backdrop */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none select-none">
          <AnimatePresence mode="sync">
            {showImage && currentBanner && (
              <motion.img
                key={`${currentBanner.id}-${currentBanner.imageUrl}`}
                src={currentBanner.imageUrl}
                alt=""
                onError={() => {
                  setFailedUrls((prev) => ({
                    ...prev,
                    [currentBanner.imageUrl]: true,
                  }));
                }}
                initial={
                  shouldReduceMotion
                    ? { opacity: 1, scale: 1 }
                    : { opacity: 0, scale: 1.07 }
                }
                animate={{
                  opacity: 1,
                  scale: 1,
                  transition: shouldReduceMotion
                    ? { duration: 0 }
                    : {
                        opacity: { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
                        scale: { duration: zoomDurationSec + 0.9, ease: 'easeOut' },
                      },
                }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        transition: { duration: 0.85, ease: 'easeInOut' },
                      }
                }
                className="absolute inset-0 w-full h-full object-cover object-center will-change-transform"
              />
            )}
          </AnimatePresence>

          {/* Warm G-VOX Brand Scrim Layer for Guaranteed High-Contrast Typography */}
          <div
            className={`absolute inset-0 transition-colors duration-700 ${
              showImage
                ? overlayClass
                : 'bg-gradient-to-br from-[#B84905] via-[#D95A0B] to-[#F36B14]'
            }`}
          />

          {/* Subtle Side Accent Vignette for Edge Depth */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#111111]/45 via-transparent to-[#111111]/20" />

          {/* Architectural Geometric Seal Watermark */}
          <svg
            className="absolute right-0 top-0 h-full w-auto opacity-[0.09]"
            viewBox="0 0 600 600"
            fill="none"
          >
            <circle cx="420" cy="300" r="240" stroke="#FFFFFF" strokeWidth="1" />
            <circle
              cx="420"
              cy="300"
              r="175"
              stroke="#FFF1E6"
              strokeWidth="1.2"
              strokeDasharray="6 8"
            />
            <circle cx="420" cy="300" r="110" stroke="#FFFFFF" strokeWidth="1" />
            <path d="M180 300 H600 M420 60 V540" stroke="#FFFFFF" strokeWidth="0.75" />
          </svg>
        </div>

        {/* Hero Foreground Content */}
        <div
          className={`relative z-10 w-full ${
            safeBanners.length > 1 && !compactPreview ? 'pb-12 sm:pb-14' : ''
          }`}
        >
          {children({
            currentBanner,
            activeIndex: safeBanners.length > 0 ? activeIndex % safeBanners.length : 0,
            totalBanners: safeBanners.length,
          })}
        </div>

        {/* Subtle Non-Intrusive Broadcast Slide Controls (Only when multiple active banners exist) */}
        {safeBanners.length > 1 && !compactPreview && (
          <div className="absolute bottom-3.5 sm:bottom-4 inset-x-0 z-20 pointer-events-none">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
              {/* Progress Indicator Dots / Bars */}
              <div
                className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#111111]/55 backdrop-blur-xs border border-white/15"
                role="tablist"
                aria-label="Hero banner slides"
              >
                {safeBanners.map((b, idx) => {
                  const isCurrent = idx === activeIndex % safeBanners.length;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`View banner ${idx + 1}${b.title ? `: ${b.title}` : ''}`}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                        isCurrent
                          ? 'w-7 bg-[#F36B14]'
                          : 'w-2.5 bg-white/50 hover:bg-white/85'
                      }`}
                    />
                  );
                })}
                <span className="ml-1.5 text-[10px] font-mono font-bold text-[#FFF1E6] tabular-nums">
                  {String((activeIndex % safeBanners.length) + 1).padStart(2, '0')} /{' '}
                  {String(safeBanners.length).padStart(2, '0')}
                </span>
              </div>

              {/* Prev / Next Broadcast Controls */}
              <div className="pointer-events-auto hidden sm:inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous hero banner"
                  className="w-8 h-8 rounded-lg bg-[#111111]/55 hover:bg-[#F36B14] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next hero banner"
                  className="w-8 h-8 rounded-lg bg-[#111111]/55 hover:bg-[#F36B14] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }
);
HeroBannerStage.displayName = 'HeroBannerStage';

interface BannerCtaButtonProps {
  label?: string;
  destination?: string;
  onOpenCastVote?: () => void;
  onOpenHowItWorks?: () => void;
  onNavigate?: (
    view:
      | 'dashboard'
      | 'voter'
      | 'staff'
      | 'admin'
      | 'results'
      | 'team_lead_portal'
      | 'delegate_register'
  ) => void;
  className?: string;
}

export const BannerCtaButton: React.FC<BannerCtaButtonProps> = ({
  label,
  destination,
  onOpenCastVote,
  onOpenHowItWorks,
  onNavigate,
  className = '',
}) => {
  const cleanLabel = label?.trim();
  const cleanDest = destination?.trim();
  if (!cleanLabel || !cleanDest) return null;

  const isExternal = /^https?:\/\//i.test(cleanDest);
  const baseClass =
    className ||
    'px-5 py-3.5 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white border border-white/40 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap transition-colors';

  if (isExternal) {
    return (
      <a
        href={cleanDest}
        target="_blank"
        rel="noopener noreferrer"
        className={baseClass}
      >
        <span>{cleanLabel}</span>
        <ExternalLink className="w-4 h-4 shrink-0" />
      </a>
    );
  }

  const handleInternalClick = () => {
    if (cleanDest === 'cast-vote') {
      onOpenCastVote?.();
    } else if (cleanDest === 'how-it-works') {
      onOpenHowItWorks?.();
    } else if (cleanDest === 'results') {
      onNavigate?.('results');
    } else if (cleanDest === 'dashboard') {
      onNavigate?.('dashboard');
    } else if (cleanDest === 'delegate-register') {
      onNavigate?.('delegate_register');
    } else if (cleanDest === 'team-lead-portal') {
      onNavigate?.('team_lead_portal');
    } else if (cleanDest.startsWith('/')) {
      window.location.assign(cleanDest);
    }
  };

  return (
    <button type="button" onClick={handleInternalClick} className={baseClass}>
      <span>{cleanLabel}</span>
      <ArrowRight className="w-4 h-4 shrink-0" />
    </button>
  );
};
