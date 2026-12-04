import React, { HTMLAttributes } from 'react';

export interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  interactive?: boolean;
  glossy?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
}

/**
 * Unified G-VOX Enterprise Surface Card
 */
export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  interactive = false,
  glossy = false,
  padding = 'md',
  className = '',
  ...props
}) => {
  const paddingClasses = {
    none: 'p-0',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
    xl: 'p-8 sm:p-10',
  }[padding];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-white border border-[#F36B14]/20 shadow-[0_6px_22px_-8px_rgba(243,107,20,0.10)] transition-all duration-200 ${
        interactive ? 'hover:-translate-y-0.5 hover:border-[#F36B14]/45 hover:shadow-[0_12px_28px_-8px_rgba(243,107,20,0.18)] cursor-pointer' : ''
      } ${paddingClasses} ${className}`}
      {...props}
    >
      {glossy && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 bg-[#FFF1E6] rounded-full blur-2xl"
        />
      )}
      <div className="relative z-10 w-full">
        {children}
      </div>
    </div>
  );
};

export default GlassCard;
