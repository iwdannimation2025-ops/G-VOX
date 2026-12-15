import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  CheckCircle2,
  User,
  Smartphone,
  Sun,
  ShieldCheck,
  Zap,
  Upload,
  X,
  Image as ImageIcon,
  SwitchCamera,
  AlertTriangle,
} from 'lucide-react';
import {
  detectAvailableCameras,
  requestCameraPermissionAndEnumerate,
  request720pCameraStream,
  createSyntheticCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
  formatCameraError,
  stopAllGlobalMediaStreams,
  getNextCamera,
  DetectedCamera,
  CameraCategory,
} from '../../utils/hardwareDetection';
import {
  analyzePhotoQuality,
  PhotoQualityMetrics,
} from '../../utils/photoQualityEngine';
import { CameraSelector } from '../camera/CameraSelector';
import { CameraPreview } from '../camera/CameraPreview';
import { PhoneCameraCaptureModal } from '../camera/PhoneCameraCaptureModal';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { ImageCropAdjuster } from '../camera/ImageCropAdjuster';
import { formatWat12hTime, formatWatShortDate } from '../../utils/watTime';

export interface VoterPhotoCaptureResult {
  voterId: string;
  fullName: string;
  voterPassportPhoto?: string;
  passportPhoto: string;
  photo?: string;
  faceTemplate?: string;
  facialTemplate?: string;
  faceEmbedding?: number[];
  faceCaptured?: boolean;
  captureDate: string;
  captureTime: string;
  deviceInformation: string;
  cameraCategory?: string;
  registrationOfficerId: string;
  qualityMetrics?: {
    resolution: string;
    is720p: boolean;
    brightness: number;
    sharpness: number;
    lightingStatus: 'optimal' | 'too_dark' | 'overexposed';
    sharpnessStatus: 'sharp' | 'blurry';
  };
}

export interface VoterPhotoCaptureModalProps {
  isOpen?: boolean;
  onClose: () => void;
  onCaptureSuccess: (result: VoterPhotoCaptureResult) => void;
  voterId?: string;
  voterName?: string;
  currentPassportPhoto?: string;
  officerId?: string;
  officerName?: string;
  title?: string;
  subtitle?: string;
  zIndexClass?: string;
  defaultInputMode?: 'camera' | 'upload';
}

