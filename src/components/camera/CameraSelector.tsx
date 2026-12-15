import React from 'react';
import {
  Camera,
  Laptop,
  Monitor,
  Usb,
  Smartphone,
  Tablet,
  SwitchCamera,
  RefreshCw,
  ChevronDown,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import {
  DetectedCamera,
  CameraCategory,
  formatCameraDropdownLabel,
  detectPlatform,
} from '../../utils/hardwareDetection';

export interface CameraSelectorProps {
  cameras: DetectedCamera[];
  selectedCameraId: string;
  onSelectCamera: (deviceId: string) => void;
  onToggleFacingMode?: () => void;
  onRescan?: () => void;
  isScanning?: boolean;
  disabled?: boolean;
  compact?: boolean;
  showDetails?: boolean;
  showQuickButtons?: boolean;
  className?: string;
}

export const CameraSelector: React.FC<CameraSelectorProps> = ({
  cameras,
  selectedCameraId,
  onSelectCamera,
  onToggleFacingMode,
  onRescan,
  isScanning = false,
  disabled = false,
  compact = false,
  showDetails = true,
  showQuickButtons = true,
  className = '',
}) => {
  const activeCamera = cameras.find((c) => c.deviceId === selectedCameraId) || cameras[0];
  const platform = detectPlatform();
  const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Helper to render icon based on category
  const renderCategoryIcon = (category?: CameraCategory, className = 'w-4 h-4') => {
    switch (category) {
      case 'Android Phone Front Camera':
      case 'Android Phone Rear Camera':
      case 'iPhone Front Camera':
      case 'iPhone Rear Camera':
      case 'Front Camera':
      case 'Back / Rear Camera':
        return <Smartphone className={className} />;
      case 'Tablet Camera':
        return <Tablet className={className} />;
      case 'External USB Camera':
        return <Usb className={className} />;
      case 'Laptop Webcam':
        return <Laptop className={className} />;
      case 'Desktop Webcam':
        return <Monitor className={className} />;
      default:
        return <Camera className={className} />;
    }
  };

  const getCategoryBadgeColor = (category?: CameraCategory) => {
    switch (category) {
      case 'External USB Camera':
        return 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/30';
      case 'Android Phone Rear Camera':
      case 'iPhone Rear Camera':
      case 'Back / Rear Camera':
        return 'bg-[#F36B14] text-white border-[#F36B14]';
      case 'Android Phone Front Camera':
      case 'iPhone Front Camera':
      case 'Front Camera':
        return 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/30';
      case 'Tablet Camera':
        return 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/30';
      default:
        return 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/20';
    }
  };

  const hasMultipleCameras = cameras.length > 1;
  const canFlipFacing = Boolean(onToggleFacingMode) && (hasMultipleCameras || isMobile);

  // Find cameras by standard category for quick buttons
  const frontCam = cameras.find((c) => c.standardCategory === 'Front Camera' || c.isFront);
  const rearCam = cameras.find((c) => c.standardCategory === 'Rear Camera' || c.isRear);
  const usbCam = cameras.find((c) => c.standardCategory === 'External USB Camera' || c.isUsb);
  const builtInCam = cameras.find((c) => c.standardCategory === 'Built-in Webcam');

  if (compact) {
    return (
      <div className={`space-y-1.5 ${className}`}>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <select
              id="camera-selector-dropdown-compact"
              value={selectedCameraId || activeCamera?.deviceId || ''}
              onChange={(e) => onSelectCamera(e.target.value)}
              disabled={disabled || cameras.length === 0}
              className="w-full pl-8 pr-7 py-2 min-h-[44px] bg-white border border-[#F36B14]/25 rounded-lg text-xs font-semibold text-[#111111] appearance-none focus:outline-none focus:ring-2 focus:ring-[#F36B14] disabled:opacity-60 cursor-pointer shadow-2xs"
              aria-label="Select Video Camera"
            >
              {cameras.length === 0 ? (
                <option value="">No Camera Detected</option>
              ) : (
                cameras.map((cam) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {formatCameraDropdownLabel(cam)}
                  </option>
                ))
              )}
            </select>
            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#F36B14]">
              {renderCategoryIcon(activeCamera?.category, 'w-4 h-4 text-[#F36B14]')}
            </div>
            <ChevronDown className="w-4 h-4 text-[#F36B14] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {canFlipFacing && (
            <button
              type="button"
              onClick={onToggleFacingMode}
              disabled={disabled}
              className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg min-h-[44px] min-w-[44px] px-3 py-2 text-xs gap-1.5"
              title="Switch Camera"
              aria-label="Switch Camera"
            >
              <SwitchCamera className="w-4 h-4 text-white shrink-0" />
              <span className="hidden sm:inline">Switch Camera</span>
            </button>
          )}

          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              disabled={disabled || isScanning}
              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg min-h-[44px] min-w-[44px] p-2.5"
              title="Scan for newly connected cameras"
              aria-label="Rescan Cameras"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin text-[#F36B14]' : 'text-[#F36B14]'}`} />
            </button>
          )}
        </div>

        {/* Quick buttons for Mobile / Tablet / Desktop if requested */}
        {showQuickButtons && cameras.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            {frontCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(frontCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-2.5 py-1.5 text-[11px] gap-1.5 ${
                  selectedCameraId === frontCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Front Camera</span>
              </button>
            )}
            {rearCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(rearCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-2.5 py-1.5 text-[11px] gap-1.5 ${
                  selectedCameraId === rearCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Rear Camera</span>
              </button>
            )}
            {usbCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(usbCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-2.5 py-1.5 text-[11px] gap-1.5 ${
                  selectedCameraId === usbCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Usb className="w-3.5 h-3.5 shrink-0" />
                <span>External USB Camera</span>
              </button>
            )}
            {builtInCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(builtInCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-2.5 py-1.5 text-[11px] gap-1.5 ${
                  selectedCameraId === builtInCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Laptop className="w-3.5 h-3.5 shrink-0" />
                <span>Built-in Webcam</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      id="camera-selector-container"
      className={`bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl p-3 sm:p-3.5 space-y-2.5 shadow-2xs ${className}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#F36B14] text-white shadow-2xs">
            <Sliders className="w-3.5 h-3.5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[#111111]">Camera Device Selection</span>
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#F36B14] text-white tabular-nums">
                {cameras.length} {cameras.length === 1 ? 'Camera' : 'Cameras'}
              </span>
            </div>
            {showDetails && (
              <p className="text-[10px] text-[#111111]/75">
                Auto-detects Front, Rear, Built-in Webcam & External USB cameras
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {canFlipFacing && (
            <button
              type="button"
              onClick={onToggleFacingMode}
              disabled={disabled}
              className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg min-h-[40px] px-3 py-1.5 text-xs gap-1.5"
              title="Switch Front / Rear Camera"
              aria-label="Switch Camera"
            >
              <SwitchCamera className="w-4 h-4 text-white shrink-0" />
              <span>Switch Camera</span>
            </button>
          )}

          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              disabled={disabled || isScanning}
              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg min-h-[40px] px-3 py-1.5 text-xs gap-1.5"
              title="Rescan camera devices"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isScanning ? 'animate-spin text-[#F36B14]' : 'text-[#F36B14]'}`} />
              <span className="hidden sm:inline">Rescan</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Select Dropdown */}
      <div className="space-y-1.5">
        <div className="relative">
          <select
            id="camera-selector-dropdown-main"
            value={selectedCameraId || activeCamera?.deviceId || ''}
            onChange={(e) => onSelectCamera(e.target.value)}
            disabled={disabled || cameras.length === 0}
            className="w-full pl-9 pr-8 py-2.5 min-h-[44px] bg-white border border-[#F36B14]/25 rounded-lg text-xs font-semibold text-[#111111] appearance-none focus:outline-none focus:ring-2 focus:ring-[#F36B14] focus:border-[#F36B14] disabled:opacity-60 cursor-pointer shadow-2xs transition"
          >
            {cameras.length === 0 ? (
              <option value="">No Camera Device Detected</option>
            ) : (
              cameras.map((cam) => (
                <option key={cam.deviceId} value={cam.deviceId}>
                  {formatCameraDropdownLabel(cam)}
                </option>
              ))
            )}
          </select>
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-[#F36B14]">
            {renderCategoryIcon(activeCamera?.category, 'w-4 h-4 text-[#F36B14]')}
          </div>
          <ChevronDown className="w-4 h-4 text-[#F36B14] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Quick select buttons on touch / mobile */}
        {showQuickButtons && cameras.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            {frontCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(frontCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-3 py-1.5 text-xs gap-1.5 ${
                  selectedCameraId === frontCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Front Camera</span>
              </button>
            )}
            {rearCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(rearCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-3 py-1.5 text-xs gap-1.5 ${
                  selectedCameraId === rearCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Rear Camera</span>
              </button>
            )}
            {usbCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(usbCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-3 py-1.5 text-xs gap-1.5 ${
                  selectedCameraId === usbCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Usb className="w-3.5 h-3.5 shrink-0" />
                <span>External USB Camera</span>
              </button>
            )}
            {builtInCam && (
              <button
                type="button"
                onClick={() => onSelectCamera(builtInCam.deviceId)}
                className={`admin-cmd-btn !rounded-lg min-h-[38px] px-3 py-1.5 text-xs gap-1.5 ${
                  selectedCameraId === builtInCam.deviceId
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-surface'
                }`}
              >
                <Laptop className="w-3.5 h-3.5 shrink-0" />
                <span>Built-in Webcam</span>
              </button>
            )}
          </div>
        )}

        {/* Selected Camera Details Badge */}
        {activeCamera && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-[#F36B14]/20 rounded-lg text-[11px]">
            <div className="flex items-center gap-1.5 truncate">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span className="text-[#C2510A] font-medium">Active:</span>
              <span className="font-bold text-[#111111] truncate">{formatCameraDropdownLabel(activeCamera)}</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${getCategoryBadgeColor(
                activeCamera.category
              )}`}
            >
              {activeCamera.standardCategory}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

