import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  User,
  SwitchCamera,
  FlipHorizontal,
  Check,
  Save,
  Smartphone,
  Laptop,
  Usb,
  Sun,
  Shield,
  ShieldCheck,
  RotateCcw,
  Video,
  Zap,
} from 'lucide-react';
import {
  detectAvailableCameras,
  request720pCameraStream,
  createSyntheticCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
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
  title = 'Official Voter Passport Photo Capture',
  subtitle = 'Live camera capture for official Voter ID Card & Electoral Register',
  zIndexClass = 'z-[60]',
}) => {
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
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [showPhoneModal, setShowPhoneModal] = useState<boolean>(false);
  const [phoneDeviceUsed, setPhoneDeviceUsed] = useState<string>('Phone Camera');
  const [qualityMetrics, setQualityMetrics] = useState<PhotoQualityMetrics | null>(null);

  // DOM Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const processCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const selectedCameraIdRef = useRef<string>('');
  selectedCameraIdRef.current = selectedCameraId;

  // Clean stream
  const stopCurrentStream = useCallback(() => {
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
  }, []);

  // Initialize camera stream
  const initializeStream = useCallback(
    async (deviceId?: string, targetFacing?: 'user' | 'environment', retryCount = 0) => {
      setIsInitializing(true);
      setCameraError(null);
      stopCurrentStream();

      // Brief delay to allow driver to cleanly disengage from previous stream
      await new Promise((r) => setTimeout(r, 120));

      try {
        const stream = await request720pCameraStream(deviceId, targetFacing);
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

            // Listen for unexpected track disconnection
            videoTrack.onended = () => {
              handleCameraDisconnect(deviceId || selectedCameraIdRef.current);
            };
          }
        }
        setIsInitializing(false);
      } catch (err: any) {
        console.error('Camera initialization error:', err);
        const isBusy =
          err.name === 'NotReadableError' ||
          err.name === 'TrackStartError' ||
          (err.message && err.message.toLowerCase().includes('could not start video source'));

        // Auto-retry once if source was busy (driver release race condition)
        if (isBusy && retryCount < 2) {
          console.warn(`Camera video source busy, retrying in 350ms (attempt ${retryCount + 1})...`);
          await new Promise((r) => setTimeout(r, 350));
          return initializeStream(undefined, targetFacing, retryCount + 1);
        }

        let userMsg = err.message || 'Unable to connect to camera hardware.';
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          userMsg = 'Camera permission denied. Please grant camera access in browser settings.';
        } else if (isBusy) {
          userMsg = 'Camera device is temporarily busy or reserved by another application. Click "Retry Camera" or capture from your phone.';
        }

        setCameraError(userMsg);
        setIsInitializing(false);
      }
    },
    [stopCurrentStream]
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
      setIsInitializing(false);
    } catch (e: any) {
      setCameraError(e.message || 'Could not start synthetic feed.');
    }
  }, [stopCurrentStream]);

  // Auto-switch to another camera if disconnected (Requirement 8)
  const handleCameraDisconnect = useCallback(
    async (disconnectedId?: string) => {
      setDisconnectNotice('Camera was disconnected. Switching to available camera...');
      stopCurrentStream();

      try {
        const { cameras: refreshed } = await detectAvailableCameras();
        setDetectedCameras(refreshed);

        const remaining = refreshed.filter((c) => c.deviceId !== disconnectedId);
        if (remaining.length > 0) {
          const fallback = remaining[0];
          setSelectedCameraId(fallback.deviceId);
          setActiveCameraLabel(fallback.label);
          setActiveCategory(fallback.category);
          setDisconnectNotice(`Switched to: ${fallback.label}`);
          setTimeout(() => setDisconnectNotice(null), 4000);
          await initializeStream(fallback.deviceId, fallback.facingMode);
        } else {
          setCameraError('All camera devices were disconnected. Please connect a webcam.');
          setDisconnectNotice(null);
        }
      } catch {
        setCameraError('Camera disconnected and recovery failed.');
      }
    },
    [initializeStream, stopCurrentStream]
  );

  // Probe cameras on mount
  const scanHardware = useCallback(async () => {
    setIsScanning(true);
    try {
      const { cameras, preferredCamera, error } = await detectAvailableCameras();
      setIsScanning(false);

      if (error) {
        setCameraError(error);
        setIsInitializing(false);
        return;
      }

      setDetectedCameras(cameras);

      if (cameras.length > 0) {
        const platform = detectPlatform();
        const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

        // Requirement 6: Use rear camera by default for mobile voter registration
        let initialCam = cameras[0];
        if (isMobile) {
          const rear = cameras.find((c) => c.isRear || c.facingMode === 'environment');
          if (rear) initialCam = rear;
        }

        setSelectedCameraId(initialCam.deviceId);
        setActiveCameraLabel(initialCam.label);
        setActiveCategory(initialCam.category);
        setFacingMode(initialCam.facingMode || (isMobile ? 'environment' : 'user'));
        setIsMirrored(initialCam.facingMode === 'user');

        await initializeStream(initialCam.deviceId, initialCam.facingMode);
      } else {
        setCameraError('No camera devices detected on this device.');
        setIsInitializing(false);
      }
    } catch (err: any) {
      setCameraError(err.message || 'Failed to detect video cameras.');
      setIsInitializing(false);
      setIsScanning(false);
    }
  }, [initializeStream]);

  useEffect(() => {
    if (!isOpen) return;

    scanHardware();

    // Listen for device changes (plugging in or unplugging USB webcam)
    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const currentSelected = selectedCameraIdRef.current;
      const stillExists = videoDevs.some((d) => d.deviceId === currentSelected);

      if (!stillExists && currentSelected) {
        handleCameraDisconnect(currentSelected);
      } else {
        const { cameras: refreshed } = await detectAvailableCameras();
        setDetectedCameras(refreshed);
      }
    });

    return () => {
      cleanupListener();
      stopCurrentStream();
    };
  }, [isOpen, scanHardware, handleCameraDisconnect, stopCurrentStream]);

  // Switch camera without page refresh (Requirement 4)
  const handleSelectCamera = async (deviceId: string) => {
    if (deviceId === selectedCameraId) return;

    const chosen = detectedCameras.find((c) => c.deviceId === deviceId);
    setSelectedCameraId(deviceId);

    if (chosen) {
      setActiveCameraLabel(chosen.label);
      setActiveCategory(chosen.category);
      setFacingMode(chosen.facingMode || 'user');
      setIsMirrored(chosen.facingMode !== 'environment');
      await initializeStream(deviceId, chosen.facingMode || 'user');
    } else {
      await initializeStream(deviceId);
    }
  };

  // Toggle front/rear camera (Requirement 6)
  const handleToggleFacingMode = async () => {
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

  // Capture passport photo from video element
  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = processCanvasRef.current;
    if (!video || !canvas) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 300);

    const vWidth = video.videoWidth || 1280;
    const vHeight = video.videoHeight || 720;

    // Crop to standard passport aspect ratio (3:4)
    const targetRatio = 3 / 4;
    let cropWidth = vWidth;
    let cropHeight = vWidth / targetRatio;

    if (cropHeight > vHeight) {
      cropHeight = vHeight;
      cropWidth = vHeight * targetRatio;
    }

    const startX = (vWidth - cropWidth) / 2;
    const startY = (vHeight - cropHeight) / 2;

    canvas.width = 600;
    canvas.height = 800;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (isMirrored) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, startX, startY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    // Analyze optical quality
    const metrics = analyzePhotoQuality(canvas);
    setQualityMetrics(metrics);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    setCapturedPhotoUrl(dataUrl);
    setStep('preview');
  };

  // ⚡ ULTRA-FAST 1-CLICK INSTANT CAPTURE & SAVE
  const handleFastInstantSave = () => {
    const video = videoRef.current;
    if (!video) return;

    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 200);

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
    const finalPhoto = canvas.toDataURL('image/jpeg', 0.84);
    stopCurrentStream();

    const now = new Date();
    const result: VoterPhotoCaptureResult = {
      voterId: voterId || `VTR-${Math.floor(100000 + Math.random() * 900000)}`,
      fullName: voterName || 'Registered Voter',
      voterPassportPhoto: finalPhoto,
      passportPhoto: finalPhoto,
      photo: finalPhoto,
      captureDate: now.toLocaleDateString('en-GB'),
      captureTime: now.toLocaleTimeString('en-GB'),
      deviceInformation: `${activeCameraLabel} (${actualResolution})`,
      cameraCategory: activeCategory,
      registrationOfficerId: officerId,
    };

    onCaptureSuccess(result);
    onClose();
  };

  // Retake photo
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    setQualityMetrics(null);
    setStep('stream');
    if (selectedCameraId) {
      initializeStream(selectedCameraId, facingMode);
    }
  };

  // Save and commit photo to voter record
  const handleSavePhoto = async () => {
    if (!capturedPhotoUrl) return;

    // Compress image automatically for fast uploads
    let finalPhoto = capturedPhotoUrl;
    try {
      const { optimizePassportPhoto } = await import('../../utils/imageOptimizer');
      const opt = await optimizePassportPhoto(capturedPhotoUrl);
      finalPhoto = opt.optimizedBase64;
    } catch (e) {
      console.warn('Compression fallback:', e);
    }

    const now = new Date();
    const result: VoterPhotoCaptureResult = {
      voterId: voterId || `VTR-${Math.floor(100000 + Math.random() * 900000)}`,
      fullName: voterName || 'Registered Voter',
      voterPassportPhoto: finalPhoto,
      passportPhoto: finalPhoto,
      photo: finalPhoto,
      captureDate: now.toLocaleDateString('en-GB'),
      captureTime: now.toLocaleTimeString('en-GB'),
      deviceInformation: phoneDeviceUsed || `${activeCameraLabel} (${actualResolution})`,
      cameraCategory: activeCategory,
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

  const activeCameraObj = detectedCameras.find((c) => c.deviceId === selectedCameraId) || detectedCameras[0] || null;

  if (!isOpen) return null;

  return (
    <>
      <AdminModalFrame
        id="voter-photo-capture-modal-overlay"
        onClose={onClose}
        zIndexClass={zIndexClass}
        title={title}
        subtitle={subtitle}
        icon={<Camera className="w-5 h-5" />}
        headerTone="orange"
        defaultSize="2xl"
        bodyClassName="p-4 sm:p-5 space-y-4"
        headerActions={
          <button
            type="button"
            onClick={() => setShowPhoneModal(true)}
            className="admin-cmd-btn admin-cmd-btn-header-white px-3.5 py-1.5 text-xs gap-1.5"
            title="Capture voter photo using smartphone camera via instant QR Code or native shutter"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Capture from Phone</span>
            <span className="sm:hidden">Phone</span>
          </button>
        }
      >
          {/* Active Voter Metadata */}
          {voterName && (
            <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/20 rounded-xl p-2.5 px-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-[#F36B14]" />
                <span className="text-[#111111]/70 font-medium">Voter:</span>
                <span className="font-bold text-[#111111]">{voterName}</span>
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

          {step === 'stream' ? (
            <div className="space-y-3.5">
              <CameraSelector
                cameras={detectedCameras}
                selectedCameraId={selectedCameraId}
                onSelectCamera={handleSelectCamera}
                onToggleFacingMode={handleToggleFacingMode}
                onRescan={scanHardware}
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
                disconnectNotice={disconnectNotice}
                isMirrored={isMirrored}
                onToggleMirror={() => setIsMirrored(!isMirrored)}
                onToggleFacingMode={handleToggleFacingMode}
                canToggleFacingMode={detectedCameras.length > 1}
                resolution={actualResolution}
                is720pReady={is720pReady}
                showFacialGuide={true}
                isShutterActive={isShutterActive}
                aspectRatio="4/3"
                onRetry={() => initializeStream(selectedCameraId, facingMode)}
                onOpenPhoneCapture={() => setShowPhoneModal(true)}
                onUseSyntheticFeed={handleUseSyntheticFeed}
              />

              {/* Action Buttons & Guidance */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5 text-[11px] text-[#111111]/80">
                  <Sun className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Position face upright within oval frame. Ensure neutral lighting.</span>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    id="btn-fast-voter-photo-instant"
                    type="button"
                    onClick={handleFastInstantSave}
                    disabled={isInitializing || !!cameraError}
                    className="admin-cmd-btn admin-cmd-btn-soft flex-1 sm:flex-initial px-4 py-2.5 text-xs gap-1.5"
                    title="1-Click Instant Photo Save"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>Instant Fast Snap</span>
                  </button>

                  <button
                    id="btn-capture-passport-photo"
                    type="button"
                    onClick={handleCapturePhoto}
                    disabled={isInitializing || !!cameraError}
                    className="admin-cmd-btn admin-cmd-btn-primary flex-1 sm:flex-initial px-4 py-2.5 text-xs gap-1.5"
                  >
                    <Camera className="w-4 h-4 text-white shrink-0" />
                    <span>Snap &amp; Preview</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Preview & Quality Verification Mode */
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                {/* Captured Photo Frame */}
                <div className="flex flex-col items-center justify-center bg-[#FFF1E6] p-4 rounded-2xl border border-[#F36B14]/30">
                  <div className="w-44 h-56 sm:w-48 sm:h-64 rounded-xl overflow-hidden border-2 border-[#F36B14] shadow-lg bg-white">
                    {capturedPhotoUrl && (
                      <img
                        src={capturedPhotoUrl}
                        alt="Captured Voter Passport"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-[#111111] font-mono mt-2 flex items-center gap-1.5 tabular-nums font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14]" />
                    Standard 3:4 Passport Aspect Ratio
                  </span>
                </div>

                {/* Biometric & Quality Metrics Card */}
                <div className="space-y-3 bg-[#FFF1E6]/50 p-4 rounded-xl border border-[#F36B14]/20 text-xs">
                  <h4 className="font-bold text-[#111111] flex items-center gap-1.5 border-b border-[#F36B14]/15 pb-2">
                    <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                    Electoral Quality Verification
                  </h4>

                  <div className="space-y-2 text-[11px]">
                    <div className="flex justify-between items-center">
                      <span className="text-[#111111]/70 font-medium">Capture Device:</span>
                      <span className="font-bold text-[#111111] truncate max-w-[150px]" title={activeCameraLabel}>
                        {activeCameraLabel}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-[#111111]/70 font-medium">Device Category:</span>
                      <span className="font-bold text-[#111111]">{activeCategory}</span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-[#111111]/70 font-medium">Resolution:</span>
                      <span className="font-mono font-bold text-[#111111] tabular-nums">
                        {qualityMetrics?.resolution || '600 x 800'}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-[#111111]/70 font-medium">Lighting Status:</span>
                      <span className="font-bold capitalize px-2 py-0.5 rounded text-[10px] bg-white text-[#C2510A] border border-[#F36B14]/30">
                        {qualityMetrics?.lightingStatus || 'Optimal'}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-[#111111]/70 font-medium">Sharpness:</span>
                      <span className="font-bold capitalize px-2 py-0.5 rounded text-[10px] bg-white text-[#111111] border border-[#F36B14]/25">
                        {qualityMetrics?.sharpnessStatus || 'Sharp'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#F36B14]/15 text-[10px] text-[#111111]/75">
                    This photo is securely attached to the voter identification profile and official voter register.
                  </div>
                </div>
              </div>

              {/* Action Buttons: Retake vs Save */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#F36B14]/15">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                  <span>Retake Photo</span>
                </button>
                <button
                  id="btn-save-voter-passport-photo"
                  type="button"
                  onClick={handleSavePhoto}
                  className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2.5 text-xs gap-2"
                >
                  <Save className="w-4 h-4 text-white shrink-0" />
                  <span>Attach &amp; Save to Voter Record</span>
                </button>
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
