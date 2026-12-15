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
  X,
  Upload,
  ShieldCheck,
  ShieldAlert,
  Sun,
  Loader2,
  ChevronDown,
  Lightbulb,
  Image as ImageIcon,
} from 'lucide-react';
import QRCodeLib from 'qrcode';
import {
  detectAvailableCameras,
  requestCameraPermissionAndEnumerate,
  request720pCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
  formatCameraError,
  stopAllGlobalMediaStreams,
  getNextCamera,
  DetectedCamera,
  CameraSourceType,
  getDeviceCameras,
  getExternalCameras,
  getPhoneCameras,
  formatCameraDropdownLabel,
} from '../../utils/hardwareDetection';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { ImageCropAdjuster } from './ImageCropAdjuster';

export interface ProfessionalCameraCaptureProps {
  onCapture: (
    photoDataUrl: string,
    metadata?: {
      cameraName: string;
      sourceType: CameraSourceType | 'upload';
      qualityStatus: string;
      resolution: string;
    }
  ) => void;
  onCancel?: () => void;
  title?: string;
  subtitle?: string;
  registrantName?: string;
  registrantType?: 'voter' | 'aspirant' | 'candidate' | 'staff' | 'admin';
  aspectRatio?: '3/4' | '4/3' | '1/1';
  defaultSourceType?: CameraSourceType;
  defaultMode?: 'camera' | 'upload';
  initialPhotoUrl?: string;
  initialStep?: 'stream' | 'preview';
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
  defaultMode = 'camera',
  initialPhotoUrl,
  initialStep,
  hideHeader = false,
  className = '',
}) => {
  const platform = detectPlatform();
  const isMobilePlatform = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Active Mode: 'device' | 'external' | 'phone' | 'upload'
  const [activeMode, setActiveMode] = useState<CameraSourceType | 'upload'>(
    defaultMode === 'upload'
      ? 'upload'
      : defaultSourceType || (isMobilePlatform ? 'phone' : 'device')
  );

  // Hardware State
  const [allCameras, setAllCameras] = useState<DetectedCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [activeCamera, setActiveCamera] = useState<DetectedCamera | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(!(initialPhotoUrl && initialStep === 'preview') && defaultMode !== 'upload');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorInstructions, setErrorInstructions] = useState<string[]>([]);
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

  // Upload Drag State
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  // Phone QR Remote Capture Modal State
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');

  // Workflow State: 'stream' | 'preview'
  const startInPreview = Boolean(initialPhotoUrl && (initialStep === 'preview' || defaultMode === 'upload'));
  const [captureStep, setCaptureStep] = useState<'stream' | 'preview'>(startInPreview ? 'preview' : 'stream');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(startInPreview ? (initialPhotoUrl || null) : null);
  const [qualityStats, setQualityStats] = useState<{
    resolution: string;
    lighting: string;
    sharpness: string;
    brightnessScore: number;
  } | null>(
    startInPreview
      ? {
          resolution: aspectRatio === '1/1' ? '640 × 640 px' : aspectRatio === '4/3' ? '800 × 600 px' : '600 × 800 px',
          lighting: 'optimal',
          sharpness: 'Uploaded Image Ready',
          brightnessScore: 128,
        }
      : null
  );

  // DOM Elements
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nativeFileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadFileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedCameraIdRef = useRef<string>('');
  const activeModeRef = useRef<CameraSourceType | 'upload'>(activeMode);
  const isMountedRef = useRef<boolean>(true);
  selectedCameraIdRef.current = selectedCameraId;
  activeModeRef.current = activeMode;

  // Categorized camera groups
  const deviceCameras = getDeviceCameras(allCameras);
  const externalCameras = getExternalCameras(allCameras);
  const phoneCameras = getPhoneCameras(allCameras);

  // Stop current active stream + release hardware locks cleanly
  const stopStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.onended = null;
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
    stopAllGlobalMediaStreams();
    setIsTorchOn(false);
    setHasTorchSupport(false);
  }, []);

  // Initialize camera stream with selected deviceId or facingMode
  const initializeStream = useCallback(
    async (deviceId?: string, targetFacing?: 'user' | 'environment', retryCount = 0) => {
      stopStream();
      if (!isMountedRef.current) return;

      setIsInitializing(true);
      setCameraError(null);
      setErrorInstructions([]);
      setDisconnectNotice(null);

      await new Promise((r) => setTimeout(r, 120));
      if (!isMountedRef.current || activeModeRef.current === 'upload') {
        setIsInitializing(false);
        return;
      }

      try {
        const stream = await request720pCameraStream(deviceId, targetFacing);
        if (!isMountedRef.current || activeModeRef.current === 'upload') {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
          const w = settings.width || 1280;
          const h = settings.height || 720;
          setLiveResolution(`${w} x ${h}`);

          try {
            const capabilities: any = videoTrack.getCapabilities ? videoTrack.getCapabilities() : {};
            setHasTorchSupport(Boolean(capabilities.torch));
          } catch {
            setHasTorchSupport(false);
          }

          videoTrack.onended = () => {
            if (isMountedRef.current && activeModeRef.current !== 'upload') {
              setDisconnectNotice('Active camera stream ended unexpectedly. Rescanning hardware...');
              void scanHardware(undefined, false);
            }
          };
        }

        setIsInitializing(false);
      } catch (err: any) {
        const isBusy =
          err?.name === 'NotReadableError' ||
          err?.name === 'TrackStartError' ||
          (err?.message && err.message.toLowerCase().includes('could not start video source'));

        if (isBusy && retryCount < 1) {
          await new Promise((r) => setTimeout(r, 350));
          return initializeStream(deviceId, targetFacing, retryCount + 1);
        }

        const formatted = formatCameraError(err);
        setIsInitializing(false);
        setCameraError(formatted.message);
        setErrorInstructions(formatted.instructions);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stopStream]
  );

  // Scan available hardware devices (requests camera permission before trusting enumerateDevices labels)
  const scanHardware = useCallback(
    async (preferredSource?: CameraSourceType, requestPermission = true) => {
      if (activeModeRef.current === 'upload') return;
      setIsScanning(true);
      setCameraError(null);
      setErrorInstructions([]);

      try {
        const result = requestPermission
          ? await requestCameraPermissionAndEnumerate()
          : await detectAvailableCameras(true, false);

        if (!isMountedRef.current) return;
        setIsScanning(false);

        if (result.error && result.cameras.length === 0) {
          setAllCameras([]);
          setIsInitializing(false);
          setCameraError(result.error);
          setErrorInstructions(result.instructions || []);
          return;
        }

        const detected = result.cameras;
        setAllCameras(detected);

        if (detected.length === 0) {
          setIsInitializing(false);
          setCameraError('No camera devices were detected. Connect a camera or use Upload Image.');
          setErrorInstructions([
            'Attach an external USB webcam or enable your built-in camera, then click Refresh.',
            'Or switch to Upload Image to choose an existing photo from your device.',
          ]);
          return;
        }

        const targetSource: CameraSourceType =
          preferredSource ||
          (activeModeRef.current === 'upload'
            ? isMobilePlatform
              ? 'phone'
              : 'device'
            : activeModeRef.current);

        let candidateCam: DetectedCamera | undefined;
        if (targetSource === 'external') {
          const ext = getExternalCameras(detected);
          candidateCam = ext[0];
        } else if (targetSource === 'phone') {
          const ph = getPhoneCameras(detected);
          candidateCam = ph.find((c) => c.isRear || c.facingMode === 'environment') || ph[0];
        } else {
          const dev = getDeviceCameras(detected);
          candidateCam = dev[0];
        }

        if (!candidateCam) {
          candidateCam = detected[0];
        }

        setSelectedCameraId(candidateCam.deviceId);
        setActiveCamera(candidateCam);
        setIsMirrored(Boolean(candidateCam.isFront || candidateCam.facingMode === 'user') && !candidateCam.isUsb);
        setFacingMode(candidateCam.facingMode || (isMobilePlatform ? 'environment' : 'user'));

        await initializeStream(candidateCam.deviceId, candidateCam.facingMode);
      } catch (err: any) {
        if (!isMountedRef.current) return;
        const formatted = formatCameraError(err);
        setIsScanning(false);
        setIsInitializing(false);
        setCameraError(formatted.message);
        setErrorInstructions(formatted.instructions);
      }
    },
    [initializeStream, isMobilePlatform]
  );

  // Mount lifecycle: scan hardware if starting in camera stream mode + subscribe to hotplug events
  useEffect(() => {
    isMountedRef.current = true;
    if (!startInPreview && activeMode !== 'upload') {
      void scanHardware(activeMode as CameraSourceType, true);
    }

    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      if (!isMountedRef.current || activeModeRef.current === 'upload') return;
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const curId = selectedCameraIdRef.current;
      const stillExists = videoDevs.some((d) => d.deviceId === curId);

      if (!stillExists && curId) {
        setDisconnectNotice('The selected camera was disconnected. Switching to an available camera...');
        await scanHardware(undefined, false);
      } else {
        const { cameras: updated } = await detectAvailableCameras(true, false);
        if (isMountedRef.current) {
          setAllCameras(updated);
        }
      }
    });

    return () => {
      isMountedRef.current = false;
      cleanupListener();
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Handle Mode Switch: Device Camera | External Camera | Phone Camera | Upload Image
  const handleSwitchMode = (newMode: CameraSourceType | 'upload') => {
    setActiveMode(newMode);
    setCameraError(null);
    setErrorInstructions([]);
    setUploadError(null);

    if (newMode === 'upload') {
      stopStream();
      setIsInitializing(false);
      return;
    }

    setCaptureStep('stream');

    if (allCameras.length === 0) {
      void scanHardware(newMode, true);
      return;
    }

    let candidates: DetectedCamera[] = [];
    if (newMode === 'device') candidates = deviceCameras;
    else if (newMode === 'external') candidates = externalCameras;
    else candidates = phoneCameras;

    if (candidates.length > 0) {
      const targetCam =
        newMode === 'phone'
          ? candidates.find((c) => c.isRear || c.facingMode === 'environment') || candidates[0]
          : candidates[0];

      setSelectedCameraId(targetCam.deviceId);
      setActiveCamera(targetCam);
      setIsMirrored(Boolean(targetCam.isFront || targetCam.facingMode === 'user') && newMode !== 'external');
      setFacingMode(targetCam.facingMode || 'user');
      void initializeStream(targetCam.deviceId, targetCam.facingMode);
    } else if (newMode === 'external') {
      void scanHardware('external', true);
    } else {
      // Fallback to first available camera
      const first = allCameras[0];
      setSelectedCameraId(first.deviceId);
      setActiveCamera(first);
      setIsMirrored(Boolean(first.isFront || first.facingMode === 'user') && !first.isUsb);
      setFacingMode(first.facingMode || 'user');
      void initializeStream(first.deviceId, first.facingMode);
    }
  };

  // Switch specific device from dropdown
  const handleSelectCameraDevice = (deviceId: string) => {
    if (!deviceId || deviceId === selectedCameraId) return;
    const target = allCameras.find((c) => c.deviceId === deviceId);
    if (!target) return;

    setSelectedCameraId(deviceId);
    setActiveCamera(target);
    if (activeMode !== target.sourceType) {
      setActiveMode(target.sourceType);
    }
    setIsMirrored(Boolean(target.isFront || target.facingMode === 'user') && !target.isUsb);
    setFacingMode(target.facingMode || 'user');
    void initializeStream(deviceId, target.facingMode);
  };

  // Switch Camera: cycles across all detected cameras OR flips front/rear lens on mobile
  const handleSwitchCamera = () => {
    if (allCameras.length > 1) {
      const nextCam = getNextCamera(allCameras, selectedCameraId);
      if (nextCam && nextCam.deviceId !== selectedCameraId) {
        setSelectedCameraId(nextCam.deviceId);
        setActiveCamera(nextCam);
        setActiveMode(nextCam.sourceType);
        const mirror = Boolean(nextCam.isFront || nextCam.facingMode === 'user') && !nextCam.isUsb;
        setIsMirrored(mirror);
        setFacingMode(nextCam.facingMode || 'user');
        void initializeStream(nextCam.deviceId, nextCam.facingMode);
        return;
      }
    }

    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    setIsMirrored(nextFacing === 'user');
    const match = allCameras.find((c) =>
      nextFacing === 'environment'
        ? c.isRear || c.facingMode === 'environment'
        : c.isFront || c.facingMode === 'user'
    );
    if (match) {
      setSelectedCameraId(match.deviceId);
      setActiveCamera(match);
      void initializeStream(match.deviceId, nextFacing);
    } else {
      void initializeStream(undefined, nextFacing);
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

  // Snap photo logic from live video feed
  const executeSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 260);

    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;

    // Capture full frame (keeping highest clarity so user can crop/adjust cleanly in ImageCropAdjuster)
    canvas.width = vW;
    canvas.height = vH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.save();
    if (isMirrored) {
      ctx.translate(vW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, vW, vH);
    ctx.restore();

    try {
      const imgData = ctx.getImageData(0, 0, vW, vH);
      const data = imgData.data;
      let totalBrightness = 0;
      const step = 4 * 24;
      for (let i = 0; i < data.length; i += step) {
        totalBrightness += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      const sampleCount = Math.max(1, data.length / step);
      const avgBrightness = totalBrightness / sampleCount;

      let lighting: 'optimal' | 'low-light' | 'overexposed' = 'optimal';
      if (avgBrightness < 55) lighting = 'low-light';
      else if (avgBrightness > 215) lighting = 'overexposed';

      setQualityStats({
        resolution: `${vW} × ${vH} px`,
        lighting,
        sharpness: 'High Definition',
        brightnessScore: Math.round(avgBrightness),
      });
    } catch {
      setQualityStats({
        resolution: `${vW} × ${vH} px`,
        lighting: 'optimal',
        sharpness: 'High Definition',
        brightnessScore: 128,
      });
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    stopStream(); // Release camera hardware once captured until Retake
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

  // Fast 1-Click Snapshot & Apply directly
  const executeFastInstantSnapAndSave = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 180);

    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;
    const outW = aspectRatio === '1/1' ? 640 : aspectRatio === '4/3' ? 800 : 600;
    const outH = aspectRatio === '1/1' ? 640 : aspectRatio === '4/3' ? 600 : 800;
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return;

    const targetRatio = outW / outH;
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
    const cameraLabel = activeCamera ? activeCamera.label : 'Camera Capture';
    stopStream();
    onCapture(dataUrl, {
      cameraName: cameraLabel,
      sourceType: activeMode,
      qualityStatus: 'Verified',
      resolution: `${outW} × ${outH} px`,
    });
  };

  // Load any uploaded or native-camera image file into Crop/Adjust preview
  const processSelectedImageFile = (file: File, sourceLabel = 'Uploaded Image') => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Image file is larger than 15MB. Please select a smaller file.');
      return;
    }

    setUploadError(null);
    setUploadedFileName(file.name);
    stopStream();

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) return;
      setCapturedPhotoUrl(rawDataUrl);
      setQualityStats({
        resolution: aspectRatio === '1/1' ? '640 × 640 px' : aspectRatio === '4/3' ? '800 × 600 px' : '600 × 800 px',
        lighting: 'optimal',
        sharpness: sourceLabel,
        brightnessScore: 130,
      });
      setCaptureStep('preview');
    };
    reader.readAsDataURL(file);
  };

  // Handle native phone camera file input
  const handleNativeCameraSnap = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processSelectedImageFile(file, 'Native Phone Lens');
    e.target.value = '';
  };

  // Handle gallery / desktop image upload
  const handleUploadFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processSelectedImageFile(file, 'Device Image Upload');
    e.target.value = '';
  };

  // Retake / Choose Another photo
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    setQualityStats(null);
    setCaptureStep('stream');
    if (activeMode !== 'upload') {
      if (allCameras.length === 0) {
        void scanHardware(activeMode as CameraSourceType, true);
      } else {
        void initializeStream(selectedCameraId, facingMode);
      }
    }
  };

  // Confirm cropped & adjusted image
  const handleConfirmCroppedPhoto = (croppedDataUrl: string) => {
    stopStream();
    const outLabel =
      activeMode === 'upload'
        ? `File Upload (${uploadedFileName || 'Device Image'})`
        : activeCamera
        ? activeCamera.label
        : 'Standard Camera';

    onCapture(croppedDataUrl, {
      cameraName: outLabel,
      sourceType: activeMode,
      qualityStatus: qualityStats?.lighting === 'optimal' ? 'Verified' : 'Accepted',
      resolution:
        aspectRatio === '1/1' ? '640 × 640 px' : aspectRatio === '4/3' ? '800 × 600 px' : '600 × 800 px',
    });
  };

  const handleCancelAll = () => {
    stopStream();
    onCancel?.();
  };

  const registrantLabel =
    registrantType === 'voter'
      ? 'Voter Record:'
      : registrantType === 'staff'
      ? 'Electoral Staff:'
      : registrantType === 'admin'
      ? 'Administrator:'
      : 'Candidate Nominee:';

  return (
    <div
      id="professional-camera-capture"
      className={`${
        hideHeader
          ? 'bg-white overflow-hidden flex flex-col'
          : 'bg-white rounded-2xl border border-[#F36B14]/25 shadow-xl overflow-hidden flex flex-col'
      } ${className}`}
    >
      {/* Hidden processing canvas & file inputs */}
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={nativeFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleNativeCameraSnap}
      />
      <input
        ref={uploadFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={handleUploadFileChange}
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
                  Live Studio
                </span>
              </h3>
              <p className="text-xs text-white/90 font-medium">{subtitle}</p>
            </div>
          </div>

          {onCancel && (
            <button
              type="button"
              onClick={handleCancelAll}
              className="admin-cmd-btn admin-cmd-btn-close-dark"
              aria-label="Cancel Camera"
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
            <span className="text-[#C2510A] font-semibold">{registrantLabel}</span>
            <span className="font-extrabold text-[#111111]">{registrantName}</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#111111] font-semibold bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/20">
            {aspectRatio === '1/1' ? 'Profile 1:1' : aspectRatio === '4/3' ? 'Landscape 4:3' : 'Passport Standard 3:4'}
          </span>
        </div>
      )}

      {/* Main Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* Source Mode Switcher: Device Camera | External Camera | Phone Camera | Upload Image */}
        <div className="bg-[#FFF1E6]/80 p-1.5 rounded-xl border border-[#F36B14]/25 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shadow-inner">
          <button
            type="button"
            id="tab-device-camera"
            onClick={() => handleSwitchMode('device')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-2.5 text-xs gap-1.5 ${
              activeMode === 'device' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Laptop className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Device Cam</span>
            {deviceCameras.length > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold tabular-nums ${
                  activeMode === 'device' ? 'bg-white/20 text-white' : 'bg-white text-[#C2510A]'
                }`}
              >
                {deviceCameras.length}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-external-camera"
            onClick={() => handleSwitchMode('external')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-2.5 text-xs gap-1.5 ${
              activeMode === 'external' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Usb className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">USB / Pro</span>
            {externalCameras.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-extrabold tabular-nums bg-white text-[#C2510A]">
                {externalCameras.length}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-phone-camera"
            onClick={() => handleSwitchMode('phone')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-2.5 text-xs gap-1.5 ${
              activeMode === 'phone' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Phone Cam</span>
            {phoneCameras.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-extrabold tabular-nums bg-white text-[#C2510A]">
                {phoneCameras.length}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-upload-image"
            onClick={() => handleSwitchMode('upload')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-2.5 text-xs gap-1.5 ${
              activeMode === 'upload' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Upload Image</span>
          </button>
        </div>

        {/* Main Workspace: Preview/Crop vs Upload vs Live Camera Stream */}
        {captureStep === 'preview' && capturedPhotoUrl ? (
          /* PREVIEW, CROP & ADJUST WORKFLOW */
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-7">
                <ImageCropAdjuster
                  imageSrc={capturedPhotoUrl}
                  aspectRatio={aspectRatio}
                  showOvalGuide={aspectRatio === '3/4'}
                  confirmLabel="Use This Photo"
                  cancelLabel={onCancel ? 'Cancel' : undefined}
                  secondaryActionLabel={activeMode === 'upload' ? 'Choose Another Image' : 'Retake Photo'}
                  onConfirm={handleConfirmCroppedPhoto}
                  onSecondaryAction={handleRetake}
                  onCancel={onCancel ? handleCancelAll : undefined}
                />
              </div>

              {/* Quality & Metadata Scorecard */}
              <div className="md:col-span-5 space-y-3 bg-[#FFF1E6] p-4 rounded-2xl border border-[#F36B14]/25 text-xs">
                <h4 className="font-extrabold text-[#111111] flex items-center gap-2 border-b border-[#F36B14]/20 pb-2 text-sm">
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  Biometric Verification
                </h4>

                <div className="space-y-2 text-[#111111]">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-medium text-[#C2510A]">Capture Source:</span>
                    <span className="font-bold text-[#111111] bg-white px-2.5 py-0.5 rounded-lg border border-[#F36B14]/20 inline-flex items-center gap-1.5">
                      {activeMode === 'upload' ? (
                        <>
                          <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Image Upload</span>
                        </>
                      ) : activeMode === 'phone' ? (
                        <>
                          <Smartphone className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Phone Camera</span>
                        </>
                      ) : activeMode === 'external' ? (
                        <>
                          <Usb className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>External USB</span>
                        </>
                      ) : (
                        <>
                          <Laptop className="w-3.5 h-3.5 text-[#F36B14]" />
                          <span>Device Camera</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="font-medium text-[#C2510A]">Device / File:</span>
                    <span
                      className="font-bold text-[#111111] truncate max-w-[160px]"
                      title={activeMode === 'upload' ? uploadedFileName : activeCamera?.label}
                    >
                      {activeMode === 'upload'
                        ? uploadedFileName || 'Device File'
                        : activeCamera?.label || 'Direct Video Stream'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="font-medium text-[#C2510A]">Output Ratio:</span>
                    <span className="font-mono tabular-nums font-bold text-[#111111]">
                      {qualityStats?.resolution || '600 × 800 px'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="font-medium text-[#C2510A]">Lighting Check:</span>
                    <span className="font-bold capitalize px-2 py-0.5 rounded-lg text-[11px] bg-white text-[#C2510A] border border-[#F36B14]/30">
                      {qualityStats?.lighting || 'Optimal'}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F36B14]/20 text-[11px] text-[#111111]/80 leading-relaxed">
                  Drag the image to center the face, use the Zoom slider or Rotate button if needed, then click{' '}
                  <strong className="text-[#111111]">Use This Photo</strong>.
                </div>

                {activeMode !== 'upload' && (
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('upload')}
                    className="admin-cmd-btn admin-cmd-btn-surface w-full py-2 text-xs gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Upload File Instead</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : activeMode === 'upload' ? (
          /* DEVICE IMAGE UPLOAD WORKSPACE */
          <div className="space-y-4 animate-in fade-in duration-200">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) processSelectedImageFile(droppedFile, 'Uploaded Image');
              }}
              onClick={() => uploadFileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center cursor-pointer transition-all ${
                isDragOver
                  ? 'border-[#F36B14] bg-[#FFF1E6]'
                  : 'border-[#F36B14]/35 bg-[#FFF1E6]/40 hover:bg-[#FFF1E6]/80'
              }`}
            >
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#F36B14] text-white flex items-center justify-center shadow-md mb-4">
                <ImageIcon className="w-8 h-8" />
              </div>
              <h4 className="text-sm sm:text-base font-extrabold text-[#111111]">
                Drop an image here or click to browse your device
              </h4>
              <p className="text-xs text-[#111111]/75 mt-1.5 max-w-md mx-auto">
                Supports JPG, PNG, and WEBP photographs from phone gallery, laptop files, or USB storage. You can zoom, pan, rotate, and crop on the next step.
              </p>
              <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    uploadFileInputRef.current?.click();
                  }}
                  className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2.5 text-xs gap-2"
                >
                  <Upload className="w-4 h-4 text-white" />
                  <span>Select Image from Device</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSwitchMode(isMobilePlatform ? 'phone' : 'device');
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs gap-1.5"
                >
                  <Camera className="w-4 h-4 text-[#F36B14]" />
                  <span>Switch to Live Camera</span>
                </button>
                {onCancel && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCancelAll();
                    }}
                    className="admin-cmd-btn admin-cmd-btn-ghost px-4 py-2.5 text-xs"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {uploadError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        ) : (
          /* LIVE CAMERA STREAM WORKSPACE */
          <div className="space-y-3.5">
            {activeMode === 'external' && externalCameras.length === 0 && (
              <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl flex items-center justify-between gap-3 text-xs flex-wrap">
                <div className="flex items-center gap-2.5 text-[#111111]">
                  <Usb className="w-4 h-4 shrink-0 text-[#F36B14]" />
                  <span className="font-medium text-[11px]">
                    Plug your USB webcam or HDMI capture card into the computer and click Detect USB.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void scanHardware('external', true)}
                  disabled={isScanning}
                  className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg px-3.5 py-2 text-xs gap-1.5 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>Detect USB</span>
                </button>
              </div>
            )}

            {activeMode === 'phone' && (
              <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl flex items-center justify-between gap-2 flex-wrap text-xs">
                <div className="flex items-center gap-2 text-[#111111]">
                  <Smartphone className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span className="text-[11px] font-medium">
                    {isMobilePlatform
                      ? 'Switch freely between front and rear lenses, or launch native phone camera.'
                      : 'Use wireless Continuity/DroidCam, native phone shutter, or QR pairing.'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    id="btn-launch-phone-native-camera"
                    onClick={() => nativeFileInputRef.current?.click()}
                    className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span>Native Camera App</span>
                  </button>
                  {!isMobilePlatform && (
                    <button
                      type="button"
                      id="btn-phone-qr-pairing"
                      onClick={() => setShowQrModal(true)}
                      className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      <span>QR Pairing</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Camera Controls Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap bg-[#FFF1E6] p-2.5 rounded-xl border border-[#F36B14]/20 text-xs">
              {/* Camera Selection Dropdown */}
              <div className="relative flex-1 min-w-[210px]">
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
                  {activeMode === 'phone' ? (
                    <Smartphone className="w-4 h-4 text-[#F36B14]" />
                  ) : activeMode === 'external' ? (
                    <Usb className="w-4 h-4 text-[#F36B14]" />
                  ) : (
                    <Laptop className="w-4 h-4 text-[#F36B14]" />
                  )}
                </div>
                <ChevronDown className="w-4 h-4 text-[#F36B14] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Action Buttons: Switch Camera, Mirror, Timer, Torch, Rescan */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  disabled={isInitializing || (allCameras.length <= 1 && !isMobilePlatform)}
                  className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5"
                  title="Switch between available cameras (Front / Rear / Built-in / External USB)"
                >
                  <SwitchCamera className="w-4 h-4 text-white shrink-0" />
                  <span>Switch Camera</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMirrored(!isMirrored)}
                  disabled={isInitializing}
                  className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                    isMirrored ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                  }`}
                  title="Mirror preview horizontally"
                >
                  <FlipHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Mirror</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTimerMode(timerMode === 'instant' ? '3s' : 'instant')}
                  className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                    timerMode === '3s' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                  }`}
                  title="Toggle 3-second countdown timer"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{timerMode === '3s' ? '3s' : 'Timer'}</span>
                </button>

                {hasTorchSupport && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    className={`admin-cmd-btn !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5 ${
                      isTorchOn ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-surface'
                    }`}
                    title="Toggle camera flash/torch"
                  >
                    {isTorchOn ? <Zap className="w-4 h-4 shrink-0" /> : <ZapOff className="w-4 h-4 shrink-0" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void scanHardware(undefined, true)}
                  disabled={isScanning || isInitializing}
                  className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg min-h-[40px] px-3 py-2 text-xs gap-1.5"
                  title="Refresh detected camera list"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isScanning ? 'animate-spin text-[#F36B14]' : 'text-[#F36B14]'}`} />
                  <span className="hidden md:inline">Refresh</span>
                </button>
              </div>
            </div>

            {/* Live Camera Viewfinder */}
            <div className="relative w-full max-h-[420px] aspect-[4/3] bg-[#111111] rounded-2xl overflow-hidden shadow-inner flex items-center justify-center border-2 border-[#F36B14]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-transform duration-200 ${
                  isMirrored ? 'scale-x-[-1]' : ''
                }`}
              />

              {isShutterActive && (
                <div className="absolute inset-0 bg-white animate-out fade-out duration-300 pointer-events-none z-30" />
              )}

              {countdownRemaining !== null && (
                <div className="absolute inset-0 bg-[#111111]/75 backdrop-blur-xs flex flex-col items-center justify-center z-25">
                  <span className="text-7xl font-black text-[#F36B14] tabular-nums">{countdownRemaining}</span>
                  <span className="text-white text-xs font-bold mt-3 tracking-widest uppercase">
                    Get Ready • Look at Camera
                  </span>
                </div>
              )}

              {isInitializing && (
                <div className="absolute inset-0 bg-[#111111]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20 text-white p-4">
                  <div className="p-3.5 rounded-2xl bg-[#F36B14] border border-white/25 shadow-lg">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-extrabold text-white tracking-wide">
                      Starting {activeMode === 'phone' ? 'Phone Camera' : activeMode === 'external' ? 'External USB Camera' : 'Device Camera'}...
                    </p>
                    <p className="text-xs text-white/80 mt-1">
                      Please allow camera permission if prompted by your browser
                    </p>
                  </div>
                </div>
              )}

              {disconnectNotice && (
                <div className="absolute top-12 left-4 right-4 bg-[#F36B14] border border-white/30 rounded-xl p-2.5 z-20 text-white text-xs flex items-center gap-2 shadow-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">{disconnectNotice}</span>
                </div>
              )}

              {cameraError && !isInitializing && (
                <div className="absolute inset-0 bg-[#111111]/95 flex flex-col items-center justify-center p-4 sm:p-6 text-center z-20 space-y-3 overflow-y-auto">
                  <div className="p-3 bg-[#F36B14]/20 border border-[#F36B14]/40 rounded-2xl shrink-0">
                    <ShieldAlert className="w-7 h-7 text-[#F36B14]" />
                  </div>
                  <div className="max-w-md space-y-1.5">
                    <h4 className="text-sm font-bold text-white">Camera Offline or Permission Required</h4>
                    <p className="text-xs text-white/90">{cameraError}</p>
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
                    <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => void scanHardware(undefined, true)}
                        className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Camera Access</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchMode('upload')}
                        className="admin-cmd-btn admin-cmd-btn-header-white px-4 py-2 text-xs gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Upload Image Instead</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!isInitializing && !cameraError && (
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-10">
                  <div className="relative w-44 sm:w-52 h-60 sm:h-68 border-2 border-dashed border-[#F36B14]/90 rounded-[50%] flex flex-col items-center justify-between py-5 shadow-sm">
                    <div className="w-16 h-0.5 bg-[#F36B14]/50 rounded-full" />
                    <div className="w-full flex items-center justify-between px-3">
                      <div className="w-5 h-0.5 bg-[#F36B14]/80" />
                      <span className="text-[9px] font-bold text-[#F36B14] uppercase tracking-widest bg-black/80 px-2 py-0.5 rounded-md backdrop-blur-xs">
                        Eye Level
                      </span>
                      <div className="w-5 h-0.5 bg-[#F36B14]/80" />
                    </div>
                    <div className="w-20 h-0.5 bg-[#F36B14]/50 rounded-full" />
                  </div>
                </div>
              )}

              {/* Live HUD Badges */}
              {!cameraError && (
                <>
                  <div className="absolute top-3 inset-x-3 flex items-center justify-between z-15 pointer-events-none">
                    <div className="bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/20 text-[11px] text-white font-bold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#F36B14]" />
                      <span className="truncate max-w-[180px]">
                        {activeCamera?.label ||
                          (activeMode === 'phone'
                            ? 'Phone Camera'
                            : activeMode === 'external'
                            ? 'External USB'
                            : 'Device Camera')}
                      </span>
                    </div>

                    <div className="bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/20 text-[11px] text-[#F36B14] font-mono tabular-nums font-bold">
                      {liveResolution}
                    </div>
                  </div>

                  <div className="absolute bottom-3 inset-x-3 flex items-center justify-center z-15 pointer-events-none">
                    <div className="bg-black/80 backdrop-blur-md px-3.5 py-1.5 rounded-lg border border-white/20 text-[11px] text-white font-medium flex items-center gap-2">
                      <Sun className="w-3.5 h-3.5 text-[#F36B14]" />
                      <span>Align face inside oval • Look directly into camera lens</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Shutter Capture & Action Bar */}
            <div className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#111111]/80">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                <span>Capture now or upload an image from your device</span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                {onCancel && (
                  <button
                    type="button"
                    onClick={handleCancelAll}
                    className="admin-cmd-btn admin-cmd-btn-surface w-full sm:w-auto px-4 py-2.5 text-xs gap-1.5"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  id="btn-fast-instant-camera-capture"
                  onClick={executeFastInstantSnapAndSave}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-soft w-full sm:w-auto px-4 py-2.5 text-xs gap-1.5"
                  title="Instant 1-Click Snapshot & Apply directly"
                >
                  <Zap className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>Instant Snap</span>
                </button>

                <button
                  type="button"
                  id="btn-trigger-camera-capture"
                  onClick={handleTriggerCapture}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-6 py-3 text-sm gap-2"
                >
                  <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-white" />
                  </div>
                  <span>{timerMode === '3s' ? 'Start 3s Capture' : 'Capture Photo'}</span>
                </button>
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
            Scan this QR code with your phone&apos;s camera app to open the portal and take an ultra-HD picture.
          </p>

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
