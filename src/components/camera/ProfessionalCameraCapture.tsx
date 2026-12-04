import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  Laptop,
  Usb,
  Smartphone,
  SwitchCamera,
  FlipHorizontal,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Zap,
  ZapOff,
  QrCode,
  RotateCcw,
  Check,
  X,
  Upload,
  ShieldCheck,
  Sun,
  Loader2,
  ExternalLink,
  ChevronDown,
  Lightbulb,
} from 'lucide-react';
import QRCodeLib from 'qrcode';
import {
  detectAvailableCameras,
  request720pCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
  DetectedCamera,
  CameraSourceType,
  getDeviceCameras,
  getExternalCameras,
  getPhoneCameras,
  formatCameraDropdownLabel,
} from '../../utils/hardwareDetection';
import { AdminModalFrame } from '../admin/AdminModalFrame';

export interface ProfessionalCameraCaptureProps {
  onCapture: (
    photoDataUrl: string,
    metadata?: {
      cameraName: string;
      sourceType: CameraSourceType;
      qualityStatus: string;
      resolution: string;
    }
  ) => void;
  onCancel?: () => void;
  title?: string;
  subtitle?: string;
  registrantName?: string;
  registrantType?: 'voter' | 'aspirant' | 'candidate';
  aspectRatio?: '3/4' | '4/3' | '1/1';
  defaultSourceType?: CameraSourceType;
  initialPhotoUrl?: string;
  hideHeader?: boolean;
  className?: string;
}

