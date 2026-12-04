import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useVoting } from '../../context/VotingContext';
import { Voter } from '../../types';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import { VoterPhotoCaptureModal, VoterPhotoCaptureResult } from './VoterPhotoCaptureModal';
import {
  detectAvailableCameras,
  request720pCameraStream,
  createSyntheticCameraStream,
  setupDeviceDisconnectListener,
  detectPlatform,
  DetectedCamera,
  formatCameraDropdownLabel,
} from '../../utils/hardwareDetection';
import { CameraSelector } from '../camera/CameraSelector';
import { ProfessionalCameraCapture } from '../camera/ProfessionalCameraCapture';
import { PhoneCameraCaptureModal } from '../camera/PhoneCameraCaptureModal';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { analyzePhotoQuality, PhotoQualityMetrics } from '../../utils/photoQualityEngine';
import { optimizePassportPhoto, optimizePassportFile, fastCaptureVideoFrame } from '../../utils/imageOptimizer';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Printer,
  Check,
  MessageSquare,
  User,
  KeyRound,
  Eye,
  EyeOff,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Layers,
  ArrowRight,
  Shield,
  Smartphone,
  Laptop,
  Usb,
  Maximize2,
  Sun,
  Upload,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  Save,
  FolderUp,
  HardDrive,
  Zap,
  QrCode,
  Copy,
} from 'lucide-react';
import QRCodeLib from 'qrcode';
import { generateShortVoterId, updateVoterIdInitial } from '../../utils/voterIdGenerator';
import { downloadVoterPdf, sendVoterPdfViaWhatsApp } from '../../utils/voterPdfGenerator';
import { prepareAndPrintVoterCard } from '../../utils/voterCardPrint';
import { FileText } from 'lucide-react';

interface VoterRegistrationModalProps {
  onClose: () => void;
  onRegisteredSuccess?: (voter: Voter, pin: string) => void;
}

