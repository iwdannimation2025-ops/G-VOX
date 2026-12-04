import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface GlassModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
}

/**
 * Unified G-VOX Enterprise Modal Dialog
 */
export const GlassModal: React.FC<GlassModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
  maxWidth = '2xl',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl',
  }[maxWidth];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      {/* Backdrop Overlay */}
      <div
        className="fixed inset-0 bg-[#111111]/55 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${maxWidthClasses} my-8 overflow-hidden rounded-2xl bg-white border border-[#F36B14]/25 shadow-[0_24px_54px_-14px_rgba(243,107,20,0.28)] text-[#111111]`}
      >
        {/* Top Brand Accent Bar */}
        <div className="h-1.5 w-full bg-[#F36B14]" />

        {/* Modal Header */}
        {(title || icon) && (
          <div className="flex items-start justify-between p-5 sm:p-6 pb-4 border-b border-[#F36B14]/15 bg-[#FFF1E6]/40">
            <div className="flex items-center gap-3.5 pr-6">
              {icon && (
                <div className="p-2.5 rounded-xl bg-[#FFF1E6] text-[#F36B14] border border-[#F36B14]/25 shrink-0">
                  {icon}
                </div>
              )}
              <div>
                {typeof title === 'string' ? (
                  <h3 className="text-lg sm:text-xl font-black text-[#111111] tracking-tight">
                    {title}
                  </h3>
                ) : (
                  title
                )}
                {subtitle && (
                  <p className="text-xs sm:text-sm font-medium text-[#111111]/75 mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="btn-input-icon p-2 rounded-xl text-[#111111] hover:text-[#F36B14] hover:bg-[#FFF1E6] transition-colors cursor-pointer border border-[#F36B14]/20"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-5 sm:p-6 max-h-[calc(85vh-130px)] overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
};

export default GlassModal;