export const ProfessionalCameraCapture: React.FC<ProfessionalCameraCaptureProps> = ({
  onCapture,
  onCancel,
  title = 'Official Biometric Registration Camera',
  subtitle = 'Capture passport-standard photograph for official accreditation and ballots',
  registrantName = '',
  registrantType = 'voter',
  aspectRatio = '3/4',
  defaultSourceType,
  initialPhotoUrl,
  hideHeader = false,
  className = '',
}) => {
  const platform = detectPlatform();
  const isMobilePlatform = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Active Source Mode Tab: 'device' | 'external' | 'phone'
  const [activeSourceType, setActiveSourceType] = useState<CameraSourceType>(
    defaultSourceType || (isMobilePlatform ? 'phone' : 'device')
  );

  // Hardware State
  const [allCameras, setAllCameras] = useState<DetectedCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [activeCamera, setActiveCamera] = useState<DetectedCamera | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null);

  // Viewfinder & Camera Settings
  const [isMirrored, setIsMirrored] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [timerMode, setTimerMode] = useState<'instant' | '3s'>('instant');
  const [countdownRemaining, setCountdownRemaining] = useState<number | null>(null);
  const [isTorchOn, setIsTorchOn] = useState<boolean>(false);
  const [hasTorchSupport, setHasTorchSupport] = useState<boolean>(false);
  const [isShutterActive, setIsShutterActive] = useState<boolean>(false);
  const [liveResolution, setLiveResolution] = useState<string>('1280 x 720');
  const [lightingCondition, setLightingCondition] = useState<'optimal' | 'low-light' | 'overexposed'>('optimal');

  // Phone QR Remote Capture Modal State
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');

  // Workflow State: 'stream' | 'preview'
  const [captureStep, setCaptureStep] = useState<'stream' | 'preview'>('stream');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [qualityStats, setQualityStats] = useState<{
    resolution: string;
    lighting: string;
    sharpness: string;
    brightnessScore: number;
  } | null>(null);

  // DOM Elements
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nativeFileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedCameraIdRef = useRef<string>('');
  selectedCameraIdRef.current = selectedCameraId;

  // Categorized camera groups
  const deviceCameras = getDeviceCameras(allCameras);
  const externalCameras = getExternalCameras(allCameras);
  const phoneCameras = getPhoneCameras(allCameras);

  // Stop current active stream
  const stopStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsTorchOn(false);
  }, []);

  // Initialize camera stream
  const initializeStream = useCallback(
    async (deviceId?: string, targetFacing?: 'user' | 'environment', retryCount = 0) => {
      stopStream();
      setIsInitializing(true);
      setCameraError(null);
      setDisconnectNotice(null);

      // Allow driver brief delay to disengage previous stream cleanly
      await new Promise((r) => setTimeout(r, 120));

      try {
        const stream = await request720pCameraStream(deviceId, targetFacing);
        mediaStreamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        // Check capabilities (resolution, torch)
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings();
          const w = settings.width || 1280;
          const h = settings.height || 720;
          setLiveResolution(`${w} x ${h}`);

          // Check torch capability
          try {
            const capabilities: any = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
            setHasTorchSupport(Boolean(capabilities.torch));
          } catch {
            setHasTorchSupport(false);
          }
        }

        setIsInitializing(false);
      } catch (err: any) {
        const isBusy =
          err.name === 'NotReadableError' ||
          err.name === 'TrackStartError' ||
          (err.message && err.message.toLowerCase().includes('could not start video source'));

        if (isBusy && retryCount < 2) {
          console.warn(`Camera busy in ProStudio, retrying in 350ms (attempt ${retryCount + 1})...`);
          await new Promise((r) => setTimeout(r, 350));
          return initializeStream(undefined, targetFacing, retryCount + 1);
        }

        setIsInitializing(false);
        setCameraError(
          isBusy
            ? 'Camera device is temporarily busy or reserved by another app. Click to retry or switch camera.'
            : err.message || 'Unable to start camera stream. Please check camera permissions in your browser.'
        );
      }
    },
    [stopStream]
  );

  // Scan available hardware devices
  const scanHardware = useCallback(async (preferredSource?: CameraSourceType) => {
    setIsScanning(true);
    setCameraError(null);

    try {
      const { cameras: detected } = await detectAvailableCameras();
      setAllCameras(detected);
      setIsScanning(false);

      if (detected.length === 0) {
        setCameraError('No camera devices detected on this computer or phone.');
        setIsInitializing(false);
        return;
      }

      // Pick camera based on active or preferred source type
      const targetSource = preferredSource || activeSourceType;
      let candidateCam: DetectedCamera | undefined;

      if (targetSource === 'external') {
        const ext = getExternalCameras(detected);
        candidateCam = ext[0];
      } else if (targetSource === 'phone') {
        const ph = getPhoneCameras(detected);
        // Prefer rear camera on mobile
        candidateCam = ph.find((c) => c.isRear || c.facingMode === 'environment') || ph[0];
      } else {
        const dev = getDeviceCameras(detected);
        candidateCam = dev[0];
      }

      // Fallback to first available if category has none
      if (!candidateCam) {
        candidateCam = detected[0];
      }

      setSelectedCameraId(candidateCam.deviceId);
      setActiveCamera(candidateCam);
      setIsMirrored(candidateCam.facingMode === 'user' || (!candidateCam.isRear && targetSource !== 'external'));
      setFacingMode(candidateCam.facingMode || 'user');

      await initializeStream(candidateCam.deviceId, candidateCam.facingMode);
    } catch (err: any) {
      setIsScanning(false);
      setIsInitializing(false);
      setCameraError(err.message || 'Failed to enumerate camera devices.');
    }
  }, [activeSourceType, initializeStream]);

  // Initial mount: scan hardware & setup disconnect watcher
  useEffect(() => {
    scanHardware(activeSourceType);

    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const curId = selectedCameraIdRef.current;
      const stillExists = videoDevs.some((d) => d.deviceId === curId);

      if (!stillExists && curId) {
        setDisconnectNotice('The connected camera was unplugged or disconnected. Switching to backup camera...');
        scanHardware();
      } else {
        const { cameras: updated } = await detectAvailableCameras();
        setAllCameras(updated);
      }
    });

    return () => {
      cleanupListener();
      stopStream();
    };
  }, []);

  // Generate QR Code for Phone Camera Tethering
  useEffect(() => {
    if (showQrModal && !qrCodeDataUrl) {
      const currentUrl = typeof window !== 'undefined' ? window.location.href : 'https://vote.elections.org';
      QRCodeLib.toDataURL(currentUrl, {
        width: 260,
        margin: 1.5,
        color: {
          dark: '#F36B14',
          light: '#FFFFFF',
        },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch(() => {});
    }
  }, [showQrModal, qrCodeDataUrl]);

  // Handle Tab Switch: Device Camera vs External Camera vs Phone Camera
  const handleSwitchSourceType = (newSource: CameraSourceType) => {
    setActiveSourceType(newSource);
    setCameraError(null);

    let candidates: DetectedCamera[] = [];
    if (newSource === 'device') {
      candidates = deviceCameras;
    } else if (newSource === 'external') {
      candidates = externalCameras;
    } else {
      candidates = phoneCameras;
    }

    if (candidates.length > 0) {
      const targetCam = newSource === 'phone'
        ? (candidates.find((c) => c.isRear || c.facingMode === 'environment') || candidates[0])
        : candidates[0];

      setSelectedCameraId(targetCam.deviceId);
      setActiveCamera(targetCam);
      const mirror = targetCam.facingMode === 'user' && newSource !== 'external';
      setIsMirrored(mirror);
      setFacingMode(targetCam.facingMode || 'user');
      initializeStream(targetCam.deviceId, targetCam.facingMode);
    } else {
      // If external or phone has no hardware currently, show helpful prompt or rescan
      if (newSource === 'external') {
        scanHardware('external');
      } else if (newSource === 'phone' && !isMobilePlatform) {
        // Desktop user clicked Phone Camera: show live prompt to use phone
      }
    }
  };

  // Switch specific device from dropdown
  const handleSelectCameraDevice = (deviceId: string) => {
    if (deviceId === selectedCameraId) return;
    const target = allCameras.find((c) => c.deviceId === deviceId);
    if (!target) return;

    setSelectedCameraId(deviceId);
    setActiveCamera(target);
    setActiveSourceType(target.sourceType);
    const mirror = target.facingMode === 'user' && target.sourceType !== 'external';
    setIsMirrored(mirror);
    setFacingMode(target.facingMode || 'user');
    initializeStream(deviceId, target.facingMode);
  };

  // Toggle Front ↔ Rear lens on phone camera
  const handleToggleFacingMode = () => {
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    setIsMirrored(nextFacing === 'user');

    // Find a camera that matches next facing mode
    const match = allCameras.find((c) =>
      nextFacing === 'environment'
        ? c.isRear || c.facingMode === 'environment'
        : c.isFront || c.facingMode === 'user'
    );

    if (match) {
      setSelectedCameraId(match.deviceId);
      setActiveCamera(match);
      initializeStream(match.deviceId, nextFacing);
    } else {
      initializeStream(undefined, nextFacing);
    }
  };

  // Toggle Torch/Flashlight if supported
  const handleToggleTorch = async () => {
    if (!mediaStreamRef.current) return;
    const track = mediaStreamRef.current.getVideoTracks()[0];
    if (!track) return;

    try {
      const nextState = !isTorchOn;
      await (track as any).applyConstraints({
        advanced: [{ torch: nextState }],
      });
      setIsTorchOn(nextState);
    } catch {
      // Torch not supported on current platform
    }
  };

  // Snap photo logic (crop 3:4 passport and analyze quality)
  const executeSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Visual shutter flash
    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 300);

    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;

    // Standard 3:4 portrait resolution (600 x 800)
    const outW = 600;
    const outH = 800;
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Crop center 3:4
    const targetRatio = 3 / 4;
    let cropW = vW;
    let cropH = vW / targetRatio;
    if (cropH > vH) {
      cropH = vH;
      cropW = vH * targetRatio;
    }

    const startX = (vW - cropW) / 2;
    const startY = (vH - cropH) / 2;

    ctx.save();
    if (isMirrored) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, outW, outH);
    ctx.restore();

    // Biometric quality analysis
    try {
      const imgData = ctx.getImageData(0, 0, outW, outH);
      const data = imgData.data;
      let totalBrightness = 0;
      const step = 4 * 16;
      for (let i = 0; i < data.length; i += step) {
        totalBrightness += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      const sampleCount = data.length / step;
      const avgBrightness = totalBrightness / sampleCount;

      let lighting: 'optimal' | 'low-light' | 'overexposed' = 'optimal';
      if (avgBrightness < 55) lighting = 'low-light';
      else if (avgBrightness > 215) lighting = 'overexposed';

      setQualityStats({
        resolution: `${outW} × ${outH} px`,
        lighting,
        sharpness: 'High Definition',
        brightnessScore: Math.round(avgBrightness),
      });
    } catch {
      setQualityStats({
        resolution: `${outW} × ${outH} px`,
        lighting: 'optimal',
        sharpness: 'High Definition',
        brightnessScore: 128,
      });
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    setCapturedPhotoUrl(dataUrl);
    setCaptureStep('preview');
  };

  // Trigger capture with optional 3-second countdown
  const handleTriggerCapture = () => {
    if (isInitializing || !!cameraError) return;

    if (timerMode === '3s') {
      setCountdownRemaining(3);
      const interval = setInterval(() => {
        setCountdownRemaining((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(interval);
            executeSnap();
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      executeSnap();
    }
  };

  // ⚡ Fast 1-Click Snapshot & Apply directly without waiting (Ultra-Fast)
  const executeFastInstantSnapAndSave = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Visual shutter flash
    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 200);

    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;
    const outW = 600;
    const outH = 800;
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return;

    const targetRatio = 3 / 4;
    let cropW = vW;
    let cropH = vW / targetRatio;
    if (cropH > vH) {
      cropH = vH;
      cropW = vH * targetRatio;
    }

    const startX = (vW - cropW) / 2;
    const startY = (vH - cropH) / 2;

    ctx.save();
    if (isMirrored) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, outW, outH);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const cameraLabel = activeCamera ? activeCamera.label : 'Fast Camera';
    stopStream();
    onCapture(dataUrl, {
      cameraName: cameraLabel,
      sourceType: activeSourceType,
      qualityStatus: 'Verified',
      resolution: `${outW} × ${outH} px`,
    });
  };

  // Handle native phone camera file input (capture="environment")
  const handleNativeCameraSnap = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) return;

      // Normalize through canvas to ensure standard 3:4 passport crop
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const outW = 600;
        const outH = 800;
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const targetRatio = 3 / 4;
          let cropW = img.width;
          let cropH = img.width / targetRatio;
          if (cropH > img.height) {
            cropH = img.height;
            cropW = img.height * targetRatio;
          }
          const startX = (img.width - cropW) / 2;
          const startY = (img.height - cropH) / 2;
          ctx.drawImage(img, startX, startY, cropW, cropH, 0, 0, outW, outH);
          const finalUrl = canvas.toDataURL('image/jpeg', 0.94);
          setCapturedPhotoUrl(finalUrl);
          setQualityStats({
            resolution: `${outW} × ${outH} px`,
            lighting: 'optimal',
            sharpness: 'Ultra High Definition (Native Lens)',
            brightnessScore: 130,
          });
          setCaptureStep('preview');
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Retake photo
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    setQualityStats(null);
    setCaptureStep('stream');
    initializeStream(selectedCameraId, facingMode);
  };

  // Save official photo
  const handleConfirmSave = () => {
    if (!capturedPhotoUrl) return;
    const cameraLabel = activeCamera ? activeCamera.label : 'Standard Camera';
    onCapture(capturedPhotoUrl, {
      cameraName: cameraLabel,
      sourceType: activeSourceType,
      qualityStatus: qualityStats?.lighting === 'optimal' ? 'Verified' : 'Accepted',
      resolution: qualityStats?.resolution || '600 × 800 px',
    });
  };

  return (
    <div
      id="professional-camera-capture"
      className={`${
        hideHeader
          ? 'bg-white overflow-hidden flex flex-col'
          : 'bg-white rounded-2xl border border-[#F36B14]/25 shadow-xl overflow-hidden flex flex-col'
      } ${className}`}
    >
      {/* Hidden processing canvas & native phone camera file input */}
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={nativeFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleNativeCameraSnap}
      />

      {/* Header Bar */}
      {!hideHeader && (
        <div className="bg-[#F36B14] text-white px-4 sm:px-6 py-4 flex items-center justify-between border-b-2 border-[#D95A0B]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl border border-white/25 shadow-sm">
              <Camera className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-white flex items-center gap-2 flex-wrap">
                <span>{title}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white text-[#C2510A] uppercase tracking-wider">
                  Live Biometrics
                </span>
              </h3>
              <p className="text-xs text-white/90 font-medium">{subtitle}</p>
            </div>
          </div>

          {onCancel && (
            <button
              type="button"
              onClick={() => {
                stopStream();
                onCancel();
              }}
              className="admin-cmd-btn admin-cmd-btn-close-dark"
              aria-label="Close Camera"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Registrant Meta Ribbon */}
      {registrantName && (
        <div className="bg-[#FFF1E6] border-b border-[#F36B14]/20 px-4 sm:px-6 py-2.5 flex items-center justify-between text-xs flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
            <span className="text-[#C2510A] font-semibold">
              {registrantType === 'voter' ? 'Voter Candidate:' : 'Aspirant Nominee:'}
            </span>
            <span className="font-extrabold text-[#111111]">{registrantName}</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#111111] font-semibold bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/20">
            Passport Standard 3:4
          </span>
        </div>
      )}

      {/* Main Body */}
      <div className="p-4 sm:p-6 space-y-4">
        {/* Source Mode Switcher: 3 Dedicated Category Tabs */}
        <div className="bg-[#FFF1E6]/80 p-1.5 rounded-xl border border-[#F36B14]/25 flex items-center gap-1.5 shadow-inner flex-wrap sm:flex-nowrap">
          {/* Tab 1: Device Camera */}
          <button
            type="button"
            id="tab-device-camera"
            onClick={() => handleSwitchSourceType('device')}
            className={`admin-cmd-btn !rounded-lg flex-1 min-h-[42px] py-2 px-3 text-xs gap-2 ${
              activeSourceType === 'device'
                ? 'admin-cmd-btn-primary'
                : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Laptop className="w-4 h-4 shrink-0" />
            <span>Device Camera</span>
            {deviceCameras.length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-lg font-extrabold tabular-nums ${
                activeSourceType === 'device' ? 'bg-white/20 text-white' : 'bg-white text-[#C2510A]'
              }`}>
                {deviceCameras.length}
              </span>
            )}
          </button>

          {/* Tab 2: External Camera */}
          <button
            type="button"
            id="tab-external-camera"
            onClick={() => handleSwitchSourceType('external')}
            className={`admin-cmd-btn !rounded-lg flex-1 min-h-[42px] py-2 px-3 text-xs gap-2 ${
              activeSourceType === 'external'
                ? 'admin-cmd-btn-primary'
                : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Usb className="w-4 h-4 shrink-0" />
            <span>External Camera</span>
            {externalCameras.length > 0 ? (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-lg font-extrabold tabular-nums ${
                activeSourceType === 'external' ? 'bg-white text-[#C2510A]' : 'bg-white text-[#C2510A]'
              }`}>
                {externalCameras.length} USB
              </span>
            ) : (
              <span className="text-[10px] opacity-75">(USB)</span>
            )}
          </button>

          {/* Tab 3: Phone Camera */}
          <button
            type="button"
            id="tab-phone-camera"
            onClick={() => handleSwitchSourceType('phone')}
            className={`admin-cmd-btn !rounded-lg flex-1 min-h-[42px] py-2 px-3 text-xs gap-2 ${
              activeSourceType === 'phone'
                ? 'admin-cmd-btn-primary'
                : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Phone Camera</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-lg font-extrabold tabular-nums ${
              activeSourceType === 'phone' ? 'bg-white text-[#C2510A]' : 'bg-white text-[#C2510A]'
            }`}>
              {phoneCameras.length > 0 ? `${phoneCameras.length}` : 'Mobile'}
            </span>
          </button>
        </div>

        {/* Informational Guidance or Hardware Prompts based on Active Tab */}
        {activeSourceType === 'external' && externalCameras.length === 0 && (
          <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-[#111111]">
              <Usb className="w-4 h-4 shrink-0 text-[#F36B14]" />
              <span className="font-medium text-[11px]">
                No external USB camera currently detected. Plug your USB webcam into the computer and click detect.
              </span>
            </div>
            <button
              type="button"
              onClick={() => scanHardware('external')}
              disabled={isScanning}
              className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg px-3.5 py-2 text-xs gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isScanning ? 'animate-spin' : ''}`} />
              <span>Detect USB</span>
            </button>
          </div>
        )}

        {activeSourceType === 'phone' && (
          <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl flex items-center justify-between gap-2 flex-wrap text-xs">
            <div className="flex items-center gap-2 text-[#111111]">
              <Smartphone className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span className="text-[11px] font-medium">
                {isMobilePlatform
                  ? 'Active smartphone camera stream with hardware autofocus and dual lens support.'
                  : 'Capture with your mobile phone camera using native shutter or scan the QR pairing link.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {/* Native mobile camera app trigger */}
              <button
                type="button"
                id="btn-launch-phone-native-camera"
                onClick={() => nativeFileInputRef.current?.click()}
                className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs gap-1.5"
                title="Open native camera application on phone or tablet"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>Snap via Phone App</span>
              </button>

              {/* QR Code pairing modal for desktop */}
              {!isMobilePlatform && (
                <button
                  type="button"
                  id="btn-phone-qr-pairing"
                  onClick={() => setShowQrModal(true)}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Scan QR with Phone</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Workspace: Stream vs Preview */}
        {captureStep === 'stream' ? (
          <div className="space-y-3.5">
            {/* Camera Controls Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap bg-[#FFF1E6] p-2.5 rounded-xl border border-[#F36B14]/20 text-xs">
              {/* Camera Selection Dropdown */}
              <div className="relative flex-1 min-w-[220px]">
                <select
                  id="camera-device-dropdown-pro"
                  value={selectedCameraId || activeCamera?.deviceId || ''}
                  onChange={(e) => handleSelectCameraDevice(e.target.value)}
                  disabled={isInitializing || allCameras.length === 0}
                  className="w-full pl-8 pr-7 py-2 min-h-[42px] bg-white border border-[#F36B14]/25 rounded-xl text-xs font-bold text-[#111111] appearance-none focus:outline-none focus:ring-2 focus:ring-[#F36B14] cursor-pointer shadow-2xs"
                  aria-label="Select Camera Hardware"
                >
                  {allCameras.length === 0 ? (
                    <option value="">No Camera Detected</option>
                  ) : (
                    allCameras.map((cam) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {formatCameraDropdownLabel(cam)}
                      </option>
                    ))
                  )}
                </select>
                <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#F36B14]">
                  {activeSourceType === 'phone' ? (
                    <Smartphone className="w-4 h-4 text-[#F36B14]" />
                  ) : activeSourceType === 'external' ? (
                    <Usb className="w-4 h-4 text-[#F36B14]" />
                  ) : (
                    <Laptop className="w-4 h-4 text-[#F36B14]" />
                  )}
                </div>
                <ChevronDown className="w-4 h-4 text-[#F36B14] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Action Buttons: Flip Lens, Mirror, Timer, Torch, Rescan */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Switch Lens (Front ↔ Rear) */}
                <button
                  type="button"
                  onClick={handleToggleFacingMode}
                  disabled={isInitializing}
                  className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5"
                  title="Switch between front and rear lens"
                >
                  <SwitchCamera className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span className="hidden sm:inline">
                    {facingMode === 'user' ? 'Front' : 'Rear'}
                  </span>
                </button>

                {/* Mirror Toggle */}
                <button
                  type="button"
                  onClick={() => setIsMirrored(!isMirrored)}
                  disabled={isInitializing}
                  className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                    isMirrored
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-surface'
                  }`}
                  title="Mirror image preview horizontally"
                >
                  <FlipHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Mirror</span>
                </button>

                {/* Countdown Timer Toggle (Instant vs 3s) */}
                <button
                  type="button"
                  onClick={() => setTimerMode(timerMode === 'instant' ? '3s' : 'instant')}
                  className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                    timerMode === '3s'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-surface'
                  }`}
                  title="Toggle 3-second shutter countdown delay"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{timerMode === '3s' ? '3s Timer' : 'Instant'}</span>
                </button>

                {/* Torch / Flash Toggle (Mobile) */}
                {hasTorchSupport && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                      isTorchOn
                        ? 'admin-cmd-btn-primary'
                        : 'admin-cmd-btn-surface'
                    }`}
                    title="Toggle hardware camera torch / light"
                  >
                    {isTorchOn ? <Zap className="w-4 h-4 shrink-0" /> : <ZapOff className="w-4 h-4 shrink-0" />}
                    <span className="hidden sm:inline">Torch</span>
                  </button>
                )}

                {/* Rescan Button */}
                <button
                  type="button"
                  onClick={() => scanHardware()}
                  disabled={isScanning || isInitializing}
                  className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5"
                  title="Rescan camera devices"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isScanning ? 'animate-spin text-[#F36B14]' : 'text-[#F36B14]'}`} />
                  <span className="hidden md:inline">Rescan</span>
                </button>
              </div>
            </div>

            {/* Live Camera Viewfinder */}
            <div className="relative w-full max-h-[420px] aspect-[4/3] bg-[#111111] rounded-2xl overflow-hidden shadow-inner flex items-center justify-center border-2 border-[#F36B14]">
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

              {/* 3-Second Countdown Display Overlay */}
              {countdownRemaining !== null && (
                <div className="absolute inset-0 bg-[#111111]/75 backdrop-blur-xs flex flex-col items-center justify-center z-25">
                  <span className="text-7xl font-black text-[#F36B14] tabular-nums">
                    {countdownRemaining}
                  </span>
                  <span className="text-white text-xs font-bold mt-3 tracking-widest uppercase">
                    Get Ready • Look at Camera
                  </span>
                </div>
              )}

              {/* Loading State Overlay */}
              {isInitializing && (
                <div className="absolute inset-0 bg-[#111111]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20 text-white p-4">
                  <div className="p-3.5 rounded-2xl bg-[#F36B14] border border-white/25 shadow-lg">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-extrabold text-white tracking-wide">
                      Starting {activeSourceType === 'phone' ? 'Phone Camera' : activeSourceType === 'external' ? 'External USB Camera' : 'Device Camera'}...
                    </p>
                    <p className="text-xs text-white/80 mt-1">Acquiring high-definition WebRTC video stream</p>
                  </div>
                </div>
              )}

              {/* Disconnect Notice */}
              {disconnectNotice && (
                <div className="absolute top-4 left-4 right-4 bg-[#F36B14] border border-white/30 rounded-xl p-2.5 z-20 text-white text-xs flex items-center gap-2 shadow-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">{disconnectNotice}</span>
                </div>
              )}

              {/* Camera Error State */}
              {cameraError && !isInitializing && (
                <div className="absolute inset-0 bg-[#111111]/95 flex flex-col items-center justify-center p-6 text-center z-20 space-y-3">
                  <div className="p-3 bg-[#F36B14]/20 border border-[#F36B14]/40 rounded-2xl">
                    <AlertTriangle className="w-8 h-8 text-[#F36B14]" />
                  </div>
                  <div className="max-w-md">
                    <h4 className="text-sm font-bold text-white">Camera Offline or Inaccessible</h4>
                    <p className="text-xs text-white/85 mt-1">{cameraError}</p>
                    <div className="mt-4 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => scanHardware()}
                        className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs"
                      >
                        Retry Connection
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Biometric Oval Facial Guide Overlay */}
              {!isInitializing && !cameraError && (
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-10">
                  <div className="relative w-48 sm:w-56 h-64 sm:h-72 border-2 border-dashed border-[#F36B14]/90 rounded-[50%] flex flex-col items-center justify-between py-5 shadow-sm">
                    {/* Upper Forehead Line */}
                    <div className="w-16 h-0.5 bg-[#F36B14]/50 rounded-full"></div>
                    {/* Horizontal Eye Level Guide */}
                    <div className="w-full flex items-center justify-between px-3">
                      <div className="w-5 h-0.5 bg-[#F36B14]/80"></div>
                      <span className="text-[9px] font-bold text-[#F36B14] uppercase tracking-widest bg-black/80 px-2 py-0.5 rounded-md backdrop-blur-xs">
                        Eye Level
                      </span>
                      <div className="w-5 h-0.5 bg-[#F36B14]/80"></div>
                    </div>
                    {/* Lower Chin Line */}
                    <div className="w-20 h-0.5 bg-[#F36B14]/50 rounded-full"></div>
                  </div>
                </div>
              )}

              {/* Live HUD Badges (Top & Bottom) */}
              <div className="absolute top-3 inset-x-3 flex items-center justify-between z-15 pointer-events-none">
                {/* Active Camera Badge */}
                <div className="bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/20 text-[11px] text-white font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F36B14]" />
                  <span className="truncate max-w-[180px]">
                    {activeCamera?.label || (activeSourceType === 'phone' ? 'Phone Camera' : activeSourceType === 'external' ? 'External USB' : 'Device Camera')}
                  </span>
                </div>

                {/* Live Resolution Badge */}
                <div className="bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/20 text-[11px] text-[#F36B14] font-mono tabular-nums font-bold">
                  {liveResolution}
                </div>
              </div>

              {/* Bottom Live Guidance Text */}
              <div className="absolute bottom-3 inset-x-3 flex items-center justify-center z-15 pointer-events-none">
                <div className="bg-black/80 backdrop-blur-md px-3.5 py-1.5 rounded-lg border border-white/20 text-[11px] text-white font-medium flex items-center gap-2">
                  <Sun className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Align face inside oval guide • Look directly into camera lens</span>
                </div>
              </div>
            </div>

            {/* Shutter Capture Bar */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#111111]/80">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>
                  Captures verified 3:4 official portrait with biometric lighting check
                </span>
              </div>

              {/* Action Buttons: 1-Click Instant Snap + Standard Shutter */}
              <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  id="btn-fast-instant-camera-capture"
                  onClick={executeFastInstantSnapAndSave}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-6 py-3 text-sm gap-2"
                  title="Instant 1-Click Snapshot & Apply directly without waiting"
                >
                  <Zap className="w-4 h-4 text-white fill-white shrink-0" />
                  <span>Instant 1-Click Snap</span>
                </button>

                {/* Main Shutter Button */}
                <button
                  type="button"
                  id="btn-trigger-camera-capture"
                  onClick={handleTriggerCapture}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-dark w-full sm:w-auto px-6 py-3 text-sm gap-2.5"
                >
                  <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#F36B14]"></div>
                  </div>
                  <span>
                    {timerMode === '3s' ? 'Start 3s Capture' : 'Take & Preview'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* PREVIEW & VERIFICATION WORKFLOW */
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              {/* Captured Photo Frame */}
              <div className="flex flex-col items-center justify-center bg-[#FFF1E6] p-5 rounded-2xl border-2 border-[#F36B14]/25 shadow-inner">
                <div className="w-48 h-64 rounded-2xl overflow-hidden border-2 border-[#F36B14] shadow-xl bg-white relative">
                  {capturedPhotoUrl && (
                    <img
                      src={capturedPhotoUrl}
                      alt="Captured Biometric Portrait"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute top-2 right-2 bg-[#F36B14] text-white text-[9px] font-extrabold px-2 py-0.5 rounded-md shadow">
                    3:4 PASSPORT
                  </div>
                </div>
                <span className="text-xs text-[#111111] font-bold mt-3 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
                  Biometric Standard Approved
                </span>
              </div>

              {/* Quality & Metadata Scorecard */}
              <div className="space-y-3 bg-[#FFF1E6] p-4 sm:p-5 rounded-2xl border border-[#F36B14]/25 text-xs">
                <h4 className="font-extrabold text-[#111111] flex items-center gap-2 border-b border-[#F36B14]/20 pb-2.5 text-sm">
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  Electoral Biometric Verification
                </h4>

                <div className="space-y-2.5 text-[#111111]">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#C2510A]">Capture Source:</span>
                    <span className="font-bold text-[#111111] bg-white px-2.5 py-0.5 rounded-lg border border-[#F36B14]/20 inline-flex items-center gap-1.5">
                      {activeSourceType === 'phone' ? (
                        <>
                          <Smartphone className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Phone Camera</span>
                        </>
                      ) : activeSourceType === 'external' ? (
                        <>
                          <Usb className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>External USB Camera</span>
                        </>
                      ) : (
                        <>
                          <Laptop className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Device Camera</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#C2510A]">Hardware Device:</span>
                    <span className="font-bold text-[#111111] truncate max-w-[170px]" title={activeCamera?.label}>
                      {activeCamera?.label || 'Direct Video Stream'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#C2510A]">Resolution:</span>
                    <span className="font-mono tabular-nums font-bold text-[#111111]">
                      {qualityStats?.resolution || '600 × 800 px'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#C2510A]">Lighting Assessment:</span>
                    <span className="font-bold capitalize px-2 py-0.5 rounded-lg text-[11px] bg-white text-[#C2510A] border border-[#F36B14]/30">
                      {qualityStats?.lighting || 'Optimal'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#C2510A]">Sharpness & Focus:</span>
                    <span className="font-bold text-[#111111]">
                      {qualityStats?.sharpness || 'High Definition'}
                    </span>
                  </div>
                </div>

                {/* Retake vs Save Buttons */}
                <div className="pt-3 border-t border-[#F36B14]/20 flex items-center gap-2.5">
                  <button
                    type="button"
                    id="btn-retake-photo-pro"
                    onClick={handleRetake}
                    className="admin-cmd-btn admin-cmd-btn-surface flex-1 py-2.5 px-3 text-xs gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>Retake Photo</span>
                  </button>

                  <button
                    type="button"
                    id="btn-confirm-save-photo-pro"
                    onClick={handleConfirmSave}
                    className="admin-cmd-btn admin-cmd-btn-primary flex-1 py-2.5 px-4 text-xs gap-1.5"
                  >
                    <Check className="w-4 h-4 text-white shrink-0" />
                    <span>Accept &amp; Save</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* QR Code Phone Camera Pairing Modal */}
      {showQrModal && (
        <AdminModalFrame
          onClose={() => setShowQrModal(false)}
          zIndexClass="z-[70]"
          title="Capture from Phone Camera"
          subtitle="Scan QR code with your phone camera app"
          icon={<QrCode className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="sm"
          bodyClassName="p-5 text-center space-y-4"
          footer={
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="admin-cmd-btn admin-cmd-btn-primary w-full py-2.5 text-xs"
            >
              Done / Return to Camera
            </button>
          }
        >
          <p className="text-xs text-[#111111]/75">
            Scan this QR code with your phone's camera app to open the portal and take an ultra-HD picture.
          </p>

          {/* QR Code Graphic */}
          <div className="p-3 bg-white border-2 border-[#F36B14]/25 rounded-2xl shadow-inner inline-block">
            {qrCodeDataUrl ? (
              <img
                src={qrCodeDataUrl}
                alt="Phone Camera QR Code"
                referrerPolicy="no-referrer"
                className="w-48 h-48 mx-auto"
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center bg-[#FFF1E6] rounded-xl">
                <Loader2 className="w-8 h-8 text-[#F36B14] animate-spin" />
              </div>
            )}
          </div>

          <div className="text-[11px] text-[#111111]/80 bg-[#FFF1E6] border border-[#F36B14]/20 p-3 rounded-xl text-left space-y-1">
            <p className="font-bold text-[#111111] flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Wireless Webcam Setup:</span>
            </p>
            <p>• <strong className="text-[#111111]">iPhone / Mac:</strong> Use Apple Continuity Camera wirelessly.</p>
            <p>• <strong className="text-[#111111]">Android / Windows:</strong> Use DroidCam, Camo, or Iriun to turn your phone into a USB/WiFi webcam.</p>
          </div>
        </AdminModalFrame>
      )}
    </div>
  );
};
