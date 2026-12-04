import React, { SelectHTMLAttributes, forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';

export interface GlassDropdownProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  leftIcon?: React.ReactNode;
  error?: string;
  helperText?: string;
  options?: Array<{ value: string; label: string; disabled?: boolean }>;
  children?: React.ReactNode;
}

/**
 * Unified G-VOX Enterprise Dropdown Select
 */
export const GlassDropdown = forwardRef<HTMLSelectElement, GlassDropdownProps>(({
  label,
  leftIcon,
  error,
  helperText,
  options,
  children,
  className = '',
  id,
  ...props
}, ref) => {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="w-full space-y-1.5 text-left">
      {label && (
        <label
          htmlFor={selectId}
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
        <select
          ref={ref}
          id={selectId}
          className={`appearance-none w-full bg-white text-[#111111] text-sm font-medium rounded-xl border border-[#F36B14]/30 shadow-2xs focus:outline-none focus:border-[#F36B14] focus:ring-3 focus:ring-[#F36B14]/15 transition-all duration-150 py-2.5 pr-10 ${
            leftIcon ? 'pl-10' : 'pl-3.5'
          } ${
            error ? 'border-2 border-[#F36B14] bg-[#FFF1E6]' : ''
          } cursor-pointer ${className}`}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled} className="text-[#111111] bg-white font-medium py-1">
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <div className="absolute right-3.5 z-10 text-[#F36B14] pointer-events-none flex items-center justify-center">
          <ChevronDown className="w-4 h-4" />
        </div>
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

GlassDropdown.displayName = 'GlassDropdown';
export default GlassDropdown;
