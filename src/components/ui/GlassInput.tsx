import React, { InputHTMLAttributes, forwardRef } from 'react';

export interface GlassInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  error?: string;
  helperText?: string;
}

/**
 * Unified G-VOX Enterprise Form Input
 */
export const GlassInput = forwardRef<HTMLInputElement, GlassInputProps>(({
  label,
  leftIcon,
  rightIcon,
  error,
  helperText,
  className = '',
  id,
  ...props
}, ref) => {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="w-full space-y-1.5 text-left">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-bold text-[#111111] uppercase tracking-wider"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <div className="absolute left-3.5 z-10 text-[#F36B14] pointer-events-none flex items-center justify-center">
            {leftIcon}
          </div>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full bg-white text-[#111111] placeholder:text-[#111111]/45 text-sm font-medium rounded-xl border border-[#F36B14]/30 shadow-2xs focus:outline-none focus:border-[#F36B14] focus:ring-3 focus:ring-[#F36B14]/15 transition-all duration-150 py-2.5 ${
            leftIcon ? 'pl-10' : 'pl-3.5'
          } ${rightIcon ? 'pr-10' : 'pr-3.5'} ${
            error ? 'border-2 border-[#F36B14] bg-[#FFF1E6]' : ''
          } ${className}`}
          {...props}
        />
        {rightIcon && (
          <div className="absolute right-3 z-10 flex items-center justify-center">
            {rightIcon}
          </div>
        )}
      </div>
      {error ? (
        <p className="text-xs font-semibold text-[#C2510A]">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[11px] font-medium text-[#111111]/70">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});

GlassInput.displayName = 'GlassInput';
export default GlassInput;
