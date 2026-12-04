import React, { TableHTMLAttributes } from 'react';

export interface GlassTableProps extends TableHTMLAttributes<HTMLTableElement> {
  children: React.ReactNode;
  containerClassName?: string;
}

/**
 * Unified G-VOX Enterprise Data Table
 */
export const GlassTable: React.FC<GlassTableProps> = ({
  children,
  containerClassName = '',
  className = '',
  ...props
}) => {
  return (
    <div className={`overflow-hidden rounded-2xl bg-white border border-[#F36B14]/20 shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)] ${containerClassName}`}>
      <div className="overflow-x-auto">
        <table className={`w-full text-left border-collapse tabular-nums ${className}`} {...props}>
          {children}
        </table>
      </div>
    </div>
  );
};

export const GlassTableHead: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => {
  return (
    <thead className={`bg-[#F36B14] text-white ${className}`}>
      {children}
    </thead>
  );
};

export const GlassTableRow: React.FC<{ children: React.ReactNode; className?: string; onClick?: () => void }> = ({
  children,
  className = '',
  onClick,
}) => {
  return (
    <tr
      onClick={onClick}
      className={`border-b border-[#F36B14]/12 transition-colors duration-150 hover:bg-[#FFF1E6] ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {children}
    </tr>
  );
};

export default GlassTable;
