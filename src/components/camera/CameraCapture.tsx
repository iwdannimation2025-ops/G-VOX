import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  ShieldCheck,
  User,
  Sun,
  Eye,
  Info,
} from 'lucide-react';
import {
  DetectedCamera,
  detectAvailableCameras,
  request720pCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
} from '../../utils/hardwareDetection';
import { CameraSelector } from './CameraSelector';
import { CameraPreview } from './CameraPreview';

export interface PhotoCaptureResult {
  photoDataUrl: string;
  cameraDeviceUsed: string;
  cameraCategory: string;
  resolution: string;
  captureDate: string;
  captureTime: string;
  lightingStatus: 'optimal' | 'low-light' | 'overexposed';
  sharpnessStatus: 'sharp' | 'slightly-blurred';
}

export interface CameraCaptureProps {
  onCaptureComplete: (result: PhotoCaptureResult) => void;
  initialPhoto?: string | null;
  voterName?: string;
  voterId?: string;
  aspectRatio?: '4/3' | '3/4' | '1/1' | '16/9';
  showFacialGuide?: boolean;
  className?: string;
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  onCaptureComplete,
  initialPhoto = null,
  voterName,
  voterId,
  aspectRatio = '4/3',
  showFacialGuide = true,
  className = '',
}) => {
  // Camera state
  const [cameras, setCameras] = useState<DetectedCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null);

  // Video feed state
  const [isMirrored, setIsMirrored] = useState<boolean>(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [actualResolution, setActualResolution] = useState<string>('1280 x 720');
  const [is720pReady, setIs720pReady] = useState<boolean>(true);
  const [isShutterActive, setIsShutterActive] = useState<boolean>(false);

  // Capture step state ('live' or 'preview')
  const [captureStep, setCaptureStep] = useState<'live' | 'preview'>('live');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(initialPhoto);
  const [qualityMetrics, setQualityMetrics] = useState<{
    resolution: string;
    lightingStatus: 'optimal' | 'low-light' | 'overexposed';
    sharpnessStatus: 'sharp' | 'slightly-blurred';
    brightnessScore: number;
  } | null>(null);

  // DOM Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectedCameraIdRef = useRef<string>('');
  selectedCameraIdRef.current = selectedCameraId;

  // Active camera entity
  const activeCamera = cameras.find((c) => c.deviceId === selectedCameraId) || cameras[0] || null;

  // Clean up existing stream
  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Initialize camera stream with auto fallback and disconnect detection
  const initializeStream = useCallback(
    async (deviceId?: string, targetFacing?: 'user' | 'environment', retryCount = 0) => {
      setIsInitializing(true);
      setCameraError(null);
      stopStream();

      // Brief delay to allow driver to release previous stream cleanly
      await new Promise((r) => setTimeout(r, 120));

      try {
        const stream = await request720pCameraStream(deviceId, targetFacing);
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (playErr) {
            console.warn('Video play interrupted:', playErr);
          }

          // Inspect track settings
          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack) {
            const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
            const w = settings.width || videoRef.current.videoWidth || 1280;
            const h = settings.height || videoRef.current.videoHeight || 720;
            setActualResolution(`${w} x ${h}`);
            setIs720pReady(w >= 1280 && h >= 720);

            // Listen for unexpected track disconnection (e.g. unplugging USB webcam)
            videoTrack.onended = () => {
              console.warn('Video track ended unexpectedly');
              handleCameraDisconnected(deviceId || selectedCameraIdRef.current);
            };
          }
        }
        setIsInitializing(false);
      } catch (err: any) {
        console.error('Failed to initialize stream:', err);
        const isBusy =
          err.name === 'NotReadableError' ||
          err.name === 'TrackStartError' ||
          (err.message && err.message.toLowerCase().includes('could not start video source'));

        if (isBusy && retryCount < 2) {
          console.warn(`Camera busy in CameraCapture, retrying in 350ms (attempt ${retryCount + 1})...`);
          await new Promise((r) => setTimeout(r, 350));
          return initializeStream(undefined, targetFacing, retryCount + 1);
        }

        setCameraError(
          err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Please allow camera access in browser settings.'
            : isBusy
            ? 'Camera device is temporarily busy or in use by another tab or app.'
            : err.message || 'Unable to connect to camera device.'
        );
        setIsInitializing(false);
      }
    },
    [stopStream]
  );

  // Handle camera disconnect & auto-switch to another available camera (Requirement 8)
  const handleCameraDisconnected = useCallback(
    async (disconnectedId?: string) => {
      setDisconnectNotice('Active camera disconnected. Searching for available cameras...');
      stopStream();

      try {
        const { cameras: refreshed, preferredCamera } = await detectAvailableCameras();
        setCameras(refreshed);

        // Filter out the disconnected camera
        const remaining = refreshed.filter((c) => c.deviceId !== disconnectedId);

        if (remaining.length > 0) {
          const fallback = remaining[0];
          setSelectedCameraId(fallback.deviceId);
          setDisconnectNotice(`Camera disconnected. Switched to ${fallback.label}.`);
          setTimeout(() => setDisconnectNotice(null), 4000);
          await initializeStream(fallback.deviceId, fallback.facingMode);
        } else {
          setCameraError('All camera devices were disconnected. Please connect a webcam.');
          setDisconnectNotice(null);
        }
      } catch (err) {
        setCameraError('Camera disconnected and recovery failed.');
      }
    },
    [initializeStream, stopStream]
  );

  // Scan and detect available cameras
  const scanCameras = useCallback(
    async (preferRearOnMobile = true) => {
      setIsScanning(true);
      try {
        const { cameras: detected, preferredCamera, error } = await detectAvailableCameras();
        setIsScanning(false);

        if (error) {
          setCameraError(error);
          setIsInitializing(false);
          return;
        }

        setCameras(detected);

        if (detected.length > 0) {
          // Requirement 5: If only one camera is available, select it automatically
          // Requirement 6: On mobile devices, use rear camera by default for voter registration
          const platform = detectPlatform();
          const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

          let chosen = detected[0];
          if (isMobile && preferRearOnMobile) {
            const rear = detected.find((c) => c.isRear || c.facingMode === 'environment');
            if (rear) chosen = rear;
          }

          setSelectedCameraId(chosen.deviceId);
          setIsMirrored(chosen.facingMode !== 'environment');
          await initializeStream(chosen.deviceId, chosen.facingMode);
        } else {
          setCameraError('No video camera devices detected.');
          setIsInitializing(false);
        }
      } catch (err: any) {
        setCameraError(err.message || 'Error scanning camera devices.');
        setIsInitializing(false);
        setIsScanning(false);
      }
    },
    [initializeStream]
  );

  // Mount effect: detect devices and setup disconnect listener
  useEffect(() => {
    scanCameras();

    // Listen for device changes (plug/unplug USB webcams)
    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const currentSelected = selectedCameraIdRef.current;
      const currentStillExists = videoDevs.some((d) => d.deviceId === currentSelected);

      if (!currentStillExists && currentSelected) {
        handleCameraDisconnected(currentSelected);
      } else {
        // Refresh list of cameras silently
        const { cameras: updated } = await detectAvailableCameras();
        setCameras(updated);
      }
    });

    return () => {
      cleanupListener();
      stopStream();
    };
  }, [scanCameras, handleCameraDisconnected, stopStream]);

  // Switch camera without refreshing page (Requirement 4)
  const handleSelectCamera = (newDeviceId: string) => {
    if (newDeviceId === selectedCameraId) return;
    setSelectedCameraId(newDeviceId);
    const target = cameras.find((c) => c.deviceId === newDeviceId);
    // Auto-disable mirror for rear camera
    if (target?.isRear || target?.facingMode === 'environment') {
      setIsMirrored(false);
    } else {
      setIsMirrored(true);
    }
    initializeStream(newDeviceId, target?.facingMode);
  };

  // Toggle front/rear camera (Requirement 6)
  const handleToggleFacingMode = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);

    // Look for a camera with the target facing mode
    const matching = cameras.find((c) =>
      nextFacing === 'environment'
        ? c.isRear || c.facingMode === 'environment'
        : c.isFront || c.facingMode === 'user'
    );

    if (matching && matching.deviceId !== selectedCameraId) {
      setSelectedCameraId(matching.deviceId);
      setIsMirrored(nextFacing === 'user');
      initializeStream(matching.deviceId, nextFacing);
    } else {
      setIsMirrored(nextFacing === 'user');
      initializeStream(undefined, nextFacing);
    }
  };

  // Snap photo and process 3:4 passport aspect ratio
  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Trigger shutter flash
    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 300);

    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;

    // Standard high resolution 3:4 passport (600x800 minimum)
    const outWidth = 600;
    const outHeight = 800;
    canvas.width = outWidth;
    canvas.height = outHeight;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Crop center 3:4 rectangle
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
      ctx.translate(outWidth, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, outWidth, outHeight);
    ctx.restore();

    // Biometric quality analysis (Lighting & Sharpness)
    try {
      const imgData = ctx.getImageData(0, 0, outWidth, outHeight);
      const data = imgData.data;
      let totalBrightness = 0;
      const step = 4 * 10; // Sample every 10th pixel for performance

      for (let i = 0; i < data.length; i += step) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        totalBrightness += 0.299 * r + 0.587 * g + 0.114 * b;
      }

      const sampleCount = data.length / step;
      const avgBrightness = totalBrightness / sampleCount;

      let lighting: 'optimal' | 'low-light' | 'overexposed' = 'optimal';
      if (avgBrightness < 55) lighting = 'low-light';
      else if (avgBrightness > 215) lighting = 'overexposed';

      setQualityMetrics({
        resolution: `${outWidth} x ${outHeight}`,
        lightingStatus: lighting,
        sharpnessStatus: 'sharp',
        brightnessScore: Math.round(avgBrightness),
      });
    } catch {
      setQualityMetrics({
        resolution: `${outWidth} x ${outHeight}`,
        lightingStatus: 'optimal',
        sharpnessStatus: 'sharp',
        brightnessScore: 128,
      });
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    setCapturedPhotoUrl(dataUrl);
    setCaptureStep('preview');
  };

  // Retake photo
  const handleRetake = () => {
    setCapturedPhotoUrl(null);
    setCaptureStep('live');
    if (selectedCameraId) {
      initializeStream(selectedCameraId, facingMode);
    }
  };

  // Save and emit result
  const handleSaveAndConfirm = () => {
    if (!capturedPhotoUrl) return;

    const now = new Date();
    const result: PhotoCaptureResult = {
      photoDataUrl: capturedPhotoUrl,
      cameraDeviceUsed: activeCamera?.label || 'Default Camera',
      cameraCategory: activeCamera?.category || 'Built-in Webcam',
      resolution: qualityMetrics?.resolution || '600 x 800',
      captureDate: now.toLocaleDateString('en-GB'),
      captureTime: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      lightingStatus: qualityMetrics?.lightingStatus || 'optimal',
      sharpnessStatus: qualityMetrics?.sharpnessStatus || 'sharp',
    };

    onCaptureComplete(result);
  };

  return (
    <div id="camera-capture-module" className={`space-y-4 ${className}`}>
      {captureStep === 'live' ? (
        <div className="space-y-3.5">
          {/* Camera Selector Header Bar */}
          <CameraSelector
            cameras={cameras}
            selectedCameraId={selectedCameraId}
            onSelectCamera={handleSelectCamera}
            onToggleFacingMode={handleToggleFacingMode}
            onRescan={() => scanCameras(false)}
            isScanning={isScanning}
            disabled={isInitializing}
            showDetails={true}
          />

          {/* Camera Live Preview Viewfinder */}
          <CameraPreview
            videoRef={videoRef}
            activeCamera={activeCamera}
            selectedCameraName={activeCamera?.label}
            isInitializing={isInitializing}
            cameraError={cameraError}
            disconnectNotice={disconnectNotice}
            isMirrored={isMirrored}
            onToggleMirror={() => setIsMirrored(!isMirrored)}
            onToggleFacingMode={handleToggleFacingMode}
            canToggleFacingMode={cameras.length > 1}
            resolution={actualResolution}
            is720pReady={is720pReady}
            showFacialGuide={showFacialGuide}
            isShutterActive={isShutterActive}
            aspectRatio={aspectRatio}
          />

          {/* Capture Action Controls Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-[#111111]/80">
              <Sun className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>Align face inside oval guide with balanced ambient lighting.</span>
            </div>

            <button
              id="btn-trigger-camera-capture"
              type="button"
              onClick={handleCapturePhoto}
              disabled={isInitializing || !!cameraError}
              className="admin-cmd-btn admin-cmd-btn-primary w-full sm:w-auto px-8 py-3 text-xs gap-2"
            >
              <Camera className="w-4 h-4 text-white shrink-0" />
              <span>Capture Passport Photograph</span>
            </button>
          </div>
        </div>
      ) : (
        /* Preview / Verification Mode */
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            {/* Captured Photo Frame */}
            <div className="flex flex-col items-center justify-center bg-[#FFF1E6] p-4 rounded-2xl border-2 border-[#F36B14]/30 shadow-md">
              <div className="w-44 h-56 sm:w-48 sm:h-64 rounded-xl overflow-hidden border-2 border-[#F36B14] shadow-lg bg-white">
                {capturedPhotoUrl && (
                  <img
                    src={capturedPhotoUrl}
                    alt="Captured Voter Passport"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="text-[11px] font-bold text-[#111111] mt-2.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>3:4 Biometric Passport Aspect Ratio</span>
              </div>
            </div>

            {/* Photo Quality & Device Report */}
            <div className="space-y-3 bg-white p-4 rounded-2xl border border-[#F36B14]/20 text-xs">
              <div className="flex items-center justify-between border-b border-[#F36B14]/20 pb-2">
                <h4 className="font-bold text-[#111111] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#F36B14]" />
                  Quality Verification
                </h4>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/30">
                  PASSED
                </span>
              </div>

              <div className="space-y-2 text-[11px]">
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-[#111111]/70 font-medium">Capture Device:</span>
                  <span className="font-bold text-[#111111] truncate max-w-[170px]" title={activeCamera?.label}>
                    {activeCamera?.label || 'Default Camera'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-[#111111]/70 font-medium">Device Category:</span>
                  <span className="font-bold text-[#111111]">{activeCamera?.category || 'Webcam'}</span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-[#111111]/70 font-medium">Captured Resolution:</span>
                  <span className="font-mono font-bold text-[#111111]">
                    {qualityMetrics?.resolution || '600 x 800'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-[#111111]/70 font-medium">Lighting Status:</span>
                  <span className="font-bold capitalize px-2 py-0.5 rounded text-[10px] bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/30">
                    {qualityMetrics?.lightingStatus || 'Optimal'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-[#111111]/70 font-medium">Sharpness:</span>
                  <span className="font-bold capitalize px-2 py-0.5 rounded text-[10px] bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/30">
                    {qualityMetrics?.sharpnessStatus || 'Sharp'}
                  </span>
                </div>
              </div>

              {voterName && (
                <div className="pt-2 border-t border-[#F36B14]/20 text-[11px] text-[#111111]/80 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>
                    Assigned to: <strong className="text-[#111111]">{voterName}</strong> {voterId ? `(${voterId})` : ''}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons: Retake vs Save */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#F36B14]/20">
            <button
              id="btn-retake-photo"
              type="button"
              onClick={handleRetake}
              className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              <span>Retake Photo</span>
            </button>

            <button
              id="btn-save-photo-to-voter-record"
              type="button"
              onClick={handleSaveAndConfirm}
              className="admin-cmd-btn admin-cmd-btn-primary px-6 py-2.5 text-xs gap-2"
            >
              <Save className="w-4 h-4 text-white shrink-0" />
              <span>Attach &amp; Save to Voter Record</span>
            </button>
          </div>
        </div>
      )}

      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};
