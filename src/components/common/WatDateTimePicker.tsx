import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X, AlertCircle } from 'lucide-react';
import {
  ClockPeriod,
  Wat12hParts,
  formatWat12hTime,
  formatWatLongDate,
  getWatTodayDateString,
  utcIsoToWat12hParts,
  wat12hPartsToUtcIso,
  watInputToUtcIso,
  utcIsoToWatInput,
} from '../../utils/watTime';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_60 = Array.from({ length: 60 }, (_, idx) => idx);

export interface WatDateTimePickerProps {
  label?: string;
  required?: boolean;
  optionalHint?: string;
  value?: string | null;
  valueFormat?: 'iso' | 'watInput';
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  error?: string | null;
  helperText?: string;
  defaultHour12?: number;
  defaultMinute?: number;
  defaultPeriod?: ClockPeriod;
  className?: string;
  id?: string;
}

function parseDateYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export const WatDateTimePicker: React.FC<WatDateTimePickerProps> = ({
  label,
  required = false,
  optionalHint,
  value,
  valueFormat = 'iso',
  onChange,
  disabled = false,
  error,
  helperText,
  defaultHour12 = 8,
  defaultMinute = 0,
  defaultPeriod = 'AM',
  className = '',
  id,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Resolve incoming value to UTC ISO, then to Africa/Lagos 12-hour parts
  const resolvedIso = useMemo(() => {
    if (!value || !String(value).trim()) return '';
    if (valueFormat === 'watInput') {
      return watInputToUtcIso(value) || '';
    }
    const trimmed = String(value).trim();
    // Accept naive YYYY-MM-DDTHH:mm gracefully too
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
      return watInputToUtcIso(trimmed) || '';
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }, [value, valueFormat]);

  const parts: Wat12hParts | null = useMemo(
    () => (resolvedIso ? utcIsoToWat12hParts(resolvedIso) : null),
    [resolvedIso]
  );

  const todayWatYmd = useMemo(() => getWatTodayDateString(), []);
  const resolvedDefaultPeriod: ClockPeriod = defaultPeriod === 'PM' ? 'PM' : 'AM';
  const [pendingHour12, setPendingHour12] = useState<number | ''>('');
  const [pendingMinute, setPendingMinute] = useState<number | ''>('');
  const [pendingPeriod, setPendingPeriod] = useState<ClockPeriod | ''>('');

  useEffect(() => {
    if (!resolvedIso) {
      setPendingHour12('');
      setPendingMinute('');
      setPendingPeriod('');
    }
  }, [resolvedIso]);

  const displayHour12: number | '' = parts ? parts.hour12 : pendingHour12;
  const displayMinute: number | '' = parts ? parts.minute : pendingMinute;
  const displayPeriod: ClockPeriod | '' = parts ? parts.period : pendingPeriod;

  const activeParts: Wat12hParts = parts || {
    date: '',
    hour12: typeof pendingHour12 === 'number' ? pendingHour12 : defaultHour12,
    minute: typeof pendingMinute === 'number' ? pendingMinute : defaultMinute,
    period: pendingPeriod === 'AM' || pendingPeriod === 'PM' ? pendingPeriod : resolvedDefaultPeriod,
  };

  // Calendar view state (year, month 1..12)
  const initialCal = useMemo(() => {
    const parsed = parseDateYmd(parts?.date || todayWatYmd);
    return parsed
      ? { year: parsed.year, month: parsed.month }
      : { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
  }, [parts?.date, todayWatYmd]);

  const [viewYear, setViewYear] = useState<number>(initialCal.year);
  const [viewMonth, setViewMonth] = useState<number>(initialCal.month);

  useEffect(() => {
    if (parts?.date) {
      const parsed = parseDateYmd(parts.date);
      if (parsed) {
        setViewYear(parsed.year);
        setViewMonth(parsed.month);
      }
    }
  }, [parts?.date]);

  useEffect(() => {
    if (!calendarOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [calendarOpen]);

  const emitParts = (nextParts: Wat12hParts) => {
    if (!nextParts.date) {
      onChange('');
      return;
    }
    const iso = wat12hPartsToUtcIso(nextParts);
    if (!iso) return;
    if (valueFormat === 'watInput') {
      onChange(utcIsoToWatInput(iso));
    } else {
      onChange(iso);
    }
  };

  const handleSelectDate = (ymd: string) => {
    emitParts({
      date: ymd,
      hour12: typeof displayHour12 === 'number' ? displayHour12 : defaultHour12,
      minute: typeof displayMinute === 'number' ? displayMinute : defaultMinute,
      period:
        displayPeriod === 'AM' || displayPeriod === 'PM'
          ? displayPeriod
          : resolvedDefaultPeriod,
    });
    setCalendarOpen(false);
  };

  const handleHourChange = (rawVal: string) => {
    if (!rawVal) {
      setPendingHour12('');
      return;
    }
    const hour12 = Number(rawVal);
    setPendingHour12(hour12);
    if (!parts?.date) return;
    emitParts({
      date: parts.date,
      hour12,
      minute: parts.minute,
      period: parts.period,
    });
  };

  const handleMinuteChange = (rawVal: string) => {
    if (!rawVal) {
      setPendingMinute('');
      return;
    }
    const minute = Number(rawVal);
    setPendingMinute(minute);
    if (!parts?.date) return;
    emitParts({
      date: parts.date,
      hour12: parts.hour12,
      minute,
      period: parts.period,
    });
  };

  const handlePeriodChange = (period: ClockPeriod) => {
    setPendingPeriod(period);
    if (!parts?.date) return;
    emitParts({
      date: parts.date,
      hour12: parts.hour12,
      minute: parts.minute,
      period,
    });
  };

  const handleClear = () => {
    setCalendarOpen(false);
    setPendingHour12('');
    setPendingMinute('');
    setPendingPeriod('');
    onChange('');
  };

  // Calendar grid generation for (viewYear, viewMonth)
  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay(); // 0..6
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const cells: Array<{ day: number | null; ymd: string | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, ymd: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, ymd: `${viewYear}-${mm}-${dd}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const borderClasses = error
    ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15'
    : 'border-[#111111]/15 focus-within:border-[#F36B14]';

  const formattedPreview = resolvedIso
    ? `${formatWatLongDate(resolvedIso)} · ${formatWat12hTime(resolvedIso)}`
    : null;

  return (
    <div ref={containerRef} className={`space-y-1.5 relative ${className}`}>
      {label && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className="block text-xs font-bold text-[#111111] leading-snug"
          >
            <span>{label}</span>
            {required && <span className="text-[#F36B14] ml-0.5">*</span>}
            {optionalHint && (
              <span className="font-normal text-[#111111]/60 ml-1">({optionalHint})</span>
            )}
          </label>
          {!required && resolvedIso && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="text-[11px] font-bold text-[#C2510A] hover:text-[#F36B14] inline-flex items-center gap-0.5 cursor-pointer"
              title="Clear date and time"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      )}

      {/* Main Unified 12-Hour Date + Time Control */}
      <div
        className={`bg-white border ${borderClasses} rounded-xl p-1.5 transition ${
          disabled ? 'bg-[#FFF1E6]/35 opacity-70 cursor-not-allowed' : ''
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Calendar Date Trigger */}
          <button
            id={id}
            type="button"
            disabled={disabled}
            onClick={() => setCalendarOpen((o) => !o)}
            className={`flex-1 min-w-[148px] min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
              calendarOpen
                ? 'bg-[#FFF1E6] border-[#F36B14] text-[#111111]'
                : 'bg-[#FFF1E6]/35 border-[#F36B14]/20 hover:border-[#F36B14]/50 text-[#111111]'
            } disabled:cursor-not-allowed`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Calendar className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span
                className={`text-xs font-bold truncate tabular-nums ${
                  resolvedIso ? 'text-[#111111]' : 'text-[#111111]/45'
                }`}
              >
                {resolvedIso ? formatWatLongDate(resolvedIso) : 'Select date...'}
              </span>
            </span>
          </button>

          {/* Hour (1-12) : Minute (00-59) + AM/PM Segmented Toggle */}
          <div className="flex items-center gap-1 flex-wrap sm:flex-nowrap">
            <div className="flex items-center bg-[#FAFAFA] border border-[#111111]/12 rounded-lg px-1.5 min-h-[44px]">
              <Clock className="w-3.5 h-3.5 text-[#F36B14] mr-1 shrink-0 hidden sm:inline" />
              <select
                aria-label={`${label || 'Schedule'} Hour (1-12)`}
                disabled={disabled}
                value={displayHour12}
                onChange={(e) => handleHourChange(e.target.value)}
                className="bg-transparent text-xs font-extrabold text-[#111111] tabular-nums py-2 px-1 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
              >
                <option value="">--</option>
                {HOURS_12.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <span className="text-xs font-black text-[#111111]/50 px-0.5">:</span>
              <select
                aria-label={`${label || 'Schedule'} Minute (00-59)`}
                disabled={disabled}
                value={displayMinute}
                onChange={(e) => handleMinuteChange(e.target.value)}
                className="bg-transparent text-xs font-extrabold text-[#111111] tabular-nums py-2 px-1 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
              >
                <option value="">--</option>
                {MINUTES_60.map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </div>

            {/* AM / PM Explicit Buttons */}
            <div
              role="group"
              aria-label={`${label || 'Schedule'} AM or PM`}
              className="inline-flex rounded-lg border border-[#F36B14]/25 bg-[#FFF1E6]/40 p-0.5 min-h-[44px]"
            >
              {(['AM', 'PM'] as const).map((periodOpt) => {
                const isActive = displayPeriod === periodOpt;
                return (
                  <button
                    key={periodOpt}
                    type="button"
                    disabled={disabled}
                    onClick={() => handlePeriodChange(periodOpt)}
                    className={`min-w-[44px] px-2.5 rounded-md text-xs font-black tracking-wide transition cursor-pointer disabled:cursor-not-allowed ${
                      isActive
                        ? 'bg-[#F36B14] text-white shadow-xs'
                        : 'text-[#111111]/75 hover:bg-white'
                    }`}
                  >
                    {periodOpt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Popover */}
      {calendarOpen && !disabled && (
        <div
          className="absolute z-50 left-0 mt-1 w-full max-w-[310px] bg-white border border-[#F36B14]/30 rounded-2xl shadow-xl p-3.5 space-y-3"
          role="dialog"
          aria-label="Choose date"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={prevMonth}
              className="w-9 h-9 rounded-lg border border-[#111111]/12 hover:border-[#F36B14] hover:bg-[#FFF1E6] flex items-center justify-center text-[#111111] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Select month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-lg px-2 py-1 text-xs font-extrabold text-[#111111] focus:outline-none cursor-pointer"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="bg-[#FFF1E6]/50 border border-[#F36B14]/20 rounded-lg px-2 py-1 text-xs font-extrabold text-[#111111] tabular-nums focus:outline-none cursor-pointer"
              >
                {Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 2 + i).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={nextMonth}
              className="w-9 h-9 rounded-lg border border-[#111111]/12 hover:border-[#F36B14] hover:bg-[#FFF1E6] flex items-center justify-center text-[#111111] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_LABELS.map((wd) => (
              <span
                key={wd}
                className="text-[10px] font-extrabold uppercase text-[#111111]/50 py-1"
              >
                {wd}
              </span>
            ))}
            {calendarDays.map((cell, idx) => {
              if (!cell.day || !cell.ymd) {
                return <span key={`empty-${idx}`} className="h-9" />;
              }
              const isSelected = activeParts.date === cell.ymd;
              const isToday = todayWatYmd === cell.ymd;
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => handleSelectDate(cell.ymd!)}
                  className={`h-9 w-full rounded-lg text-xs font-bold tabular-nums transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#F36B14] text-white font-black'
                      : isToday
                      ? 'bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/45 font-extrabold'
                      : 'text-[#111111] hover:bg-[#FFF1E6]/70'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#111111]/10">
            <button
              type="button"
              onClick={() => handleSelectDate(todayWatYmd)}
              className="text-[11px] font-extrabold text-[#C2510A] hover:text-[#F36B14] px-2 py-1 rounded hover:bg-[#FFF1E6] cursor-pointer"
            >
              Today (WAT)
            </button>
            <button
              type="button"
              onClick={() => setCalendarOpen(false)}
              className="text-[11px] font-bold text-[#111111]/70 hover:text-[#111111] px-2.5 py-1 rounded border border-[#111111]/12 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Clear Formatted Full Date & Time Preview Beneath Every Field */}
      {error ? (
        <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : formattedPreview ? (
        <p className="text-[11px] font-semibold text-[#C2510A] flex items-center gap-1.5 tabular-nums">
          <Clock className="w-3 h-3 text-[#F36B14] shrink-0" />
          <span>{formattedPreview} (Africa/Lagos · WAT)</span>
        </p>
      ) : (
        <p className="text-[11px] text-[#111111]/55">
          {helperText || 'Time Zone: Africa/Lagos (WAT) · 12-hour AM/PM clock'}
        </p>
      )}
    </div>
  );
};