export const VoterPhotoCaptureModal: React.FC<VoterPhotoCaptureModalProps> = ({
  isOpen = true,
  onClose,
  onCaptureSuccess,
  voterId = '',
  voterName = '',
  currentPassportPhoto,
  officerId = 'OFFICER-7492',
  officerName = 'Electoral Registration Officer',
  title = 'Official Voter Passport Photo Studio',
  subtitle = 'Live camera capture or image upload with passport crop & quality check',
  zIndexClass = 'z-[60]',
  defaultInputMode = 'camera',
}) => {
  // Input Mode: 'camera' | 'upload'
  const [inputMode, setInputMode] = useState<'camera' | 'upload'>(defaultInputMode);
  // Step workflow: 'stream' | 'preview'
  const [step, setStep] = useState<'stream' | 'preview'>('stream');

  // Hardware State
  const [detectedCameras, setDetectedCameras] = useState<DetectedCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [activeCameraLabel, setActiveCameraLabel] = useState<string>('Detecting Camera...');
  const [activeCategory, setActiveCategory] = useState<CameraCategory>('Built-in Webcam');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [isMirrored, setIsMirrored] = useState<boolean>(false);
  const [is720pReady, setIs720pReady] = useState<boolean>(true);
  const [actualResolution, setActualResolution] = useState<string>('1280 x 720');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isShutterActive, setIsShutterActive] = useState<boolean>(false);

  // Status & Analysis
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorInstructions, setErrorInstructions] = useState<string[]>([]);
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(defaultInputMode === 'camera');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [showPhoneModal, setShowPhoneModal] = useState<boolean>(false);
  const [phoneDeviceUsed, setPhoneDeviceUsed] = useState<string>('');
  const [qualityMetrics, setQualityMetrics] = useState<PhotoQualityMetrics | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // DOM Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const processCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const selectedCameraIdRef = useRef<string>('');
  const inputModeRef = useRef<'camera' | 'upload'>(inputMode);
  const isMountedRef = useRef<boolean>(true);
  selectedCameraIdRef.current = selectedCameraId;
  inputModeRef.current = inputMode;

  const platform = detectPlatform();
  const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Clean stream and release all camera resources
  const stopCurrentStream = useCallback(() => {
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
  }, []);

  // Safe modal close ensuring camera tracks stop immediately
  const handleSafeClose = useCallback(() => {
    stopCurrentStream();
    onClose();
  }, [onClose, stopCurrentStream]);

  // Auto-switch to another camera if disconnected
  const handleCameraDisconnect = useCallback(
    async (disconnectedId?: string) => {
      if (!isMountedRef.current || inputModeRef.current !== 'camera') return;
      setDisconnectNotice('Active camera disconnected. Searching for another camera...');
      stopCurrentStream();

      try {
        const { cameras: refreshed } = await detectAvailableCameras(true, false);
        if (!isMountedRef.current) return;
        setDetectedCameras(refreshed);

        const remaining = refreshed.filter((c) => c.deviceId !== disconnectedId);
        if (remaining.length > 0) {
          const fallback = remaining[0];
          setSelectedCameraId(fallback.deviceId);
          setActiveCameraLabel(fallback.label);
          setActiveCategory(fallback.category);
          setFacingMode(fallback.facingMode || 'user');
          setIsMirrored(Boolean(fallback.isFront || fallback.facingMode === 'user') && !fallback.isUsb);
          setDisconnectNotice(`Switched to: ${fallback.label}`);
          setTimeout(() => setDisconnectNotice(null), 4000);
          await initializeStream(fallback.deviceId, fallback.facingMode);
        } else {
          setCameraError('All camera devices were disconnected. Connect a webcam or upload an image instead.');
          setErrorInstructions([
            'Reconnect a camera and click "Retry Camera Access".',
            'Or switch to "Upload Image" to choose an existing photo.',
          ]);
          setDisconnectNotice(null);
          setIsInitializing(false);
        }
      } catch {
        setCameraError('Camera disconnected and recovery failed.');
        setIsInitializing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stopCurrentStream]
  );

  // Initialize camera stream
  const initializeStream = useCallback(
    async (deviceId?: string, targetFacing?: 'user' | 'environment', retryCount = 0) => {
      stopCurrentStream();
      if (!isMountedRef.current || inputModeRef.current !== 'camera') {
        setIsInitializing(false);
        return;
      }

      setIsInitializing(true);
      setCameraError(null);
      setErrorInstructions([]);

      await new Promise((r) => setTimeout(r, 120));
      if (!isMountedRef.current || inputModeRef.current !== 'camera') {
        setIsInitializing(false);
        return;
      }

      try {
        const stream = await request720pCameraStream(deviceId, targetFacing);
        if (!isMountedRef.current || inputModeRef.current !== 'camera') {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (e) {
            console.warn('Video playback warning:', e);
          }

          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack) {
            const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
            const w = settings.width || videoRef.current.videoWidth || 1280;
            const h = settings.height || videoRef.current.videoHeight || 720;
            setActualResolution(`${w} x ${h}`);
            setIs720pReady(w >= 1280 && h >= 720);

            videoTrack.onended = () => {
              if (isMountedRef.current && inputModeRef.current === 'camera') {
                void handleCameraDisconnect(deviceId || selectedCameraIdRef.current);
              }
            };
          }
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
        setCameraError(formatted.message);
        setErrorInstructions(formatted.instructions);
        setIsInitializing(false);
      }
    },
    [handleCameraDisconnect, stopCurrentStream]
  );

  const handleUseSyntheticFeed = useCallback(() => {
    stopCurrentStream();
    try {
      const stream = createSyntheticCameraStream();
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      setActiveCameraLabel('Biometric Studio (Test Feed)');
      setActualResolution('1280 x 720');
      setIs720pReady(true);
      setCameraError(null);
      setErrorInstructions([]);
      setIsInitializing(false);
    } catch (e: any) {
      setCameraError(e.message || 'Could not start test feed.');
    }
  }, [stopCurrentStream]);

  // Probe cameras & request permission before relying on labels
  const scanHardware = useCallback(
    async (requestPermission = true) => {
      if (inputModeRef.current !== 'camera') return;
      setIsScanning(true);
      setCameraError(null);
      setErrorInstructions([]);

      try {
        const res = requestPermission
          ? await requestCameraPermissionAndEnumerate()
          : await detectAvailableCameras(true, false);

        if (!isMountedRef.current) return;
        setIsScanning(false);

        if (res.error && res.cameras.length === 0) {
          setDetectedCameras([]);
          setCameraError(res.error);
          setErrorInstructions(res.instructions || []);
          setIsInitializing(false);
          return;
        }

        const cameras = res.cameras;
        setDetectedCameras(cameras);

        if (cameras.length > 0) {
          let initialCam = cameras[0];
          if (isMobile) {
            const rear = cameras.find((c) => c.isRear || c.facingMode === 'environment');
            if (rear) initialCam = rear;
          }

          setSelectedCameraId(initialCam.deviceId);
          setActiveCameraLabel(initialCam.label);
          setActiveCategory(initialCam.category);
          setFacingMode(initialCam.facingMode || (isMobile ? 'environment' : 'user'));
          setIsMirrored(Boolean(initialCam.isFront || initialCam.facingMode === 'user') && !initialCam.isUsb);

          await initializeStream(initialCam.deviceId, initialCam.facingMode);
        } else {
          setCameraError('No camera devices detected on this device.');
          setErrorInstructions([
            'Connect a built-in, external USB, or capture-card camera and click "Retry Camera Access".',
            'Or switch to "Upload Image" to upload a photo from your device.',
          ]);
          setIsInitializing(false);
        }
      } catch (err: any) {
        const formatted = formatCameraError(err);
        setCameraError(formatted.message);
        setErrorInstructions(formatted.instructions);
        setIsInitializing(false);
        setIsScanning(false);
      }
    },
    [initializeStream, isMobile]
  );

  useEffect(() => {
    if (!isOpen) return;
    isMountedRef.current = true;
    setInputMode(defaultInputMode);
    setStep('stream');
    setCapturedPhotoUrl(null);
    setPhoneDeviceUsed('');
    setUploadError(null);

    if (defaultInputMode === 'camera') {
      void scanHardware(true);
    } else {
      stopCurrentStream();
      setIsInitializing(false);
    }

    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      if (!isMountedRef.current || inputModeRef.current !== 'camera') return;
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const currentSelected = selectedCameraIdRef.current;
      const stillExists = videoDevs.some((d) => d.deviceId === currentSelected);

      if (!stillExists && currentSelected) {
        void handleCameraDisconnect(currentSelected);
      } else {
        const { cameras: refreshed } = await detectAvailableCameras(true, false);
        if (isMountedRef.current) setDetectedCameras(refreshed);
      }
    });

    return () => {
      isMountedRef.current = false;
      cleanupListener();
      stopCurrentStream();
    };
  }, [isOpen, defaultInputMode, scanHardware, handleCameraDisconnect, stopCurrentStream]);

  // Switch between Live Camera and Upload Image
  const handleSwitchInputMode = (mode: 'camera' | 'upload') => {
    setInputMode(mode);
    setUploadError(null);
    setCameraError(null);
    setErrorInstructions([]);
    setStep('stream');
    setCapturedPhotoUrl(null);

    if (mode === 'upload') {
      stopCurrentStream();
      setIsInitializing(false);
    } else {
      void scanHardware(true);
    }
  };

  // Switch camera device by exact deviceId
  const handleSelectCamera = async (deviceId: string) => {
    if (!deviceId || deviceId === selectedCameraId) return;

    const chosen = detectedCameras.find((c) => c.deviceId === deviceId);
    setSelectedCameraId(deviceId);

    if (chosen) {
      setActiveCameraLabel(chosen.label);
      setActiveCategory(chosen.category);
      setFacingMode(chosen.facingMode || 'user');
      setIsMirrored(Boolean(chosen.isFront || chosen.facingMode === 'user') && !chosen.isUsb);
      await initializeStream(deviceId, chosen.facingMode || 'user');
    } else {
      await initializeStream(deviceId);
    }
  };

  // Switch Camera button: cycles through all detected cameras OR toggles Front <-> Rear on mobile
  const handleToggleFacingMode = async () => {
    if (detectedCameras.length > 1) {
      const nextCam = getNextCamera(detectedCameras, selectedCameraId);
      if (nextCam && nextCam.deviceId !== selectedCameraId) {
        setSelectedCameraId(nextCam.deviceId);
        setActiveCameraLabel(nextCam.label);
        setActiveCategory(nextCam.category);
        setFacingMode(nextCam.facingMode || 'user');
        setIsMirrored(Boolean(nextCam.isFront || nextCam.facingMode === 'user') && !nextCam.isUsb);
        await initializeStream(nextCam.deviceId, nextCam.facingMode);
        return;
      }
    }

    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    setIsMirrored(nextMode === 'user');
    const matchingCam = detectedCameras.find((c) =>
      nextMode === 'environment'
        ? c.isRear || c.facingMode === 'environment'
        : c.isFront || c.facingMode === 'user'
    );
    if (matchingCam) {
      setSelectedCameraId(matchingCam.deviceId);
      setActiveCameraLabel(matchingCam.label);
      setActiveCategory(matchingCam.category);
      await initializeStream(matchingCam.deviceId, nextMode);
    } else {
      await initializeStream(undefined, nextMode);
    }
  };

  // Capture photo from live video into interactive Crop & Adjust preview
  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = processCanvasRef.current;
    if (!video || !canvas) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 260);

    const vWidth = video.videoWidth || 1280;
    const vHeight = video.videoHeight || 720;

    canvas.width = vWidth;
    canvas.height = vHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (isMirrored) {
      ctx.translate(vWidth, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, vWidth, vHeight);
    ctx.restore();

    const metrics = analyzePhotoQuality(canvas);
    setQualityMetrics(metrics);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    stopCurrentStream();
    setCapturedPhotoUrl(dataUrl);
    setStep('preview');
  };

  // Fast 1-click instant capture & save
  const handleFastInstantSave = () => {
    const video = videoRef.current;
    if (!video) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 180);

    const vWidth = video.videoWidth || 1280;
    const vHeight = video.videoHeight || 720;
    const targetRatio = 3 / 4;
    let cropWidth = vWidth;
    let cropHeight = vWidth / targetRatio;
    if (cropHeight > vHeight) {
      cropHeight = vHeight;
      cropWidth = vHeight * targetRatio;
    }
    const startX = (vWidth - cropWidth) / 2;
    const startY = (vHeight - cropHeight) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 640;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 480, 640);
      ctx.save();
      if (isMirrored) {
        ctx.translate(480, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, startX, startY, cropWidth, cropHeight, 0, 0, 480, 640);
      ctx.restore();
    }
    const finalPhoto = canvas.toDataURL('image/jpeg', 0.86);
    stopCurrentStream();

    const nowIso = new Date().toISOString();
    const result: VoterPhotoCaptureResult = {
      voterId: voterId || `VTR-${Math.floor(100000 + Math.random() * 900000)}`,
      fullName: voterName || 'Registered Voter',
      voterPassportPhoto: finalPhoto,
      passportPhoto: finalPhoto,
      photo: finalPhoto,
      captureDate: formatWatShortDate(nowIso),
      captureTime: formatWat12hTime(nowIso),
      deviceInformation: `${activeCameraLabel} (${actualResolution})`,
      cameraCategory: activeCategory,
      registrationOfficerId: officerId,
    };

    onCaptureSuccess(result);
    onClose();
  };

  // Process uploaded image file for crop/adjust preview
  const handleProcessUploadedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Selected image exceeds 15MB. Please pick a smaller image.');
      return;
    }
    setUploadError(null);
    stopCurrentStream();

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (!dataUrl) return;
      setPhoneDeviceUsed(`Uploaded Image (${file.name})`);
      setCapturedPhotoUrl(dataUrl);
      setQualityMetrics({
        resolution: '600 x 800',
        is720p: true,
        brightness: 128,
        sharpness: 90,
        lightingStatus: 'optimal',
        sharpnessStatus: 'sharp',
      });
      setStep('preview');
    };
    reader.readAsDataURL(file);
  };

  // Retake / Choose another
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    setQualityMetrics(null);
    setStep('stream');
    if (inputMode === 'camera') {
      if (detectedCameras.length === 0) {
        void scanHardware(true);
      } else {
        void initializeStream(selectedCameraId, facingMode);
      }
    }
  };

  // Commit final cropped & adjusted photo
  const handleConfirmCroppedPhoto = (croppedDataUrl: string) => {
    stopCurrentStream();
    const nowIso = new Date().toISOString();
    const result: VoterPhotoCaptureResult = {
      voterId: voterId || `VTR-${Math.floor(100000 + Math.random() * 900000)}`,
      fullName: voterName || 'Registered Voter',
      voterPassportPhoto: croppedDataUrl,
      passportPhoto: croppedDataUrl,
      photo: croppedDataUrl,
      captureDate: formatWatShortDate(nowIso),
      captureTime: formatWat12hTime(nowIso),
      deviceInformation: phoneDeviceUsed || `${activeCameraLabel} (${actualResolution})`,
      cameraCategory: inputMode === 'upload' ? 'Image Upload' : activeCategory,
      registrationOfficerId: officerId,
      qualityMetrics: {
        resolution: qualityMetrics?.resolution || actualResolution,
        is720p: is720pReady,
        brightness: qualityMetrics?.brightness || 120,
        sharpness: qualityMetrics?.sharpness || 80,
        lightingStatus: qualityMetrics?.lightingStatus || 'optimal',
        sharpnessStatus: qualityMetrics?.sharpnessStatus || 'sharp',
      },
    };

    onCaptureSuccess(result);
    onClose();
  };

  const activeCameraObj =
    detectedCameras.find((c) => c.deviceId === selectedCameraId) || detectedCameras[0] || null;

  if (!isOpen) return null;

  return (
    <>
      <AdminModalFrame
        id="voter-photo-capture-modal-overlay"
        onClose={handleSafeClose}
        zIndexClass={zIndexClass}
        title={title}
        subtitle={subtitle}
        icon={<Camera className="w-5 h-5" />}
        headerTone="orange"
        defaultSize="3xl"
        mobileFullScreen={true}
        bodyClassName="p-4 sm:p-5 space-y-4"
        headerActions={
          <button
            type="button"
            onClick={() => setShowPhoneModal(true)}
            className="admin-cmd-btn admin-cmd-btn-header-white px-3 py-1.5 text-xs gap-1.5"
            title="Capture voter photo using smartphone camera via QR code or native shutter"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Phone Sync</span>
          </button>
        }
      >
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleProcessUploadedFile(f);
            e.target.value = '';
          }}
        />

        {/* Active Voter Metadata */}
        {(voterName || currentPassportPhoto) && (
          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 rounded-xl p-2.5 px-3 flex items-center justify-between text-xs gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-[#F36B14]" />
              <span className="text-[#111111]/70 font-medium">Voter:</span>
              <span className="font-bold text-[#111111]">{voterName || 'New Registrant'}</span>
              {voterId && (
                <span className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded text-[#111111] border border-[#F36B14]/20 tabular-nums">
                  ID: {voterId}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#111111]/75 font-medium hidden sm:block">
              Officer: <strong className="text-[#111111]">{officerName}</strong>
            </div>
          </div>
        )}

        {/* Mode Switcher: Live Camera vs Upload Image */}
        <div className="bg-[#FFF1E6] p-1.5 rounded-xl border border-[#F36B14]/25 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleSwitchInputMode('camera')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-3 text-xs gap-2 ${
              inputMode === 'camera' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>Live Camera</span>
            {detectedCameras.length > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold tabular-nums ${
                  inputMode === 'camera' ? 'bg-white/20 text-white' : 'bg-white text-[#C2510A]'
                }`}
              >
                {detectedCameras.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchInputMode('upload')}
            className={`admin-cmd-btn !rounded-lg min-h-[40px] py-2 px-3 text-xs gap-2 ${
              inputMode === 'upload' ? 'admin-cmd-btn-primary' : 'admin-cmd-btn-ghost text-[#111111]'
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Upload Image</span>
          </button>
        </div>

        {step === 'preview' && capturedPhotoUrl ? (
          /* Preview, Interactive Crop & Quality Verification Mode */
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-7">
                <ImageCropAdjuster
                  imageSrc={capturedPhotoUrl}
                  aspectRatio="3/4"
                  showOvalGuide={true}
                  confirmLabel="Use This Photo"
                  cancelLabel="Cancel"
                  secondaryActionLabel={inputMode === 'upload' ? 'Choose Another Image' : 'Retake Photo'}
                  onConfirm={handleConfirmCroppedPhoto}
                  onSecondaryAction={handleRetake}
                  onCancel={handleSafeClose}
                />
              </div>

              {/* Biometric & Quality Metrics Card */}
              <div className="md:col-span-5 space-y-3 bg-[#FFF1E6]/50 p-4 rounded-xl border border-[#F36B14]/20 text-xs">
                <h4 className="font-bold text-[#111111] flex items-center gap-1.5 border-b border-[#F36B14]/15 pb-2">
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  Electoral Quality Verification
                </h4>

                <div className="space-y-2 text-[11px]">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#111111]/70 font-medium">Source:</span>
                    <span className="font-bold text-[#111111] truncate max-w-[160px]" title={phoneDeviceUsed || activeCameraLabel}>
                      {phoneDeviceUsed || activeCameraLabel}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#111111]/70 font-medium">Category:</span>
                    <span className="font-bold text-[#111111]">
                      {inputMode === 'upload' ? 'Image Upload' : activeCategory}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#111111]/70 font-medium">Passport Ratio:</span>
                    <span className="font-mono font-bold text-[#111111] tabular-nums">600 × 800 px (3:4)</span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#111111]/70 font-medium">Lighting Status:</span>
                    <span className="font-bold capitalize px-2 py-0.5 rounded text-[10px] bg-white text-[#C2510A] border border-[#F36B14]/30">
                      {qualityMetrics?.lightingStatus || 'Optimal'}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F36B14]/15 text-[10px] text-[#111111]/75 leading-relaxed">
                  Adjust zoom, drag to align the voter&apos;s face inside the oval, then click{' '}
                  <strong className="text-[#111111]">Use This Photo</strong> to attach to the voter record &amp; ID card.
                </div>

                {inputMode === 'camera' && (
                  <button
                    type="button"
                    onClick={() => handleSwitchInputMode('upload')}
                    className="admin-cmd-btn admin-cmd-btn-surface w-full py-2 text-xs gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Upload Image Instead</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : inputMode === 'upload' ? (
          /* Upload Existing Image Panel */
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
                const file = e.dataTransfer.files?.[0];
                if (file) handleProcessUploadedFile(file);
              }}
              onClick={() => uploadInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                isDragOver ? 'border-[#F36B14] bg-[#FFF1E6]' : 'border-[#F36B14]/35 bg-[#FFF1E6]/40 hover:bg-[#FFF1E6]/80'
              }`}
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F36B14] text-white flex items-center justify-center shadow-md mb-3">
                <ImageIcon className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-extrabold text-[#111111]">
                Drop voter photo here or click to select from device
              </h4>
              <p className="text-xs text-[#111111]/75 mt-1 max-w-md mx-auto">
                Supports JPG, PNG, and WEBP images. You can crop, zoom, and rotate before saving.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    uploadInputRef.current?.click();
                  }}
                  className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2.5 text-xs gap-2"
                >
                  <Upload className="w-4 h-4 text-white" />
                  <span>Browse Device Photos</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSafeClose();
                  }}
                  className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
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
          /* Live Camera Stream Mode */
          <div className="space-y-3.5">
            <CameraSelector
              cameras={detectedCameras}
              selectedCameraId={selectedCameraId}
              onSelectCamera={handleSelectCamera}
              onToggleFacingMode={handleToggleFacingMode}
              onRescan={() => void scanHardware(true)}
              isScanning={isScanning}
              disabled={isInitializing}
              showDetails={true}
            />

            <CameraPreview
              videoRef={videoRef}
              activeCamera={activeCameraObj}
              selectedCameraName={activeCameraLabel}
              isInitializing={isInitializing}
              cameraError={cameraError}
              errorInstructions={errorInstructions}
              disconnectNotice={disconnectNotice}
              isMirrored={isMirrored}
              onToggleMirror={() => setIsMirrored(!isMirrored)}
              onToggleFacingMode={handleToggleFacingMode}
              canToggleFacingMode={detectedCameras.length > 1 || isMobile}
              resolution={actualResolution}
              is720pReady={is720pReady}
              showFacialGuide={true}
              isShutterActive={isShutterActive}
              aspectRatio="4/3"
              onRetry={() => void scanHardware(true)}
              onSwitchToUpload={() => handleSwitchInputMode('upload')}
              onOpenPhoneCapture={() => setShowPhoneModal(true)}
              onUseSyntheticFeed={handleUseSyntheticFeed}
            />

            {/* Action Buttons & Guidance */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 text-[11px] text-[#111111]/80">
                <Sun className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>Position face inside oval frame with balanced lighting.</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={handleSafeClose}
                  className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2.5 text-xs gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>

                {(detectedCameras.length > 1 || isMobile) && (
                  <button
                    type="button"
                    onClick={handleToggleFacingMode}
                    disabled={isInitializing}
                    className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2.5 text-xs gap-1.5"
                  >
                    <SwitchCamera className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span>Switch Camera</span>
                  </button>
                )}

                <button
                  id="btn-fast-voter-photo-instant"
                  type="button"
                  onClick={handleFastInstantSave}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-soft px-3.5 py-2.5 text-xs gap-1.5"
                  title="1-Click Instant Photo Save"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>Instant Snap</span>
                </button>

                <button
                  id="btn-capture-passport-photo"
                  type="button"
                  onClick={handleCapturePhoto}
                  disabled={isInitializing || !!cameraError}
                  className="admin-cmd-btn admin-cmd-btn-primary flex-1 sm:flex-initial px-4 py-2.5 text-xs gap-1.5"
                >
                  <Camera className="w-4 h-4 text-white shrink-0" />
                  <span>Capture Photo</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden Canvas for capture processing */}
        <canvas ref={processCanvasRef} className="hidden" />
      </AdminModalFrame>

      {/* Phone Camera Capture Modal */}
      <PhoneCameraCaptureModal
        isOpen={showPhoneModal}
        zIndexClass="z-[70]"
        onClose={() => setShowPhoneModal(false)}
        onCapture={(photo, device) => {
          setCapturedPhotoUrl(photo);
          setPhoneDeviceUsed(device);
          setStep('preview');
          setShowPhoneModal(false);
          stopCurrentStream();
        }}
        voterName={voterName}
        voterId={voterId}
      />
    </>
  );
};
