import React from 'react';

interface GVoxLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const GVoxLogo: React.FC<GVoxLogoProps> = ({
  variant = 'dark',
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconBoxSize =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const wordmarkSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const taglineSize =
    size === 'sm' ? 'text-[8px]' : size === 'lg' ? 'text-[10px]' : 'text-[9px]';

  const isLight = variant === 'light';

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      {/* Stylized G-VOX Ballot Check & Voice Wave Emblem */}
      <div
        className={`${iconBoxSize} rounded-lg flex items-center justify-center shrink-0 ${
          isLight
            ? 'bg-white text-[#F36B14] border border-white'
            : 'bg-[#F36B14] text-white'
        }`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5"
          aria-hidden="true"
        >
          {/* Voice / Ballot Shield Frame */}
          <rect
            x="4"
            y="5"
            width="24"
            height="22"
            rx="4"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          {/* Stylized Checkmark & Voice Pulse */}
          <path
            d="M9.5 16.5L13.8 20.5L22.5 11.5"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Wordmark + Optional Tagline */}
      <div className="flex flex-col leading-none">
        <span
          className={`font-black tracking-tight whitespace-nowrap ${wordmarkSize} ${
            isLight ? 'text-white' : 'text-[#111111]'
          }`}
        >
          G-<span className={isLight ? 'text-[#FFF1E6]' : 'text-[#F36B14]'}>VOX</span>
        </span>
        {showTagline && (
          <span
            className={`font-bold uppercase tracking-[0.14em] whitespace-nowrap mt-0.5 ${taglineSize} ${
              isLight ? 'text-white/90' : 'text-[#111111]'
            }`}
          >
            EVERY VOICE. ONE FUTURE.
          </span>
        )}
      </div>
    </div>
  );
};

export default GVoxLogo;