export const VoterRegistrationModal: React.FC<VoterRegistrationModalProps> = ({
  onClose,
  onRegisteredSuccess,
}) => {
  const { registerVoter, voters, election, authSession } = useVoting();

  // Step / Mode: 'form' | 'success'
  const [viewState, setViewState] = useState<'form' | 'success'>('form');
  const [createdVoter, setCreatedVoter] = useState<Voter | null>(null);
  const [savedPin, setSavedPin] = useState<string>('');

  // Form Fields
  const [voterId, setVoterId] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [dateOfBirth, setDateOfBirth] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [department, setDepartment] = useState<string>(
    election?.departments?.[0] || 'General Electoral Roll'
  );
  const [voterPin, setVoterPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);

  // Passport Photo & Camera State
  const [passportPhoto, setPassportPhoto] = useState<string>('');
  const [cameraDeviceUsed, setCameraDeviceUsed] = useState<string>('Device Camera');
  const [isLiveCameraActive, setIsLiveCameraActive] = useState<boolean>(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState<boolean>(false);
  const [detectedCameras, setDetectedCameras] = useState<DetectedCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoQuality, setPhotoQuality] = useState<PhotoQualityMetrics | null>(null);
  const [fastCaptureSuccess, setFastCaptureSuccess] = useState<boolean>(false);
  const [isShutterActive, setIsShutterActive] = useState<boolean>(false);

  // Photo capture mode tabs: 'system' (Webcam) | 'external' (USB/DSLR) | 'phone' (QR & Mobile) | 'upload' (Storage)
  const [activePhotoTab, setActivePhotoTab] = useState<'system' | 'external' | 'phone' | 'upload'>('system');
  const [autoDetectionNotice, setAutoDetectionNotice] = useState<string>('');
  const [isSearchingCameras, setIsSearchingCameras] = useState<boolean>(false);
  const [pendingPreviewPhoto, setPendingPreviewPhoto] = useState<string | null>(null);
  const [pendingSourceInfo, setPendingSourceInfo] = useState<string>('');
  const [isCompressingPhoto, setIsCompressingPhoto] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [showProCameraStudio, setShowProCameraStudio] = useState<boolean>(false);
  const [showPhoneCameraModal, setShowPhoneCameraModal] = useState<boolean>(false);
  
  // Phone Camera Wireless QR & Direct Mobile capture state
  const [phoneSyncSessionId, setPhoneSyncSessionId] = useState<string>(() => `sync-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
  const [phoneQrCodeUrl, setPhoneQrCodeUrl] = useState<string>('');
  const [isWaitingPhoneSync, setIsWaitingPhoneSync] = useState<boolean>(false);
  const [phoneSyncCopied, setPhoneSyncCopied] = useState<boolean>(false);
  const directPhoneCameraInputRef = useRef<HTMLInputElement | null>(null);
  const phonePollIntervalRef = useRef<any>(null);
  const selectedCameraIdRef = useRef<string>(selectedCameraId);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // UI state
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [whatsAppNotice, setWhatsAppNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Auto-generate short professional Voter ID in format VTR-1001D
  const generateNewVoterId = useCallback((nameInput?: string) => {
    const targetName = typeof nameInput === 'string' ? nameInput : fullName;
    const newId = generateShortVoterId(targetName, voters);
    setVoterId(newId);
  }, [fullName, voters]);

  // Handle Full Name change with real-time Voter ID initial sync
  const handleFullNameChange = (newName: string) => {
    setFullName(newName);
    setVoterId((curr) => updateVoterIdInitial(curr, newName));
  };

  // Calculate maximum eligible date of birth (must be at least 18 years old today)
  const maxEligibleDob = useMemo(() => {
    const today = new Date();
    const d = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
    return d.toISOString().split('T')[0];
  }, []);

  // Compute voter age from dateOfBirth
  const voterAge = useMemo(() => {
    if (!dateOfBirth) return null;
    const dob = new Date(dateOfBirth);
    if (isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return age;
  }, [dateOfBirth]);

  // Auto-generate 6-digit PIN
  const generateNewPin = useCallback(() => {
    const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
    setVoterPin(randomPin);
  }, []);

  useEffect(() => {
    generateNewVoterId();
    generateNewPin();
  }, [generateNewVoterId, generateNewPin]);

  // Stop embedded camera stream
  const stopEmbeddedStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsLiveCameraActive(false);
  }, []);

  // Start embedded camera
  const startEmbeddedCamera = useCallback(
    async (deviceId?: string) => {
      setCameraError(null);
      stopEmbeddedStream();

      // Pause briefly for hardware driver to release previous stream cleanly
      await new Promise((r) => setTimeout(r, 120));

      try {
        const platform = detectPlatform();
        const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';
        const targetFacing = isMobile ? 'environment' : 'user';

        const stream = await request720pCameraStream(deviceId, targetFacing);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (e) {
            console.warn('Playback error:', e);
          }
          const track = stream.getVideoTracks()[0];
          setCameraDeviceUsed(track?.label || 'Live Camera');

          // Handle unexpected disconnection
          track.onended = () => {
            setCameraError('Camera was disconnected. Searching for available cameras...');
            stopEmbeddedStream();
            detectAvailableCameras().then(({ cameras }) => {
              setDetectedCameras(cameras);
              if (cameras.length > 0) {
                const nextCam = cameras[0];
                setSelectedCameraId(nextCam.deviceId);
                startEmbeddedCamera(nextCam.deviceId);
              }
            });
          };
        }
        setIsLiveCameraActive(true);
      } catch (err: any) {
        const isBusy =
          err.name === 'NotReadableError' ||
          err.name === 'TrackStartError' ||
          (err.message && err.message.toLowerCase().includes('could not start video source'));

        setCameraError(
          err.name === 'NotAllowedError'
            ? 'Camera permission denied. Please allow camera access in browser settings.'
            : isBusy
            ? 'Camera is temporarily busy or reserved by another application. Click "Retry Camera", "Simulated Feed", or use "Gallery / Storage".'
            : `Camera notice: ${err.message || 'Unable to connect to camera.'}`
        );
        setIsLiveCameraActive(false);
      }
    },
    [stopEmbeddedStream]
  );

  // Fallback simulated camera feed for environments without hardware webcams or when locked
  const startSyntheticCamera = useCallback(() => {
    stopEmbeddedStream();
    try {
      const stream = createSyntheticCameraStream();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
        setCameraDeviceUsed('Biometric Studio (Simulated Feed)');
      }
      setCameraError(null);
      setIsLiveCameraActive(true);
    } catch (e: any) {
      setCameraError(e.message || 'Could not start simulated feed.');
    }
  }, [stopEmbeddedStream]);

  // Keep selectedCameraIdRef in sync
  useEffect(() => {
    selectedCameraIdRef.current = selectedCameraId;
  }, [selectedCameraId]);

  // Initialize hardware camera detection with automatic search and prioritization:
  // External USB Camera > Mobile Rear Camera > System Built-in Webcam
  useEffect(() => {
    let isMounted = true;
    const probe = async () => {
      setIsSearchingCameras(true);
      const { cameras, preferredCamera, error } = await detectAvailableCameras();
      if (!isMounted) return;
      setIsSearchingCameras(false);
      if (error) {
        setCameraError(error);
        return;
      }
      setDetectedCameras(cameras);
      if (cameras.length > 0) {
        const chosen = preferredCamera || cameras[0];
        setSelectedCameraId(chosen.deviceId);
        setCameraDeviceUsed(chosen.label || 'Auto-Selected Camera');
        setFacingMode(chosen.facingMode || (chosen.isRear ? 'environment' : 'user'));
        
        let notice = 'System Camera Auto-Selected';
        if (chosen.isUsb || chosen.sourceType === 'external') {
          notice = `External USB Camera: ${chosen.label}`;
          setActivePhotoTab('external');
        } else if (chosen.isRear) {
          notice = `Phone Rear Camera: ${chosen.label}`;
          setActivePhotoTab('system');
        } else {
          notice = `System Camera: ${chosen.label}`;
          setActivePhotoTab('system');
        }
        setAutoDetectionNotice(notice);
      }
    };
    probe();

    // Listen for dynamic hardware changes (plugging in or unplugging USB webcam)
    const cleanupListener = setupDeviceDisconnectListener(async (devices) => {
      const videoDevs = devices.filter((d) => d.kind === 'videoinput');
      const { cameras: refreshed, preferredCamera } = await detectAvailableCameras();
      setDetectedCameras(refreshed);

      const currentSelected = selectedCameraIdRef.current;
      // Auto-detect if a new external USB camera was connected!
      const externalCam = refreshed.find((c) => c.isUsb || c.sourceType === 'external');
      const previouslyHadExternal = detectedCameras.some((c) => c.isUsb || c.sourceType === 'external');

      if (externalCam && !previouslyHadExternal) {
        setSelectedCameraId(externalCam.deviceId);
        setCameraDeviceUsed(externalCam.label);
        setAutoDetectionNotice(`External USB Camera: ${externalCam.label}`);
        setActivePhotoTab('external');
        if (isLiveCameraActive) {
          startEmbeddedCamera(externalCam.deviceId);
        }
      } else if (!videoDevs.some((d) => d.deviceId === currentSelected) && refreshed.length > 0) {
        const fallback = preferredCamera || refreshed[0];
        setSelectedCameraId(fallback.deviceId);
        setCameraDeviceUsed(fallback.label);
        setAutoDetectionNotice(`Auto-Selected: ${fallback.label}`);
        if (isLiveCameraActive) {
          startEmbeddedCamera(fallback.deviceId);
        }
      }
    });

    return () => {
      isMounted = false;
      cleanupListener();
      stopEmbeddedStream();
    };
  }, [stopEmbeddedStream, isLiveCameraActive, startEmbeddedCamera, detectedCameras]);

  // Phone Camera Wireless Sync Engine & QR Code generator
  useEffect(() => {
    if (activePhotoTab !== 'phone') {
      if (phonePollIntervalRef.current) {
        clearInterval(phonePollIntervalRef.current);
        phonePollIntervalRef.current = null;
      }
      return;
    }

    const newSession = `sync-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    setPhoneSyncSessionId(newSession);
    setIsWaitingPhoneSync(true);

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const syncUrl = `${origin}/?phoneCaptureSession=${newSession}`;

    QRCodeLib.toDataURL(syncUrl, {
      width: 260,
      margin: 2,
      color: {
        dark: '#F36B14',
        light: '#ffffff',
      },
    })
      .then((dataUri) => setPhoneQrCodeUrl(dataUri))
      .catch((err) => console.warn('QR Code generation error:', err));

    fetch('/api/photo-sync/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: newSession }),
    }).catch(() => {});

    if (phonePollIntervalRef.current) clearInterval(phonePollIntervalRef.current);
    phonePollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/photo-sync/check/${newSession}`);
        const data = await res.json();
        if (data.success && data.hasPhoto && data.photo) {
          setIsWaitingPhoneSync(false);
          setPendingPreviewPhoto(data.photo);
          setPendingSourceInfo(data.device || 'Phone Camera (Wireless Sync)');
          if (phonePollIntervalRef.current) clearInterval(phonePollIntervalRef.current);
          setActivePhotoTab('system');
        }
      } catch {
        // silent check
      }
    }, 1500);

    return () => {
      if (phonePollIntervalRef.current) {
        clearInterval(phonePollIntervalRef.current);
        phonePollIntervalRef.current = null;
      }
    };
  }, [activePhotoTab]);

  // Direct Phone/Tablet Camera capture handler
  const handleDirectPhoneCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsCompressingPhoto(true);
      const optimized = await optimizePassportFile(file);
      setPendingPreviewPhoto(optimized.optimizedBase64);
      setPendingSourceInfo('Mobile Phone Camera (Direct)');
      setActivePhotoTab('system');
    } catch (err: any) {
      setUploadError(err.message || 'Could not process captured photo.');
    } finally {
      setIsCompressingPhoto(false);
      if (directPhoneCameraInputRef.current) directPhoneCameraInputRef.current.value = '';
    }
  };

  // Switch camera live without refreshing the page
  const handleSwitchCamera = useCallback(async () => {
    if (detectedCameras.length <= 1) return;
    const currentIndex = detectedCameras.findIndex((c) => c.deviceId === selectedCameraId);
    const nextIndex = (currentIndex + 1) % detectedCameras.length;
    const nextCam = detectedCameras[nextIndex];
    if (nextCam) {
      setSelectedCameraId(nextCam.deviceId);
      setCameraDeviceUsed(nextCam.label);
      if (isLiveCameraActive) {
        await startEmbeddedCamera(nextCam.deviceId);
      }
    }
  }, [detectedCameras, selectedCameraId, isLiveCameraActive, startEmbeddedCamera]);

  const handleSelectCameraId = useCallback(
    async (camId: string) => {
      setSelectedCameraId(camId);
      const found = detectedCameras.find((c) => c.deviceId === camId);
      if (found) {
        setCameraDeviceUsed(found.label);
      }
      if (isLiveCameraActive) {
        await startEmbeddedCamera(camId);
      }
    },
    [detectedCameras, isLiveCameraActive, startEmbeddedCamera]
  );

  const handleRescanCameras = useCallback(async () => {
    setCameraError(null);
    const { cameras, error } = await detectAvailableCameras();
    if (error) {
      setCameraError(error);
      return;
    }
    setDetectedCameras(cameras);
    if (cameras.length > 0 && !cameras.some((c) => c.deviceId === selectedCameraId)) {
      setSelectedCameraId(cameras[0].deviceId);
      if (isLiveCameraActive) {
        startEmbeddedCamera(cameras[0].deviceId);
      }
    }
  }, [selectedCameraId, isLiveCameraActive, startEmbeddedCamera]);

  // Switch to System Built-in Camera tab
  const handleSelectSystemCameraTab = useCallback(() => {
    setActivePhotoTab('system');
    setPendingPreviewPhoto(null);
    const systemCam =
      detectedCameras.find((c) => !c.isUsb && c.sourceType !== 'external') ||
      detectedCameras[0];
    if (systemCam) {
      setSelectedCameraId(systemCam.deviceId);
      setCameraDeviceUsed(systemCam.label);
      setAutoDetectionNotice(`System Camera: ${systemCam.label}`);
      startEmbeddedCamera(systemCam.deviceId);
    } else {
      startEmbeddedCamera(selectedCameraId);
    }
  }, [detectedCameras, selectedCameraId, startEmbeddedCamera]);

  // Switch to External USB Camera tab
  const handleSelectExternalCameraTab = useCallback(() => {
    setActivePhotoTab('external');
    setPendingPreviewPhoto(null);
    const externalCam = detectedCameras.find(
      (c) => c.isUsb || c.sourceType === 'external'
    );
    if (externalCam) {
      setSelectedCameraId(externalCam.deviceId);
      setCameraDeviceUsed(externalCam.label);
      setAutoDetectionNotice(`External USB Camera: ${externalCam.label}`);
      startEmbeddedCamera(externalCam.deviceId);
    } else {
      stopEmbeddedStream();
      setAutoDetectionNotice('No external USB camera detected yet');
    }
  }, [detectedCameras, startEmbeddedCamera, stopEmbeddedStream]);

  // Dynamic Scan for External USB Cameras
  const handleScanForExternal = useCallback(async () => {
    setIsSearchingCameras(true);
    const { cameras } = await detectAvailableCameras(true);
    setIsSearchingCameras(false);
    setDetectedCameras(cameras);
    const externalCam = cameras.find((c) => c.isUsb || c.sourceType === 'external');
    if (externalCam) {
      setSelectedCameraId(externalCam.deviceId);
      setCameraDeviceUsed(externalCam.label);
      setAutoDetectionNotice(`External USB Camera: ${externalCam.label}`);
      startEmbeddedCamera(externalCam.deviceId);
    }
  }, [startEmbeddedCamera]);

  // ⚡ ULTRA-FAST 1-CLICK INSTANT CAPTURE (Sub-20ms)
  // Direct single-pass canvas render & instant save to voter record
  const handleFastInstantCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    // Optical shutter flash feedback
    setIsShutterActive(true);
    setTimeout(() => setIsShutterActive(false), 120);

    try {
      const { dataUrl } = fastCaptureVideoFrame(video, {
        isMirrored: facingMode === 'user',
        outWidth: 480,
        outHeight: 640,
        quality: 0.85,
      });

      setPassportPhoto(dataUrl);
      setCameraDeviceUsed(cameraDeviceUsed || 'Instant High-Speed Capture');
      setPendingPreviewPhoto(null);
      setFastCaptureSuccess(true);
      setTimeout(() => setFastCaptureSuccess(false), 3500);
      stopEmbeddedStream();
    } catch (err) {
      console.warn('Fast capture fallback:', err);
      handleCaptureEmbedded();
    }
  }, [facingMode, cameraDeviceUsed, stopEmbeddedStream]);

  // Capture snapshot from embedded camera and enter preview state before saving
  const handleCaptureEmbedded = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = 600;
    canvas.height = 800;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Crop center 3:4 portrait
    const vW = video.videoWidth || 1280;
    const vH = video.videoHeight || 720;
    const targetRatio = 3 / 4;
    let cW = vW;
    let cH = vW / targetRatio;
    if (cH > vH) {
      cH = vH;
      cW = vH * targetRatio;
    }
    const sX = (vW - cW) / 2;
    const sY = (vH - cH) / 2;

    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sX, sY, cW, cH, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    const metrics = analyzePhotoQuality(canvas);
    setPhotoQuality(metrics);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setPendingPreviewPhoto(dataUrl);
    setPendingSourceInfo(cameraDeviceUsed || 'Live Camera');
    stopEmbeddedStream();
  };

  // Accept & save captured/uploaded photo with automatic compression
  const handleAcceptPendingPhoto = async () => {
    if (!pendingPreviewPhoto) return;
    try {
      setIsCompressingPhoto(true);
      const optimized = await optimizePassportPhoto(pendingPreviewPhoto);
      setPassportPhoto(optimized.optimizedBase64);
      setCameraDeviceUsed(pendingSourceInfo || 'Captured Passport Photograph');
      setPendingPreviewPhoto(null);
      stopEmbeddedStream();
    } catch (err: any) {
      console.warn('Photo compression warning:', err);
      setPassportPhoto(pendingPreviewPhoto);
      setCameraDeviceUsed(pendingSourceInfo || 'Captured Passport Photograph');
      setPendingPreviewPhoto(null);
      stopEmbeddedStream();
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  // Retake photo: discard preview and restart camera if on camera tab
  const handleRetakePendingPhoto = () => {
    setPendingPreviewPhoto(null);
    if (activePhotoTab === 'system' || activePhotoTab === 'external') {
      startEmbeddedCamera(selectedCameraId);
    }
  };

  // Process uploaded file (supports JPG, JPEG, PNG, WEBP from phone/tablet gallery or computer storage)
  const processUploadedFile = async (file: File) => {
    setUploadError(null);
    const validExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    const ext = file.name.split('.').pop()?.toLowerCase();
    const validMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

    if (!validMimes.includes(file.type.toLowerCase()) && !validExtensions.includes(ext || '')) {
      setUploadError('Invalid format. Please select an image in JPG, JPEG, PNG, or WEBP format.');
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setUploadError('File exceeds 20MB limit. Please select a smaller photo.');
      return;
    }

    try {
      setIsCompressingPhoto(true);
      const optimized = await optimizePassportFile(file);
      setPendingPreviewPhoto(optimized.optimizedBase64);
      const platform = detectPlatform();
      const deviceLabel =
        platform === 'android' || platform === 'ios'
          ? 'Mobile Gallery'
          : platform === 'tablet'
          ? 'Tablet Gallery'
          : 'Computer Storage';
      setPendingSourceInfo(`${deviceLabel} (${file.name})`);
    } catch (err: any) {
      setUploadError(err.message || 'Failed to process photograph.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
  };

  // Handle modal capture result
  const handleModalCaptureSuccess = (res: VoterPhotoCaptureResult) => {
    setPassportPhoto(res.passportPhoto);
    setCameraDeviceUsed(res.deviceInformation);
    setPendingPreviewPhoto(null);
  };

  // Submit registration form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // Validation
    const cleanName = fullName.trim();
    if (!cleanName) {
      setValidationError('Please enter the voter’s full legal name.');
      return;
    }
    if (cleanName.length < 3) {
      setValidationError('Full name must be at least 3 characters.');
      return;
    }

    const cleanVoterId = voterId.trim();
    if (!cleanVoterId) {
      setValidationError('Voter ID is required.');
      return;
    }

    // Check duplicate Voter ID in state
    const duplicateId = voters?.some(
      (v) => v.voterId?.trim().toLowerCase() === cleanVoterId.toLowerCase()
    );
    if (duplicateId) {
      setValidationError(`Voter ID "${cleanVoterId}" is already registered in the electoral roll.`);
      return;
    }

    // Validate Date of Birth and Minimum 18 Years Eligibility
    if (!dateOfBirth) {
      setValidationError('Date of birth is required. A citizen must be at least 18 years of age to register.');
      return;
    }

    if (voterAge !== null && voterAge < 18) {
      setValidationError(
        `Registration Prohibited: Under electoral law, a citizen must be at least 18 years old to register to vote. The entered date of birth corresponds to ${voterAge} years of age.`
      );
      return;
    }

    // Validate phone if provided
    const cleanPhone = phoneNumber.trim();
    if (cleanPhone && !isValidNigerianPhone(cleanPhone)) {
      setValidationError('Please enter a valid phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    // Passport Photo is strictly required
    if (!passportPhoto) {
      setValidationError(
        'Voter passport photograph is required. Please capture a live photo using the camera or upload from device gallery/storage.'
      );
      return;
    }

    // Validate PIN
    const cleanPin = voterPin.trim();
    if (!cleanPin || cleanPin.length !== 6 || !/^\d{6}$/.test(cleanPin)) {
      setValidationError('Voting PIN must be an exact 6-digit number.');
      return;
    }

    setIsSubmitting(true);

    try {
      const nowIso = new Date().toISOString();
      const officerName =
        authSession?.user?.name || (authSession?.role === 'staff' ? 'Registration Staff' : 'System Administrator');

      // High-performance client-side photo compression & thumbnail generation
      const optimizedPhotoData = await optimizePassportPhoto(passportPhoto);

      const result = await registerVoter({
        voterId: cleanVoterId,
        fullName: cleanName,
        name: cleanName,
        gender,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth).toISOString() : undefined,
        phoneNumber: cleanPhone ? formatNigerianPhone(cleanPhone) : '',
        phone: cleanPhone ? formatNigerianPhone(cleanPhone) : '',
        email: email.trim().toLowerCase(),
        address: address.trim(),
        department: department.trim() || 'General Electoral Roll',
        voterPassportPhoto: optimizedPhotoData.optimizedBase64,
        passportPhoto: optimizedPhotoData.optimizedBase64,
        photo: optimizedPhotoData.optimizedBase64,
        photoThumbnail: optimizedPhotoData.thumbnailBase64,
        cameraDeviceUsed,
        cameraType: cameraDeviceUsed,
        voterPin: cleanPin,
        pin: cleanPin,
        status: 'registered',
        registrationDate: nowIso,
        registrationOfficer: officerName,
        registeredByStaffName: officerName,
      } as any);

      setCreatedVoter(result.voter);
      setSavedPin(result.plainPin || cleanPin);
      setViewState('success');

      if (onRegisteredSuccess) {
        onRegisteredSuccess(result.voter, result.plainPin || cleanPin);
      }
    } catch (err: any) {
      setValidationError(err.message || 'Failed to complete voter registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [printError, setPrintError] = useState<string | null>(null);

  const handlePrintSlip = async () => {
    if (!createdVoter || isPreparingPrint) return;
    setPrintError(null);
    try {
      await prepareAndPrintVoterCard({
        elementId: 'printable-reg-voter-card',
        requiredFields: [
          { label: 'Voter Name', value: createdVoter.fullName || createdVoter.name },
          { label: 'Voter ID', value: createdVoter.voterId },
        ],
        onPreparingChange: setIsPreparingPrint,
      });
    } catch (err: any) {
      console.error('Failed to prepare voter card for printing:', err);
      setPrintError(
        err?.message ||
          'Unable to open the browser print dialog. Please ensure printing is allowed and try again.'
      );
      setIsPreparingPrint(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!createdVoter) return;
    try {
      setIsGeneratingPdf(true);
      await downloadVoterPdf({
        voter: createdVoter,
        plainPin: savedPin,
        electionTitle: election?.title || 'GENERAL ELECTIONS',
        organization: election?.organization || 'G-VOX APPLICATION',
        sourceElementId: 'printable-reg-voter-card',
      });
    } catch (err) {
      console.error('Failed to generate PDF document:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!createdVoter) return;
    try {
      setIsGeneratingPdf(true);
      const recipientPhone = createdVoter.phoneNumber || createdVoter.phone || 'Registered Contact';
      setWhatsAppNotice(`Generating official PDF slip and opening WhatsApp for ${recipientPhone}...`);

      await sendVoterPdfViaWhatsApp({
        voter: createdVoter,
        plainPin: savedPin,
        electionTitle: election?.title || 'GENERAL ELECTIONS',
        organization: election?.organization || 'G-VOX APPLICATION',
        sourceElementId: 'printable-reg-voter-card',
      });

      setWhatsAppNotice(`Official accreditation PDF document prepared & dispatched to ${recipientPhone}.`);
      setTimeout(() => setWhatsAppNotice(null), 8000);
    } catch (err) {
      console.error('Failed to send voter PDF via WhatsApp:', err);
      setWhatsAppNotice('Unable to dispatch WhatsApp document. The PDF has been downloaded locally.');
      setTimeout(() => setWhatsAppNotice(null), 6000);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleResetForNew = () => {
    generateNewVoterId();
    generateNewPin();
    setFullName('');
    setGender('Male');
    setDateOfBirth('');
    setPhoneNumber('');
    setEmail('');
    setAddress('');
    setPassportPhoto('');
    setPhotoQuality(null);
    setValidationError(null);
    setViewState('form');
  };

  const registrationFooter =
    viewState === 'form' ? (
      <>
        <button
          type="button"
          onClick={onClose}
          className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs"
        >
          Cancel
        </button>
        <button
          id="btn-complete-voter-registration"
          type="submit"
          form="voter-reg-portal-form"
          disabled={isSubmitting}
          className="admin-cmd-btn admin-cmd-btn-primary px-6 py-2.5 text-xs gap-2"
        >
          {isSubmitting ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
              <span>Registering Voter...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
              <span>Complete Voter Registration</span>
            </>
          )}
        </button>
      </>
    ) : (
      <>
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={isGeneratingPdf}
          className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2.5 text-xs gap-2"
          title="Download Official PDF Accreditation Document with Photo and Credentials"
        >
          {isGeneratingPdf ? (
            <RefreshCw className="w-4 h-4 animate-spin text-white shrink-0" />
          ) : (
            <FileText className="w-4 h-4 text-white shrink-0" />
          )}
          <span>Download PDF Slip</span>
        </button>

        <button
          type="button"
          onClick={handleSendWhatsApp}
          disabled={isGeneratingPdf}
          className="admin-cmd-btn admin-cmd-btn-soft px-4 py-2.5 text-xs gap-2"
          title="Send attached PDF document and accreditation notice to voter's registered contact number via WhatsApp"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>Send PDF via WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={handlePrintSlip}
          disabled={isPreparingPrint}
          className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs gap-1.5"
        >
          {isPreparingPrint ? (
            <RefreshCw className="w-4 h-4 text-[#F36B14] animate-spin shrink-0" />
          ) : (
            <Printer className="w-4 h-4 text-[#F36B14] shrink-0" />
          )}
          <span>{isPreparingPrint ? 'Preparing your voter card for printing...' : 'Print Voter Card'}</span>
        </button>

        <button
          type="button"
          onClick={handleResetForNew}
          className="admin-cmd-btn admin-cmd-btn-soft px-4 py-2.5 text-xs"
        >
          Register Another Voter
        </button>

        <button
          type="button"
          onClick={onClose}
          className="admin-cmd-btn admin-cmd-btn-surface px-5 py-2.5 text-xs"
        >
          Done
        </button>
      </>
    );

  return (
    <>
      <AdminModalFrame
        id="voter-registration-modal-card"
        onClose={onClose}
        title="G-VOX Voter Registration & Accreditation Portal"
        subtitle="Enroll voter records with live passport photograph and secure PIN generation"
        icon={<User className="w-5 h-5" />}
        headerTone="orange"
        defaultSize="3xl"
        printHiddenChrome={viewState !== 'form'}
        bodyClassName="p-5 sm:p-6 space-y-5"
        footer={registrationFooter}
        footerClassName={viewState === 'form' ? 'justify-end' : 'justify-center sm:justify-end'}
      >
        {viewState === 'form' ? (
          <form id="voter-reg-portal-form" onSubmit={handleSubmit} className="space-y-6">
              {validationError && (
                <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-xs text-[#C2510A] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                  <span className="font-semibold">{validationError}</span>
                </div>
              )}

              {/* SECTION 1: Personal Details */}
              <div className="space-y-3.5">
                <h4 className="text-xs font-bold text-[#111111] uppercase tracking-wider flex items-center gap-1.5 border-b border-[#F36B14]/20 pb-2">
                  <User className="w-4 h-4 text-[#F36B14]" />
                  <span>1. Voter Demographic Information</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Full Legal Name <span className="text-[#F36B14]">*</span>
                    </label>
                    <input
                      id="input-voter-fullname"
                      type="text"
                      required
                      placeholder="e.g. David Adebayo"
                      value={fullName}
                      onChange={(e) => handleFullNameChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] placeholder:text-[#111111]/40 font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <span>Official Short Voter ID <span className="text-[#F36B14]">*</span></span>
                        <span className="text-[10px] text-[#C2510A] bg-[#FFF1E6] font-bold px-1.5 py-0.5 rounded-md border border-[#F36B14]/25">
                          Auto-Generated
                        </span>
                      </span>
                      <span className="text-[10px] text-[#111111]/65 font-mono tabular-nums font-normal">e.g. VTR-1001D</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="input-voter-id"
                        type="text"
                        readOnly
                        tabIndex={-1}
                        required
                        placeholder="e.g. VTR-1001D"
                        value={voterId}
                        className="w-full px-3.5 py-2.5 text-xs font-mono tabular-nums font-bold bg-[#FFF1E6]/60 border border-[#F36B14]/25 rounded-xl text-[#111111] tracking-wider cursor-not-allowed select-all"
                      />
                      <button
                        type="button"
                        onClick={() => generateNewVoterId(fullName)}
                        title="Re-generate Short ID number"
                        className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                    <p className="text-[10px] text-[#111111]/70 mt-1">
                      Short format: <span className="font-mono tabular-nums font-bold text-[#C2510A]">{voterId || 'VTR-1001D'}</span> (Suffix matches first letter of full name)
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Gender <span className="text-[#F36B14]">*</span>
                    </label>
                    <select
                      id="select-voter-gender"
                      value={gender}
                      onChange={(e) => setGender(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other / Not Specified</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1 flex items-center justify-between">
                      <span>Date of Birth <span className="text-[#C2510A]">* (Min. 18 Years)</span></span>
                      {voterAge !== null && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border tabular-nums ${
                            voterAge >= 18
                              ? 'bg-[#FFF1E6] text-[#C2510A] border-[#F36B14]/25'
                              : 'bg-[#F36B14] text-white border-[#F36B14]'
                          }`}
                        >
                          {voterAge >= 18 ? `Age: ${voterAge} yrs (Eligible)` : `Age: ${voterAge} yrs (Ineligible)`}
                        </span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        id="input-voter-dob"
                        type="date"
                        required
                        max={maxEligibleDob}
                        value={dateOfBirth}
                        onChange={(e) => {
                          setDateOfBirth(e.target.value);
                          setValidationError(null);
                        }}
                        className={`w-full px-3.5 py-2.5 text-xs border rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20 transition ${
                          voterAge !== null && voterAge < 18
                            ? 'bg-[#FFF1E6] border-[#F36B14] text-[#C2510A]'
                            : 'bg-white border-[#F36B14]/25 text-[#111111] focus:border-[#F36B14]'
                        }`}
                      />
                    </div>
                    {voterAge !== null && voterAge < 18 ? (
                      <p className="text-[10px] text-[#C2510A] font-bold mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        <span>Registration Prohibited: Citizens under 18 cannot register to vote.</span>
                      </p>
                    ) : (
                      <p className="text-[10px] text-[#111111]/70 mt-1 tabular-nums">
                        Voter must be at least 18 years old (Born on or before {maxEligibleDob}).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-voter-phone"
                        type="tel"
                        placeholder="0801 234 5678"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] placeholder:text-[#111111]/40 font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-voter-email"
                        type="email"
                        placeholder="voter@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] placeholder:text-[#111111]/40 font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Polling Unit / Ward / Department
                    </label>
                    <div className="relative">
                      <Layers className="w-3.5 h-3.5 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-voter-dept"
                        type="text"
                        placeholder="e.g. Ward 04 - PU 012"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] placeholder:text-[#111111]/40 font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1">
                      Residential Address
                    </label>
                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 text-[#F36B14] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-voter-address"
                        type="text"
                        placeholder="Street address, City, State"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2.5 text-xs bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] placeholder:text-[#111111]/40 font-medium focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Official Voter Passport Photograph (System, External & Phone Cameras) */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#F36B14]/20 pb-2.5 gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-[#111111] uppercase tracking-wider flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-[#F36B14]" />
                      <span>2. Official Voter Passport Photograph <span className="text-[#F36B14]">*</span></span>
                    </h4>
                    <p className="text-[10px] text-[#111111]/70 mt-0.5">
                      Auto-selects System or External Camera • Wireless Phone Sync • Gallery Storage
                    </p>
                  </div>

                  {/* Sleek 4-Mode Switcher (System, External USB, Phone Camera, Storage) */}
                  <div className="inline-flex p-1 bg-[#FFF1E6]/80 rounded-xl border border-[#F36B14]/25 self-start sm:self-auto flex-wrap gap-1 shadow-2xs">
                    <button
                      type="button"
                      id="btn-tab-system-camera"
                      onClick={handleSelectSystemCameraTab}
                      className={`admin-cmd-btn !rounded-lg min-h-[34px] px-3 py-1.5 text-xs gap-1.5 ${
                        activePhotoTab === 'system'
                          ? 'admin-cmd-btn-primary'
                          : 'admin-cmd-btn-ghost text-[#111111]'
                      }`}
                      title="Device Built-in or Laptop Webcam"
                    >
                      <Laptop className="w-3.5 h-3.5 shrink-0" />
                      <span>System Camera</span>
                    </button>

                    <button
                      type="button"
                      id="btn-tab-external-camera"
                      onClick={handleSelectExternalCameraTab}
                      className={`admin-cmd-btn !rounded-lg min-h-[34px] px-3 py-1.5 text-xs gap-1.5 ${
                        activePhotoTab === 'external'
                          ? 'admin-cmd-btn-primary'
                          : 'admin-cmd-btn-ghost text-[#111111]'
                      }`}
                      title="External USB Webcam, Cam Link, or DSLR Capture Card"
                    >
                      <Usb className="w-3.5 h-3.5 shrink-0" />
                      <span>External Camera</span>
                      {detectedCameras.some((c) => c.isUsb || c.sourceType === 'external') && (
                        <span className={`w-2 h-2 rounded-full ${activePhotoTab === 'external' ? 'bg-white' : 'bg-[#F36B14]'}`} title="External USB Camera connected" />
                      )}
                    </button>

                    <button
                      type="button"
                      id="btn-tab-phone"
                      onClick={() => {
                        setActivePhotoTab('phone');
                        stopEmbeddedStream();
                      }}
                      className={`admin-cmd-btn !rounded-lg min-h-[34px] px-3 py-1.5 text-xs gap-1.5 ${
                        activePhotoTab === 'phone'
                          ? 'admin-cmd-btn-primary'
                          : 'admin-cmd-btn-ghost text-[#111111]'
                      }`}
                      title="Use Smartphone Camera via QR link or direct capture"
                    >
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      <span>Phone Camera</span>
                    </button>

                    <button
                      type="button"
                      id="btn-tab-gallery"
                      onClick={() => {
                        setActivePhotoTab('upload');
                        stopEmbeddedStream();
                      }}
                      className={`admin-cmd-btn !rounded-lg min-h-[34px] px-3 py-1.5 text-xs gap-1.5 ${
                        activePhotoTab === 'upload'
                          ? 'admin-cmd-btn-primary'
                          : 'admin-cmd-btn-ghost text-[#111111]'
                      }`}
                      title="Upload from Device Storage"
                    >
                      <FolderUp className="w-3.5 h-3.5 shrink-0" />
                      <span>Gallery / Storage</span>
                    </button>
                  </div>
                </div>

                <div className="bg-[#FFF1E6]/50 p-3.5 sm:p-4 rounded-xl border border-[#F36B14]/20 space-y-3">
                  {/* Photo Workspace */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Visual Viewfinder Stage (Left Column) */}
                    <div className="lg:col-span-5 flex flex-col items-center justify-center bg-[#111111] p-3 rounded-xl border border-[#F36B14]/35 min-h-[270px] shadow-sm relative overflow-hidden">
                      {/* Optical Shutter Flash Overlay */}
                      {isShutterActive && (
                        <div className="absolute inset-0 bg-white z-30 pointer-events-none transition-opacity duration-150 animate-out fade-out" />
                      )}

                      {/* State 1: Active Live Camera Viewfinder */}
                      {isLiveCameraActive && !pendingPreviewPhoto && (
                        <div className="relative w-44 h-58 rounded-lg overflow-hidden border-2 border-[#F36B14] bg-[#111111] flex items-center justify-center shadow-lg">
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                          />
                          {/* Biometric Oval Guide */}
                          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                            <div className="w-32 h-44 border-2 border-dashed border-[#F36B14]/90 rounded-[50%] opacity-85"></div>
                          </div>
                          {/* Live Status Overlay */}
                          <div className="absolute top-1.5 left-1.5 bg-[#111111]/90 text-white text-[9px] px-2 py-0.5 rounded font-bold backdrop-blur-xs flex items-center gap-1 border border-white/20 tabular-nums">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#F36B14]" />
                            <span>LIVE • {activePhotoTab === 'external' ? 'USB HD' : '720p'}</span>
                          </div>
                        </div>
                      )}

                      {/* State 2: Preview Pending Confirmation */}
                      {pendingPreviewPhoto && (
                        <div className="relative w-44 h-58 rounded-lg overflow-hidden border-2 border-[#F36B14] bg-[#111111] flex items-center justify-center shadow-lg">
                          <img
                            src={pendingPreviewPhoto}
                            alt="Captured Preview"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-1.5 inset-x-1.5 bg-[#F36B14] text-white text-[9px] font-bold px-2 py-0.5 rounded text-center shadow">
                            PREVIEW • PENDING CONFIRMATION
                          </div>
                          {isCompressingPhoto && (
                            <div className="absolute inset-0 bg-[#111111]/85 flex flex-col items-center justify-center text-white gap-2 p-3 text-center">
                              <RefreshCw className="w-5 h-5 animate-spin text-[#F36B14]" />
                              <span className="text-[11px] font-bold">Optimizing Passport Photo...</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* State 3: Confirmed & Saved Passport Photo */}
                      {!isLiveCameraActive && !pendingPreviewPhoto && passportPhoto && (
                        <div className="relative w-44 h-58 rounded-lg overflow-hidden border-2 border-[#F36B14] bg-white shadow-md">
                          <img
                            src={passportPhoto}
                            alt="Official Voter Passport"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-1.5 inset-x-1.5 bg-[#F36B14] text-white text-[9px] px-2 py-0.5 rounded font-bold shadow flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-white" />
                            <span>PASSPORT PHOTO SAVED</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPassportPhoto('');
                              if (activePhotoTab === 'external') {
                                handleSelectExternalCameraTab();
                              } else {
                                handleSelectSystemCameraTab();
                              }
                            }}
                            className="btn-inline-toggle absolute bottom-1.5 inset-x-1.5 bg-[#111111]/90 hover:bg-black text-white text-[10px] font-bold py-1 px-2 rounded-lg backdrop-blur-xs flex items-center justify-center gap-1 transition cursor-pointer shadow"
                            title="Retake photo"
                          >
                            <RotateCcw className="w-3 h-3 text-[#F36B14]" />
                            <span>Retake Photo</span>
                          </button>
                        </div>
                      )}

                      {/* State 4: Standby Placeholder */}
                      {!isLiveCameraActive && !pendingPreviewPhoto && !passportPhoto && (
                        <div className="w-44 h-58 rounded-lg border-2 border-dashed border-white/25 bg-white/5 flex flex-col items-center justify-center text-white/75 p-3 text-center">
                          {activePhotoTab === 'external' ? (
                            <Usb className="w-10 h-10 text-[#F36B14] mb-2" />
                          ) : (
                            <Camera className="w-10 h-10 text-[#F36B14] mb-2" />
                          )}
                          <span className="text-xs font-bold text-white">
                            {activePhotoTab === 'external' ? 'External USB Camera' : 'Camera Standby'}
                          </span>
                          <span className="text-[10px] text-white/70 mt-1">
                            {autoDetectionNotice || 'Ready to capture'}
                          </span>
                        </div>
                      )}

                      {/* Status Caption */}
                      <span className="text-[10px] text-white/80 font-medium mt-2 text-center truncate max-w-[200px]">
                        {pendingPreviewPhoto
                          ? pendingSourceInfo || 'Pending Confirmation'
                          : passportPhoto && !isLiveCameraActive
                          ? cameraDeviceUsed || 'Verified Passport Photo'
                          : isLiveCameraActive
                          ? cameraDeviceUsed || 'Active Viewfinder'
                          : 'Awaiting Capture'}
                      </span>
                    </div>

                    {/* Controls & Mode Specific Workspace (Right Column) */}
                    <div className="lg:col-span-7 space-y-3">
                      {/* Errors */}
                      {cameraError && (activePhotoTab === 'system' || activePhotoTab === 'external') && (
                        <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-[#C2510A] text-[11px] space-y-2">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                            <span className="leading-tight font-medium">{cameraError}</span>
                          </div>
                          <div className="flex items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => startEmbeddedCamera(selectedCameraId)}
                              className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg px-2.5 py-1 text-[10px] gap-1"
                            >
                              <RefreshCw className="w-3 h-3 shrink-0" />
                              <span>Retry Camera</span>
                            </button>
                            <button
                              type="button"
                              onClick={startSyntheticCamera}
                              className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg px-2.5 py-1 text-[10px]"
                            >
                              <span>Test Simulation</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {uploadError && (
                        <div className="p-2.5 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-[#C2510A] text-[11px] flex items-center gap-2 font-medium">
                          <AlertTriangle className="w-4 h-4 text-[#F36B14] shrink-0" />
                          <span>{uploadError}</span>
                        </div>
                      )}

                      {/* Fast Capture Success Badge */}
                      {fastCaptureSuccess && (
                        <div className="p-2.5 bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl text-[#111111] text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-1">
                          <Zap className="w-4 h-4 text-[#F36B14] shrink-0" />
                          <span>Photo captured & saved cleanly. Ready for voter profile.</span>
                        </div>
                      )}

                      {/* MODE: System or External Camera */}
                      {(activePhotoTab === 'system' || activePhotoTab === 'external') && (
                        <div className="space-y-3">
                          {/* Dedicated External USB Camera Unconnected Prompt */}
                          {activePhotoTab === 'external' &&
                            !detectedCameras.some((c) => c.isUsb || c.sourceType === 'external') &&
                            !isLiveCameraActive &&
                            !passportPhoto && (
                              <div className="bg-white p-4 rounded-xl border border-[#F36B14]/20 shadow-2xs space-y-3">
                                <div className="flex items-start gap-3">
                                  <div className="p-2.5 bg-[#FFF1E6] text-[#F36B14] rounded-xl border border-[#F36B14]/20 shrink-0">
                                    <Usb className="w-5 h-5" />
                                  </div>
                                  <div>
                                    <h5 className="text-xs font-bold text-[#111111]">External USB Camera Mode</h5>
                                    <p className="text-[11px] text-[#111111]/70 mt-0.5 leading-relaxed">
                                      Plug any USB webcam, Cam Link, or DSLR via USB to auto-connect with high biometric fidelity.
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 pt-1 flex-wrap">
                                  <button
                                    type="button"
                                    id="btn-scan-external-cameras"
                                    onClick={handleScanForExternal}
                                    disabled={isSearchingCameras}
                                    className="admin-cmd-btn admin-cmd-btn-primary px-3 py-2 text-xs gap-1.5"
                                  >
                                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSearchingCameras ? 'animate-spin' : ''}`} />
                                    <span>{isSearchingCameras ? 'Scanning USB Ports...' : 'Scan for External Camera'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    id="btn-switch-to-system"
                                    onClick={handleSelectSystemCameraTab}
                                    className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs gap-1.5"
                                  >
                                    <Laptop className="w-3.5 h-3.5 shrink-0" />
                                    <span>Use System Camera</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={startSyntheticCamera}
                                    className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs"
                                    title="Test with simulated camera feed"
                                  >
                                    <span>Test Simulation</span>
                                  </button>
                                </div>
                              </div>
                            )}

                          {/* Hardware Auto-Detection Banner */}
                          <div className="p-2.5 bg-white border border-[#F36B14]/20 rounded-xl flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {activePhotoTab === 'external' ||
                              detectedCameras.find((c) => c.deviceId === selectedCameraId)?.isUsb ||
                              detectedCameras.find((c) => c.deviceId === selectedCameraId)?.sourceType === 'external' ? (
                                <Usb className="w-4 h-4 text-[#F36B14] shrink-0" />
                              ) : detectedCameras.find((c) => c.deviceId === selectedCameraId)?.isRear ? (
                                <Smartphone className="w-4 h-4 text-[#F36B14] shrink-0" />
                              ) : (
                                <Laptop className="w-4 h-4 text-[#F36B14] shrink-0" />
                              )}
                              <div className="truncate">
                                <span className="text-[11px] font-bold text-[#111111] block truncate">
                                  {cameraDeviceUsed || autoDetectionNotice || 'Camera Hardware Detected'}
                                </span>
                                <span className="text-[9px] text-[#111111]/65">
                                  {activePhotoTab === 'external'
                                    ? 'High-speed external capture • Biometric 3:4 profile'
                                    : 'High-speed system capture • Biometric 3:4 profile'}
                                </span>
                              </div>
                            </div>

                            {/* Camera Switcher Dropdown (Shown when 2+ cameras are plugged in) */}
                            {detectedCameras.length > 1 && (
                              <select
                                id="select-active-camera"
                                value={selectedCameraId}
                                onChange={(e) => handleSelectCameraId(e.target.value)}
                                className="text-[11px] font-semibold bg-white border border-[#F36B14]/25 text-[#111111] rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-[#F36B14]/20 cursor-pointer max-w-[150px] truncate"
                              >
                                {detectedCameras.map((cam) => (
                                  <option key={cam.deviceId} value={cam.deviceId}>
                                    {cam.isUsb || cam.sourceType === 'external' ? 'USB: ' : cam.isRear ? 'Rear: ' : 'System: '}
                                    {cam.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          {/* Minimal Action Controls */}
                          {pendingPreviewPhoto ? (
                            /* Sub-state: Review Pending Photo */
                            <div className="bg-white p-3.5 rounded-xl border border-[#F36B14]/25 space-y-3 shadow-2xs">
                              <div className="flex items-center gap-2 text-[#111111] font-bold text-xs">
                                <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
                                <span>Verify Passport Photo Framing</span>
                              </div>
                              <p className="text-[11px] text-[#111111]/75 leading-relaxed">
                                Ensure the voter's face is clearly visible, centered, and well-lit. Confirm to store with the voter registration profile.
                              </p>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  id="btn-confirm-save-passport"
                                  onClick={handleAcceptPendingPhoto}
                                  disabled={isCompressingPhoto}
                                  className="admin-cmd-btn admin-cmd-btn-primary flex-1 min-h-[44px] py-2 px-4 text-xs gap-2"
                                >
                                  <Check className="w-4 h-4 shrink-0" />
                                  <span>{isCompressingPhoto ? 'Optimizing...' : 'Confirm & Save Photo'}</span>
                                </button>

                                <button
                                  type="button"
                                  id="btn-retake-photo"
                                  onClick={handleRetakePendingPhoto}
                                  disabled={isCompressingPhoto}
                                  className="admin-cmd-btn admin-cmd-btn-soft min-h-[44px] px-4 py-2 text-xs gap-1.5"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Retake</span>
                                </button>
                              </div>
                            </div>
                          ) : isLiveCameraActive ? (
                            /* Sub-state: Viewfinder Active -> ULTRA-FAST 1-Click Capture Button */
                            <div className="space-y-2.5">
                              <button
                                type="button"
                                id="btn-fast-capture-voter-photo"
                                onClick={handleFastInstantCapture}
                                className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[48px] py-3 px-4 text-sm gap-2"
                                title="Ultra-fast 1-click snapshot directly saved in sub-20ms"
                              >
                                <Zap className="w-4 h-4 text-white shrink-0" />
                                <span>Instant Fast Capture (1-Click)</span>
                              </button>

                              <div className="flex items-center justify-between pt-0.5 text-xs flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={handleCaptureEmbedded}
                                  className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg py-1.5 px-3 text-xs gap-1.5"
                                  title="Take photo and preview framing before saving"
                                >
                                  <Camera className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                                  <span>Snap with Preview</span>
                                </button>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={stopEmbeddedStream}
                                    className="admin-cmd-btn admin-cmd-btn-ghost !rounded-lg text-[#111111] py-1.5 px-2.5 text-xs"
                                  >
                                    Standby
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      stopEmbeddedStream();
                                      setIsCameraModalOpen(true);
                                    }}
                                    className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg py-1.5 px-2.5 text-xs gap-1"
                                  >
                                    <Maximize2 className="w-3 h-3 shrink-0" />
                                    <span>Full Studio</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            /* Sub-state: Standby -> Activation Button */
                            <div className="space-y-2.5">
                              <button
                                type="button"
                                id="btn-open-camera-viewfinder"
                                onClick={() => {
                                  if (activePhotoTab === 'external') {
                                    handleSelectExternalCameraTab();
                                  } else {
                                    handleSelectSystemCameraTab();
                                  }
                                }}
                                className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[46px] py-2.5 px-4 text-sm gap-2"
                              >
                                {activePhotoTab === 'external' ? (
                                  <Usb className="w-4 h-4 text-white shrink-0" />
                                ) : (
                                  <Camera className="w-4 h-4 text-white shrink-0" />
                                )}
                                <span>
                                  {passportPhoto
                                    ? 'Retake Photograph'
                                    : activePhotoTab === 'external'
                                    ? 'Open External Camera'
                                    : 'Open Camera Viewfinder'}
                                </span>
                              </button>

                              <div className="flex items-center justify-end text-xs">
                                <button
                                  type="button"
                                  onClick={() => {
                                    stopEmbeddedStream();
                                    setIsCameraModalOpen(true);
                                  }}
                                  className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg py-1.5 px-3 text-xs gap-1.5"
                                >
                                  <Maximize2 className="w-3 h-3 shrink-0" />
                                  <span>Launch Full Studio Window</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* MODE 2: Phone Camera (Wireless QR Sync & Direct Device Capture) */}
                      {activePhotoTab === 'phone' && (
                        <div className="bg-white p-3.5 rounded-xl border border-[#F36B14]/20 space-y-3">
                          <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-2">
                            <div className="flex items-center gap-2">
                              <Smartphone className="w-4 h-4 text-[#F36B14]" />
                              <span className="text-xs font-bold text-[#111111]">Phone Camera Wireless Link</span>
                            </div>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#F36B14]" />
                              <span>Awaiting Phone</span>
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row items-center gap-4">
                            {/* QR Code Container */}
                            <div className="w-32 h-32 shrink-0 bg-white border border-[#F36B14]/25 rounded-xl p-1.5 flex items-center justify-center shadow-xs">
                              {phoneQrCodeUrl ? (
                                <img src={phoneQrCodeUrl} alt="Pair Phone Camera" className="w-full h-full object-contain" />
                              ) : (
                                <div className="animate-spin text-[#F36B14]/70">
                                  <RefreshCw className="w-6 h-6" />
                                </div>
                              )}
                            </div>

                            <div className="space-y-2 flex-1 text-center sm:text-left">
                              <p className="text-xs text-[#111111]/80 leading-relaxed font-medium">
                                Point any smartphone camera at this QR code to capture the voter's portrait. The photo syncs wirelessly to this enrollment form in real time.
                              </p>

                              {/* Direct Mobile Device Capture Button */}
                              <div className="pt-1 flex flex-col sm:flex-row gap-2">
                                <input
                                  ref={directPhoneCameraInputRef}
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="hidden"
                                  onChange={handleDirectPhoneCapture}
                                />
                                <button
                                  type="button"
                                  onClick={() => directPhoneCameraInputRef.current?.click()}
                                  className="admin-cmd-btn admin-cmd-btn-primary min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
                                  title="Snap directly using this device's camera"
                                >
                                  <Camera className="w-3.5 h-3.5 text-white shrink-0" />
                                  <span>Snap Directly on this Device</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (typeof window !== 'undefined') {
                                      navigator.clipboard.writeText(`${window.location.origin}/?phoneCaptureSession=${phoneSyncSessionId}`);
                                      setPhoneSyncCopied(true);
                                      setTimeout(() => setPhoneSyncCopied(false), 2000);
                                    }
                                  }}
                                  className="admin-cmd-btn admin-cmd-btn-soft min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
                                >
                                  {phoneSyncCopied ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                                  <span>{phoneSyncCopied ? 'Link Copied' : 'Copy Mobile Link'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* MODE 3: Gallery / Storage Upload */}
                      {activePhotoTab === 'upload' && (
                        <div className="space-y-3">
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDraggingFile(true);
                            }}
                            onDragLeave={() => setIsDraggingFile(false)}
                            onDrop={handleDropFile}
                            onClick={() => fileInputRef.current?.click()}
                            className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition min-h-[140px] ${
                              isDraggingFile
                                ? 'border-[#F36B14] bg-[#FFF1E6]'
                                : 'border-[#F36B14]/30 hover:border-[#F36B14] bg-white'
                            }`}
                          >
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                              onChange={handleFileInputChange}
                              className="hidden"
                            />
                            <div className="p-2.5 bg-[#FFF1E6] rounded-full mb-2 text-[#F36B14]">
                              <Upload className="w-5 h-5 text-[#F36B14]" />
                            </div>
                            <span className="text-xs font-bold text-[#111111]">
                              Upload Photograph from Storage
                            </span>
                            <span className="text-[10px] text-[#111111]/70 mt-1">
                              Drag & drop or tap to select JPG, PNG, or WEBP
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-xs text-[#111111]/70 px-1">
                            <span>Automatic passport optimization & compression</span>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg px-3 py-1.5 text-xs"
                            >
                              Browse Files
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Professional Biometric Guidance Note */}
                      <div className="text-[10px] text-[#111111]/80 font-medium bg-white p-2.5 rounded-xl border border-[#F36B14]/20 flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                        <span>
                          <strong>Universal Hardware Support:</strong> System Webcams, External USB Webcams, and Smartphone Cameras are automatically detected and formatted according to official biometric passport standards.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: Voter PIN & Security */}
              <div className="space-y-3 pt-2">
                <h4 className="text-xs font-bold text-[#111111] uppercase tracking-wider flex items-center gap-1.5 border-b border-[#F36B14]/20 pb-2">
                  <KeyRound className="w-4 h-4 text-[#F36B14]" />
                  <span>3. Confidential 6-Digit Voting PIN</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center bg-[#FFF1E6]/50 p-4 rounded-xl border border-[#F36B14]/20">
                  <div>
                    <label className="block text-xs font-bold text-[#111111] mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <span>Assigned Voting PIN <span className="text-[#F36B14]">*</span></span>
                        <span className="text-[10px] text-[#C2510A] bg-[#FFF1E6] font-bold px-1.5 py-0.5 rounded-md border border-[#F36B14]/25">
                          Auto-Generated
                        </span>
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          id="input-voter-pin"
                          type={showPin ? 'text' : 'password'}
                          readOnly
                          tabIndex={-1}
                          required
                          maxLength={6}
                          value={voterPin}
                          className="w-full px-3.5 py-2.5 text-xs font-mono tabular-nums font-bold tracking-widest bg-white border border-[#F36B14]/25 rounded-xl text-[#111111] cursor-not-allowed select-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin(!showPin)}
                          className="btn-input-icon absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#C2510A] hover:text-[#F36B14] rounded-md cursor-pointer"
                          title={showPin ? 'Hide PIN' : 'Reveal PIN'}
                        >
                          {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={generateNewPin}
                        title="Generate New Random PIN"
                        className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                    <p className="text-[10px] text-[#111111]/70 mt-1">
                      6-digit confidential PIN automatically generated and protected for ballot voting.
                    </p>
                  </div>

                  <p className="text-xs text-[#111111]/80 font-medium leading-relaxed">
                    The voter will use their <strong className="text-[#111111]">Official Voter ID</strong> and this <strong className="text-[#111111]">6-digit PIN</strong> to authenticate and unlock their official ballot. Their live passport photo will appear on the ballot to confirm identity.
                  </p>
                </div>
              </div>

            </form>
          ) : (
            /* SUCCESS VIEW: Voter Accredited Slip - Copy Prohibited */
            <div
              className="space-y-6 py-2 select-none"
              onCopy={(e) => {
                e.preventDefault();
                return false;
              }}
              onCut={(e) => {
                e.preventDefault();
                return false;
              }}
            >
              <div className="print:hidden text-center space-y-2">
                <div className="inline-flex p-3 bg-[#FFF1E6] text-[#F36B14] rounded-2xl border border-[#F36B14]/25">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-extrabold text-[#111111] tracking-tight">
                  Voter Successfully Registered & Accredited
                </h3>
                <p className="text-xs text-[#111111]/75 max-w-md mx-auto leading-relaxed">
                  The voter record has been committed to the official electoral register with their live passport photograph and voting PIN.
                </p>
              </div>

              {/* Voter Credential Card */}
              <div
                id="printable-reg-voter-card"
                className="printable-area w-full max-w-md mx-auto bg-[#F36B14] text-white rounded-2xl p-6 shadow-2xl print:shadow-none print:my-6 border border-[#D95A0B] relative overflow-hidden select-none"
              >
                <div className="absolute top-0 right-0 transform translate-x-4 -translate-y-4 w-32 h-32 bg-white/10 rounded-full blur-2xl"></div>

                <div className="flex items-center justify-between border-b border-white/25 pb-3 mb-3">
                  <div>
                    <span className="text-[10px] uppercase tracking-widest text-white/90 font-bold">
                      G-VOX Application · Every Voice. One Future.
                    </span>
                    <h5 className="text-sm font-black text-white">Official Voter Accreditation Card</h5>
                  </div>
                  <Shield className="w-6 h-6 text-white" />
                </div>

                <div className="flex gap-4 items-center">
                  <div className="w-20 h-24 rounded-xl overflow-hidden border-2 border-white bg-white shrink-0 shadow-md">
                    {createdVoter?.passportPhoto || createdVoter?.photo ? (
                      <img
                        src={createdVoter.passportPhoto || createdVoter.photo}
                        alt="Voter"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#FFF1E6] text-[#F36B14]">
                        <User className="w-8 h-8" />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 flex-1 min-w-0 text-xs">
                    <div>
                      <span className="text-[10px] text-white/85 font-medium block">Voter Name</span>
                      <p className="font-bold text-white truncate text-sm">
                        {createdVoter?.fullName || createdVoter?.name}
                      </p>
                    </div>

                    <div className="flex gap-4">
                      <div>
                        <span className="text-[10px] text-white/85 font-medium block">Voter ID</span>
                        <p className="font-mono tabular-nums font-bold text-white text-xs">
                          {createdVoter?.voterId}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] text-white/85 font-medium block">Gender</span>
                        <p className="font-semibold text-white/95 text-xs">{createdVoter?.gender}</p>
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] text-white/85 font-medium block">Polling Unit</span>
                      <p className="font-medium text-white/95 text-[11px] truncate">
                        {createdVoter?.department || 'General Electoral Roll'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* PIN Reveal Box - Copying Prohibited */}
                <div className="mt-4 pt-3 flex items-center justify-between bg-white p-3 rounded-xl border border-white/40 select-none">
                  <div>
                    <span className="text-[10px] text-[#111111]/70 font-bold uppercase tracking-wider block">
                      Confidential Voting PIN
                    </span>
                    <span className="font-mono tabular-nums font-black text-[#F36B14] text-xl tracking-widest select-none pointer-events-none">
                      {savedPin}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[#C2510A] bg-[#FFF1E6] px-3 py-1.5 rounded-lg border border-[#F36B14]/25 select-none">
                    <Lock className="w-3.5 h-3.5 text-[#F36B14]" />
                    <span className="font-bold">Confidential</span>
                  </div>
                </div>
              </div>

              {/* Status Message for WhatsApp PDF Dispatch */}
              {whatsAppNotice && (
                <div className="print:hidden max-w-md mx-auto p-3 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-xs font-semibold text-[#C2510A] flex items-center gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>{whatsAppNotice}</span>
                </div>
              )}

              {printError && (
                <div className="print:hidden max-w-md mx-auto p-3 bg-[#FFF1E6] border border-[#F36B14]/45 rounded-xl text-xs font-semibold text-[#C2510A] flex items-center justify-between gap-2 animate-in fade-in">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <span>{printError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handlePrintSlip}
                    className="px-2.5 py-1 bg-[#F36B14] hover:bg-[#D95A0B] text-white rounded-lg text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

            </div>
          )}

        {/* Hidden Canvas for inline snapshot */}
        <canvas ref={canvasRef} className="hidden" />
      </AdminModalFrame>

      {/* Professional Camera Capture Studio Modal (Device / External / Phone Camera) */}
      {showProCameraStudio && (
        <AdminModalFrame
          zIndexClass="z-[60]"
          onClose={() => setShowProCameraStudio(false)}
          title="Official Biometric Voter Photo Capture"
          subtitle="Built-in Webcam · External USB Camera · Phone Camera via QR link"
          icon={<Camera className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="3xl"
          bodyClassName="p-0"
        >
          <ProfessionalCameraCapture
            registrantName={fullName.trim() || 'Voter'}
            registrantType="voter"
            hideHeader
            onCapture={(capturedPhotoUrl) => {
              setPassportPhoto(capturedPhotoUrl);
              setPendingPreviewPhoto(null);
              setShowProCameraStudio(false);
              stopEmbeddedStream();
            }}
            onCancel={() => setShowProCameraStudio(false)}
          />
        </AdminModalFrame>
      )}

      {/* Live Camera Modal */}
      {isCameraModalOpen && (
        <VoterPhotoCaptureModal
          isOpen={isCameraModalOpen}
          onClose={() => setIsCameraModalOpen(false)}
          onCaptureSuccess={handleModalCaptureSuccess}
          voterId={voterId}
          voterName={fullName}
          zIndexClass="z-[60]"
        />
      )}

      {/* Dedicated Phone Camera Capture Modal */}
      <PhoneCameraCaptureModal
        isOpen={showPhoneCameraModal}
        onClose={() => setShowPhoneCameraModal(false)}
        onCapture={(capturedPhotoUrl, deviceLabel) => {
          setPassportPhoto(capturedPhotoUrl);
          setCameraDeviceUsed(deviceLabel || 'Mobile Phone Camera');
          setPendingPreviewPhoto(null);
          setShowPhoneCameraModal(false);
          stopEmbeddedStream();
        }}
        voterName={fullName}
        voterId={voterId}
        zIndexClass="z-[70]"
      />
    </>
  );
};
