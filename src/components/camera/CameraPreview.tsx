import React, { RefObject } from 'react';
import {
  Camera,
  FlipHorizontal,
  SwitchCamera,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  WifiOff,
  Video,
  VideoOff,
  Maximize2,
  RefreshCw,
  Smartphone,
  Upload,
  ShieldAlert,
} from 'lucide-react';
import { DetectedCamera } from '../../utils/hardwareDetection';

export interface CameraPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  activeCamera: DetectedCamera | null;
  selectedCameraName?: string;
  isInitializing?: boolean;
  cameraError?: string | null;
  errorInstructions?: string[];
  disconnectNotice?: string | null;
  isMirrored: boolean;
  onToggleMirror: () => void;
  onToggleFacingMode?: () => void;
  canToggleFacingMode?: boolean;
  resolution?: string;
  is720pReady?: boolean;
  showFacialGuide?: boolean;
  isShutterActive?: boolean;
  aspectRatio?: '4/3' | '16/9' | '3/4' | '1/1';
  maxHeight?: string;
  className?: string;
  onRetry?: () => void;
  onOpenPhoneCapture?: () => void;
  onSwitchToUpload?: () => void;
  onUseSyntheticFeed?: () => void;
}

export const CameraPreview: React.FC<CameraPreviewProps> = ({
  videoRef,
  activeCamera,
  selectedCameraName,
  isInitializing = false,
  cameraError = null,
  errorInstructions = [],
  disconnectNotice = null,
  isMirrored,
  onToggleMirror,
  onToggleFacingMode,
  canToggleFacingMode = false,
  resolution = '1280 x 720',
  is720pReady = true,
  showFacialGuide = true,
  isShutterActive = false,
  aspectRatio = '4/3',
  maxHeight = 'max-h-[380px]',
  className = '',
  onRetry,
  onOpenPhoneCapture,
  onSwitchToUpload,
  onUseSyntheticFeed,
}) => {
  const displayName = selectedCameraName || activeCamera?.label || 'Default Camera';

  const aspectClass =
    aspectRatio === '4/3'
      ? 'aspect-[4/3]'
      : aspectRatio === '3/4'
      ? 'aspect-[3/4]'
      : aspectRatio === '1/1'
      ? 'aspect-square'
      : 'aspect-video';

  return (
    <div
      id="camera-preview-stage"
      className={`relative w-full ${aspectClass} ${maxHeight} bg-[#111111] rounded-2xl overflow-hidden shadow-inner flex items-center justify-center border-2 border-[#F36B14] ${className}`}
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover transition-transform duration-200 ${
          isMirrored ? 'scale-x-[-1]' : ''
        }`}
      />

      {/* Shutter Flash Animation */}
      {isShutterActive && (
        <div className="absolute inset-0 bg-white animate-out fade-out duration-300 pointer-events-none z-30" />
      )}

      {/* Loading Overlay */}
      {isInitializing && (
        <div className="absolute inset-0 bg-[#111111]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20 text-white p-4">
          <div className="p-3 rounded-2xl bg-[#F36B14] border border-white/25 shadow-lg">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
          </div>
          <div className="text-center">
            <p className="text-sm font-bold text-white tracking-wide">Connecting Camera...</p>
            <p className="text-xs text-white/80 mt-0.5">Initializing WebRTC video stream</p>
          </div>
        </div>
      )}

      {/* Camera Disconnected or Switch Notice */}
      {disconnectNotice && (
        <div className="absolute top-12 left-4 right-4 bg-[#F36B14] border border-white/30 rounded-xl p-2.5 z-20 text-white text-xs flex items-center gap-2 shadow-lg animate-in fade-in slide-in-from-top-2">
          <AlertTriangle className="w-4 h-4 text-white shrink-0" />
          <span className="font-semibold">{disconnectNotice}</span>
        </div>
      )}

      {/* Camera Error State with Browser Permission Instructions & Upload Fallback */}
      {cameraError && !isInitializing && (
        <div className="absolute inset-0 bg-[#111111]/95 flex flex-col items-center justify-center p-4 sm:p-6 text-center z-20 space-y-3 overflow-y-auto">
          <div className="p-3 bg-[#F36B14]/20 border border-[#F36B14]/40 rounded-2xl shrink-0">
            <ShieldAlert className="w-7 h-7 text-[#F36B14]" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h4 className="text-sm font-bold text-white">Camera Connection Notice</h4>
            <p className="text-xs text-white/90 leading-relaxed">{cameraError}</p>
            {errorInstructions.length > 0 && (
              <ul className="text-left text-[11px] text-white/80 bg-white/8 border border-white/15 rounded-xl p-2.5 space-y-1 mt-2">
                {errorInstructions.map((step, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="text-[#F36B14] font-bold shrink-0">{i + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex items-center gap-2 pt-1 flex-wrap justify-center shrink-0">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Retry Camera Access</span>
              </button>
            )}
            {onSwitchToUpload && (
              <button
                type="button"
                onClick={onSwitchToUpload}
                className="admin-cmd-btn admin-cmd-btn-header-white px-3.5 py-2 text-xs gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>Upload Image Instead</span>
              </button>
            )}
            {onOpenPhoneCapture && (
              <button
                type="button"
                onClick={onOpenPhoneCapture}
                className="admin-cmd-btn admin-cmd-btn-header-glass px-3.5 py-2 text-xs gap-1.5"
              >
                <Smartphone className="w-3.5 h-3.5 text-white shrink-0" />
                <span>Use Phone</span>
              </button>
            )}
            {onUseSyntheticFeed && (
              <button
                type="button"
                onClick={onUseSyntheticFeed}
                className="admin-cmd-btn admin-cmd-btn-header-glass px-3 py-2 text-xs gap-1.5"
                title="Activate simulated test feed if no physical webcam is connected"
              >
                <Camera className="w-3.5 h-3.5 text-white shrink-0" />
                <span>Test Feed</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Prominent Selected Camera Name Overlay (Top Center) */}
      {!cameraError && (
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10 pointer-events-none">
          {/* Active Camera Badge & Name */}
          <div className="bg-black/80 backdrop-blur-md text-white text-[11px] font-bold px-3 py-1.5 rounded-xl border border-white/20 shadow-md flex items-center gap-2 max-w-[70%] sm:max-w-[60%] truncate pointer-events-auto">
            <span className="w-2 h-2 rounded-full bg-[#F36B14] shrink-0" />
            <span className="text-[#F36B14] uppercase text-[10px] tracking-wider font-extrabold shrink-0">
              Active:
            </span>
            <span className="truncate text-white" title={displayName}>
              {displayName}
            </span>
          </div>

          {/* Quick Overlay Controls (Mirror & Flip Facing) */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onToggleMirror}
              title={isMirrored ? 'Disable Mirroring' : 'Enable Mirroring'}
              className={`admin-cmd-btn !rounded-lg !p-1.5 shadow-sm ${
                isMirrored
                  ? 'admin-cmd-btn-primary'
                  : 'admin-cmd-btn-header-glass'
              }`}
              aria-label="Toggle Mirror Mode"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>

            {canToggleFacingMode && onToggleFacingMode && (
              <button
                type="button"
                onClick={onToggleFacingMode}
                title="Switch Front / Rear Camera"
                className="admin-cmd-btn admin-cmd-btn-header-glass !rounded-lg !p-1.5 shadow-sm"
                aria-label="Switch Front/Rear Camera"
              >
                <SwitchCamera className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Biometric Passport Facial Oval Guide */}
      {showFacialGuide && !cameraError && !isInitializing && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4 z-10">
          <div className="relative w-44 h-60 sm:w-52 sm:h-68 border-2 border-dashed border-[#F36B14] rounded-[50%] shadow-[0_0_0_9999px_rgba(17,17,17,0.4)] flex items-center justify-center">
            <div className="absolute top-3 text-[10px] font-bold text-white bg-black/80 px-3 py-0.5 rounded-lg border border-[#F36B14]/60 tracking-wider uppercase shadow-xs">
              Align Face Inside Oval
            </div>
            {/* Eye guideline */}
            <div className="w-24 border-t border-dashed border-white/50 absolute top-24" />
          </div>
        </div>
      )}

      {/* Bottom Technical Status Bar (Resolution, Live WebRTC status) */}
      {!cameraError && (
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 z-10 pointer-events-none">
          <div className="bg-black/80 backdrop-blur-md text-white text-[10px] font-mono tabular-nums px-2.5 py-1 rounded-lg border border-white/20 flex items-center gap-1.5 shadow-sm">
            <Video className="w-3 h-3 text-[#F36B14]" />
            <span>{resolution}</span>
            {is720pReady && (
              <span className="text-white font-bold bg-[#F36B14] px-1.5 py-0.5 rounded-md ml-1">
                720p HD
              </span>
            )}
          </div>

          <div className="bg-black/80 backdrop-blur-md text-white text-[10px] font-bold px-2.5 py-1 rounded-lg border border-white/20 flex items-center gap-1 shadow-sm">
            <CheckCircle2 className="w-3 h-3 text-[#F36B14]" />
            <span>WebRTC Active</span>
          </div>
        </div>
      )}
    </div>
  );
};
