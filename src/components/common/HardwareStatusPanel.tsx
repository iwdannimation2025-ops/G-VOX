import React from 'react';
import {
  Camera,
  RefreshCw,
  Smartphone,
  Laptop,
  Usb,
  ChevronDown,
} from 'lucide-react';
import {
  DetectedCamera,
  CameraCategory,
} from '../../utils/hardwareDetection';

interface HardwareStatusPanelProps {
  cameraConnected: boolean;
  cameras?: DetectedCamera[];
  selectedCameraId?: string;
  onSelectCamera?: (deviceId: string) => void;
  cameraError?: string | null;
  onRefreshDevices?: () => void;
  isRefreshing?: boolean;
  compact?: boolean;
  className?: string;
}

export const HardwareStatusPanel: React.FC<HardwareStatusPanelProps> = ({
  cameraConnected,
  cameras = [],
  selectedCameraId,
  onSelectCamera,
  cameraError,
  onRefreshDevices,
  isRefreshing = false,
  compact = false,
  className = '',
}) => {
  const activeCamera = cameras.find((c) => c.deviceId === selectedCameraId) || cameras[0];

  const getCameraBadge = (cat?: CameraCategory) => {
    switch (cat) {
      case 'Android Phone Front Camera':
      case 'iPhone Front Camera':
      case 'Front Camera':
        return {
          bg: 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/35',
          icon: <Smartphone className="w-3 h-3 text-[#F36B14]" />,
          label: 'Front Camera',
        };
      case 'Android Phone Rear Camera':
      case 'iPhone Rear Camera':
      case 'Back / Rear Camera':
        return {
          bg: 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/35',
          icon: <Camera className="w-3 h-3 text-[#F36B14]" />,
          label: 'Rear Camera',
        };
      case 'Tablet Camera':
        return {
          bg: 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/35',
          icon: <Smartphone className="w-3 h-3 text-[#F36B14]" />,
          label: 'Tablet Camera',
        };
      case 'External USB Camera':
        return {
          bg: 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/35',
          icon: <Usb className="w-3 h-3 text-[#F36B14]" />,
          label: 'USB Camera',
        };
      case 'Laptop Webcam':
      case 'Desktop Webcam':
      case 'Built-in Webcam':
      default:
        return {
          bg: 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/35',
          icon: <Laptop className="w-3 h-3 text-[#F36B14]" />,
          label: 'Webcam',
        };
    }
  };

  const badge = getCameraBadge(activeCamera?.category);

  if (compact) {
    return (
      <div
        id="camera-hardware-status-compact"
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border ${
          cameraConnected
            ? 'bg-white text-[#111111] border-[#F36B14]/30 shadow-2xs'
            : 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/45 shadow-2xs'
        } ${className}`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            cameraConnected ? 'bg-[#F36B14]' : 'bg-[#111111]'
          }`}
        />
        <Camera className="w-3.5 h-3.5 text-[#F36B14]" />
        <span className="truncate max-w-[160px] font-semibold">
          {cameraConnected ? activeCamera?.label || 'Camera Active' : 'Camera Disconnected'}
        </span>
        {onRefreshDevices && (
          <button
            type="button"
            onClick={onRefreshDevices}
            disabled={isRefreshing}
            className="p-1 hover:bg-[#FFF1E6] rounded-lg transition cursor-pointer"
            title="Refresh Camera Devices"
          >
            <RefreshCw className={`w-3 h-3 text-[#F36B14] ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      id="camera-hardware-status-panel"
      className={`bg-white text-[#111111] rounded-2xl p-4 border border-[#F36B14]/25 shadow-[0_12px_28px_rgba(243,107,20,0.08)] text-xs ${className}`}
    >
      <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-xl bg-[#FFF1E6] text-[#F36B14]">
            <Camera className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-bold text-[#111111] text-xs">Voter Camera Hardware Status</h4>
            <p className="text-[10px] text-[#111111]/70">
              High-resolution live capture for voter ID cards
            </p>
          </div>
        </div>
        {onRefreshDevices && (
          <button
            type="button"
            onClick={onRefreshDevices}
            disabled={isRefreshing}
            className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] hover:bg-[#F36B14] hover:text-white text-[#111111] border border-[#F36B14]/25 transition flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Rescan</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between p-2 rounded-xl bg-[#FFF1E6]/50 border border-[#F36B14]/18 shadow-2xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                cameraConnected ? 'bg-[#F36B14]' : 'bg-[#111111]'
              }`}
            />
            <span className="font-medium text-[#111111]">Camera Device:</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-semibold border ${badge.bg}`}
            >
              {badge.icon}
              {badge.label}
            </span>
          </div>
        </div>

        {cameras.length > 1 && onSelectCamera && (
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-[#111111]/80">Active Camera:</label>
            <div className="relative">
              <select
                value={selectedCameraId || activeCamera?.deviceId}
                onChange={(e) => onSelectCamera(e.target.value)}
                className="w-full bg-white border border-[#F36B14]/30 rounded-xl px-2.5 py-1.5 text-xs text-[#111111] appearance-none pr-8 focus:outline-none focus:border-[#F36B14]"
              >
                {cameras.map((cam) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {cam.label} ({cam.category})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#F36B14] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        )}

        {cameraError && (
          <p className="text-[10px] text-[#111111] bg-[#FFF1E6] p-2 rounded-xl border border-[#F36B14] font-semibold">
            {cameraError}
          </p>
        )}
      </div>
    </div>
  );
};
