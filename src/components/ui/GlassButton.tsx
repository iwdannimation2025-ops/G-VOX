import React, { ButtonHTMLAttributes } from 'react';

export interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'orange' | 'glass' | 'white' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  children: React.ReactNode;
}

/**
 * Unified G-VOX Enterprise Button
 * - Colours: Primary Orange (#F36B14), Pure White (#FFFFFF), Light Orange (#FFF1E6), Black Text (#111111)
 */
export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...props
}) => {
  const sizeClasses = {
    sm: 'px-3.5 py-2 text-xs gap-1.5 min-h-[36px]',
    md: 'px-5 py-2.5 text-sm gap-2 min-h-[42px]',
    lg: 'px-6 py-3 text-sm sm:text-base gap-2.5 min-h-[48px]',
  }[size];

  const variantClasses =
    variant === 'white' || variant === 'secondary' || variant === 'glass'
      ? 'ivote-btn-surface text-[#111111]'
      : 'ivote-btn-primary text-white';

  return (
    <button
      disabled={disabled}
      data-variant={variant}
      className={`ivote-btn relative inline-flex items-center justify-center font-bold rounded-xl transition-all duration-150 cursor-pointer select-none whitespace-nowrap ${variantClasses} ${sizeClasses} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2 font-bold tracking-tight">
        {children}
      </span>
    </button>
  );
};

export const BrandButton = GlassButton;
export const Button = GlassButton;
export default GlassButton;
