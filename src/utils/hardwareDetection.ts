/**
 * Camera Hardware Detection & WebRTC Video Device Management Engine
 * Detects, classifies, and manages all video input devices using WebRTC MediaDevices API:
 * - Laptop webcam (Windows / macOS / Linux)
 * - Desktop webcam
 * - External USB camera (Logitech, Elgato, AverMedia, generic UVC)
 * - Android phone front camera
 * - Android phone rear camera
 * - iPhone front camera
 * - iPhone rear camera
 * - Tablet cameras (iPad / Android tablets)
 */

export type CameraCategory =
  | 'Laptop Webcam'
  | 'Desktop Webcam'
  | 'External USB Camera'
  | 'Android Phone Front Camera'
  | 'Android Phone Rear Camera'
  | 'iPhone Front Camera'
  | 'iPhone Rear Camera'
  | 'Tablet Camera'
  | 'Front Camera'
  | 'Back / Rear Camera'
  | 'Built-in Webcam';

export type StandardCameraCategory =
  | 'Front Camera'
  | 'Rear Camera'
  | 'Built-in Webcam'
  | 'External USB Camera'
  | 'Phone Camera';

export type CameraSourceType = 'device' | 'external' | 'phone';

export type DevicePlatform = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'tablet' | 'unknown';

export interface DetectedCamera {
  deviceId: string;
  label: string;
  category: CameraCategory;
  standardCategory: StandardCameraCategory;
  sourceType: CameraSourceType;
  platform: DevicePlatform;
  priority: number;
  facingMode?: 'user' | 'environment';
  isUsb?: boolean;
  isFront?: boolean;
  isRear?: boolean;
}

export interface CameraHardwareStatus {
  cameraConnected: boolean;
  cameraError: string | null;
  availableCameras: DetectedCamera[];
  selectedCamera: DetectedCamera | null;
}

/**
 * Detect client OS and platform
 */
export function detectPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'unknown';

  const ua = (navigator.userAgent || '').toLowerCase();
  const platform = ((navigator as any).userAgentData?.platform || navigator.platform || '').toLowerCase();

  // iPad or iOS check
  const isIpad =
    /ipad/i.test(ua) ||
    (platform === 'macintel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);

  if (isIpad) return 'tablet';
  if (/iphone|ipod/i.test(ua)) return 'ios';

  // Android Tablet vs Phone check
  if (/android/i.test(ua)) {
    // If not matching 'mobile', it's typically an Android tablet
    if (!/mobile/i.test(ua) || (typeof screen !== 'undefined' && Math.min(screen.width, screen.height) >= 600)) {
      return 'tablet';
    }
    return 'android';
  }

  if (/tablet/i.test(ua)) return 'tablet';

  // Desktop OS
  if (/win/i.test(platform) || /windows/i.test(ua)) return 'windows';
  if (/mac/i.test(platform) || /macintosh|mac os x/i.test(ua)) return 'macos';
  if (/linux/i.test(platform) || /linux/i.test(ua)) return 'linux';

  return 'unknown';
}

/**
 * Classify a camera by its device label, index, and platform
 */
export function classifyCamera(
  device: { deviceId: string; label: string; kind?: string },
  index: number,
  platform: DevicePlatform
): DetectedCamera {
  const label = (device.label || '').toLowerCase();
  const isMobileOrTablet = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Phone / Mobile camera detection (native on phone or connected via Continuity / DroidCam / Camo / Iriun)
  const isPhoneCamera =
    isMobileOrTablet ||
    /phone|iphone|android|droidcam|camo|iriun|epoccam|continuity|wireless cam|mobile cam/i.test(label);

  // External USB Camera detection (UVC, USB, Logitech, Razer, Elgato, generic USB video, HDMI capture, DSLR webcams)
  const isExternalUsb =
    !isPhoneCamera &&
    (/usb|external|c920|c922|c930|brio|streamcam|cam link|avermedia|obs|capture|elgato|uvc|plug|plug-in|external camera|webcam c|hd pro|logitech|razer|sony|nikon|canon|lumix|fujifilm|panasonic|dslr|ndi|blackmagic|epiphan|magewell|ptz|meeting|conference|anker|depstech|nexigo|aukey|creative|trust|ausdom|hd usb|uvc camera|video capture/i.test(
      label
    ) ||
      (!isMobileOrTablet &&
        index > 0 &&
        !/internal|integrated|built-in|facetime|inbuilt|laptop/i.test(label)));

  // Front vs Back detection
  const isFront =
    /front|user|selfie|facing front|facetime front|true_depth|truedepth|camera2 1/i.test(label) ||
    (isPhoneCamera && !/back|rear|environment|wide|telephoto|main/i.test(label) && index === 1);

  const isBack =
    /back|rear|environment|facing back|facetime back|wide|ultra wide|telephoto|main camera|triple|dual|back camera|camera2 0/i.test(
      label
    ) || (isPhoneCamera && !isFront && index === 0);

  let category: CameraCategory;
  let priority = 5;
  let facingMode: 'user' | 'environment' | undefined;
  let sourceType: CameraSourceType = 'device';

  if (isPhoneCamera) {
    sourceType = 'phone';
    if (platform === 'tablet') {
      category = 'Tablet Camera';
      priority = isBack ? 1 : 2;
      facingMode = isBack ? 'environment' : 'user';
    } else if (isBack) {
      category = platform === 'ios' || /iphone/i.test(label) ? 'iPhone Rear Camera' : 'Android Phone Rear Camera';
      priority = 1;
      facingMode = 'environment';
    } else if (isFront) {
      category = platform === 'ios' || /iphone/i.test(label) ? 'iPhone Front Camera' : 'Android Phone Front Camera';
      priority = 2;
      facingMode = 'user';
    } else {
      category = index === 0 ? 'Android Phone Rear Camera' : 'Android Phone Front Camera';
      priority = index === 0 ? 1 : 2;
      facingMode = index === 0 ? 'environment' : 'user';
    }
  } else if (isExternalUsb) {
    sourceType = 'external';
    category = 'External USB Camera';
    priority = 1; // High priority for desktop registration setups
  } else {
    // Desktop / Laptop detection
    sourceType = 'device';
    const isLaptop =
      platform === 'macos' ||
      /internal|integrated|built-in|facetime|laptop|easynote|inbuilt/i.test(label);

    if (isLaptop) {
      category = 'Laptop Webcam';
      priority = 3;
    } else {
      category = 'Desktop Webcam';
      priority = 3;
    }
    facingMode = 'user';
  }

  // Determine Standard Category: Front Camera, Rear Camera, Built-in Webcam, or External USB Camera
  let standardCategory: StandardCameraCategory = 'Built-in Webcam';
  if (sourceType === 'phone') {
    if (isBack || facingMode === 'environment') {
      standardCategory = 'Rear Camera';
    } else if (isFront || facingMode === 'user') {
      standardCategory = 'Front Camera';
    } else {
      standardCategory = 'Phone Camera';
    }
  } else if (isExternalUsb || sourceType === 'external') {
    standardCategory = 'External USB Camera';
  } else if (isBack || facingMode === 'environment') {
    standardCategory = 'Rear Camera';
  } else if (isFront || facingMode === 'user') {
    standardCategory = isMobileOrTablet ? 'Front Camera' : 'Built-in Webcam';
  } else {
    standardCategory = 'Built-in Webcam';
  }

  // Create human-readable, professional label
  let cleanLabel = device.label;
  if (!cleanLabel) {
    if (category === 'Android Phone Rear Camera') cleanLabel = `Phone Rear Camera (Main Lens)`;
    else if (category === 'Android Phone Front Camera') cleanLabel = `Phone Front Camera (Selfie)`;
    else if (category === 'iPhone Rear Camera') cleanLabel = `iPhone Rear Camera (Ultra-HD)`;
    else if (category === 'iPhone Front Camera') cleanLabel = `iPhone Front Camera (Selfie)`;
    else if (category === 'Tablet Camera') cleanLabel = `Tablet Camera (${facingMode === 'environment' ? 'Rear' : 'Front'})`;
    else if (category === 'External USB Camera') cleanLabel = `External USB Camera (HD)`;
    else if (category === 'Laptop Webcam') cleanLabel = `Device Built-in Webcam`;
    else cleanLabel = `Device Camera (Built-in)`;
  }

  return {
    deviceId: device.deviceId,
    label: cleanLabel,
    category,
    standardCategory,
    sourceType,
    platform,
    priority,
    facingMode,
    isUsb: isExternalUsb,
    isFront: isFront || facingMode === 'user',
    isRear: isBack || facingMode === 'environment',
  };
}

/**
 * Filter helpers for specific camera types
 */
export function getDeviceCameras(cameras: DetectedCamera[]): DetectedCamera[] {
  return cameras.filter((c) => c.sourceType === 'device' || c.standardCategory === 'Built-in Webcam');
}

export function getExternalCameras(cameras: DetectedCamera[]): DetectedCamera[] {
  return cameras.filter((c) => c.sourceType === 'external' || c.standardCategory === 'External USB Camera' || c.isUsb);
}

export function getPhoneCameras(cameras: DetectedCamera[]): DetectedCamera[] {
  return cameras.filter(
    (c) => c.sourceType === 'phone' || c.standardCategory === 'Front Camera' || c.standardCategory === 'Rear Camera' || c.standardCategory === 'Phone Camera'
  );
}

/**
 * Format camera label for display in the standard camera selection dropdown
 * Shows:
 * - [Phone Camera] ...
 * - [External Camera] ...
 * - [Device Camera] ...
 */
export function formatCameraDropdownLabel(cam: DetectedCamera): string {
  const sourcePrefix =
    cam.sourceType === 'phone'
      ? 'Phone Camera'
      : cam.sourceType === 'external'
      ? 'External Camera'
      : 'Device Camera';

  const rawLabel = cam.label || cam.standardCategory;
  return `${sourcePrefix} — ${rawLabel}`;
}

/**
 * Enumerate all connected video input devices with auto-permission request
 */
// Fast memory cache for detected cameras to prevent UI lag on frequent modal openings
let cachedCameraList: {
  timestamp: number;
  result: {
    cameras: DetectedCamera[];
    preferredCamera: DetectedCamera | null;
    error: string | null;
  };
} | null = null;
const CACHE_TTL_MS = 20000;

// Track all active streams globally across components to prevent hardware lock collisions
const activeGlobalStreams = new Set<MediaStream>();

export function registerGlobalMediaStream(stream: MediaStream): void {
  activeGlobalStreams.add(stream);
  stream.getVideoTracks().forEach((track) => {
    track.addEventListener('ended', () => {
      activeGlobalStreams.delete(stream);
    });
  });
}

export function stopAllGlobalMediaStreams(): void {
  activeGlobalStreams.forEach((stream) => {
    try {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  });
  activeGlobalStreams.clear();
}

export async function detectAvailableCameras(forceRefresh = false): Promise<{
  cameras: DetectedCamera[];
  preferredCamera: DetectedCamera | null;
  error: string | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return {
      cameras: [],
      preferredCamera: null,
      error: 'WebRTC MediaDevices API is not supported on this browser or environment.',
    };
  }

  // Return cached result if fresh to avoid blocking UI with repeat hardware enumerations
  if (!forceRefresh && cachedCameraList && Date.now() - cachedCameraList.timestamp < CACHE_TTL_MS) {
    return cachedCameraList.result;
  }

  try {
    const platform = detectPlatform();
    const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

    // Passive device enumeration: do NOT call getUserMedia automatically on probe
    // Camera should only activate when the user explicitly clicks Photo Camera or Full Studio
    let devices = await navigator.mediaDevices.enumerateDevices();
    let videoDevices = devices.filter((d) => d.kind === 'videoinput');

    if (videoDevices.length === 0) {
      // Return a safe placeholder entry so the user can still trigger the camera
      const fallbackCam: DetectedCamera = {
        deviceId: '',
        label: isMobile ? 'Mobile Rear Camera' : 'Built-in Webcam',
        category: isMobile ? 'Back / Rear Camera' : 'Built-in Webcam',
        standardCategory: isMobile ? 'Rear Camera' : 'Built-in Webcam',
        sourceType: 'device',
        platform,
        priority: 1,
        facingMode: isMobile ? 'environment' : 'user',
        isRear: isMobile,
        isFront: !isMobile,
        isUsb: false,
      };
      return {
        cameras: [fallbackCam],
        preferredCamera: fallbackCam,
        error: null,
      };
    }

    // Classify all detected devices
    const classified: DetectedCamera[] = videoDevices.map((dev, idx) =>
      classifyCamera(dev, idx, platform)
    );

    // Prioritization:
    // - On mobile/tablet: Rear camera by default for voter registration! (Requirement 6)
    // - On desktop: External USB camera preferred if present, otherwise Laptop/Desktop webcam (Requirement 7)
    classified.sort((a, b) => {
      if (isMobile) {
        // Rear camera first for voter registration
        if (a.isRear && !b.isRear) return -1;
        if (!a.isRear && b.isRear) return 1;
      } else {
        // External USB camera first on desktop if available
        if (a.isUsb && !b.isUsb) return -1;
        if (!a.isUsb && b.isUsb) return 1;
      }
      return a.priority - b.priority;
    });

    const preferred = classified[0] || null;

    const finalResult = {
      cameras: classified,
      preferredCamera: preferred,
      error: null,
    };
    cachedCameraList = { timestamp: Date.now(), result: finalResult };
    return finalResult;
  } catch (err: any) {
    return {
      cameras: [],
      preferredCamera: null,
      error: err.message || 'Failed to enumerate camera devices.',
    };
  }
}

/**
 * Request camera stream with intelligent constraint fallbacks
 */
export async function request720pCameraStream(
  deviceId?: string,
  facingMode?: 'user' | 'environment'
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('WebRTC MediaDevices API is not supported on this browser.');
  }

  // Release any competing camera streams before acquiring new hardware lock
  stopAllGlobalMediaStreams();
  await new Promise((r) => setTimeout(r, 150));

  const platform = detectPlatform();
  const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Default facing mode for mobile voter registration is rear/environment (Requirement 6)
  const targetFacingMode = facingMode || (isMobile ? 'environment' : 'user');

  const constraintsList: MediaStreamConstraints[] = [];

  if (deviceId && deviceId.trim().length > 0) {
    // 1. Soft ideal device constraint (prevents OverconstrainedError & NotReadableError on Windows/Chrome)
    constraintsList.push({
      video: {
        deviceId: { ideal: deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    // 2. Facing mode with ideal resolution
    constraintsList.push({
      video: {
        facingMode: { ideal: targetFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    // 3. Exact device fallback
    constraintsList.push({
      video: {
        deviceId: { exact: deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    // 4. Basic device constraint
    constraintsList.push({
      video: {
        deviceId: { ideal: deviceId },
      },
      audio: false,
    });
  } else {
    // 1. Fast ideal HD resolution with target facing mode
    constraintsList.push({
      video: {
        facingMode: { ideal: targetFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    // 2. Target facing mode basic
    constraintsList.push({
      video: {
        facingMode: { ideal: targetFacingMode },
      },
      audio: false,
    });
  }

  // 5. Standard generic 720p fallback
  constraintsList.push({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });

  // 6. Ultra-safe basic video fallback
  constraintsList.push({
    video: true,
    audio: false,
  });

  let lastError: any = null;
  for (let i = 0; i < constraintsList.length; i++) {
    const constraints = constraintsList[i];
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      registerGlobalMediaStream(stream);
      return stream;
    } catch (err: any) {
      lastError = err;
      const isBusy =
        err.name === 'NotReadableError' ||
        err.name === 'TrackStartError' ||
        (err.message && err.message.toLowerCase().includes('could not start video source'));

      // If video source is busy or locked, pause 200ms before trying the next constraint
      if (isBusy && i < constraintsList.length - 1) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }

  // Final retry if error was "Could not start video source" / NotReadableError
  if (
    lastError &&
    (lastError.name === 'NotReadableError' ||
      lastError.name === 'TrackStartError' ||
      (lastError.message && lastError.message.toLowerCase().includes('could not start video source')))
  ) {
    try {
      // Yield 350ms for any hardware lock to release, then attempt generic video stream
      await new Promise((r) => setTimeout(r, 350));
      const fallbackStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      registerGlobalMediaStream(fallbackStream);
      return fallbackStream;
    } catch (retryErr: any) {
      lastError = retryErr;
    }
  }

  throw lastError || new Error('Could not initialize camera stream on this device.');
}

/**
 * Create a synthetic live camera stream for environments where physical video capture is unavailable
 * or blocked by OS permissions. Renders an official biometric alignment test card.
 */
export function createSyntheticCameraStream(): MediaStream {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  const render = () => {
    if (!ctx) return;
    // Dark biometric backdrop
    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, '#1A1A1A');
    grad.addColorStop(1, '#111111');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Oval biometric guide
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(640, 360, 220, 280, 0, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#F36B14';
    ctx.stroke();

    // Subtle facial placeholder silhouette
    ctx.fillStyle = 'rgba(243, 107, 20, 0.16)';
    ctx.fill();

    // Eyes line guide
    ctx.beginPath();
    ctx.moveTo(520, 320);
    ctx.lineTo(760, 320);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.stroke();

    ctx.restore();

    // Text labels
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('G-VOX BIOMETRIC PHOTO STUDIO (TEST FEED)', 640, 90);

    ctx.fillStyle = '#F36B14';
    ctx.font = '15px sans-serif';
    ctx.fillText('ALIGN VOTER HEAD INSIDE OVAL • READY FOR REGISTRATION CAPTURE', 640, 120);

    ctx.fillStyle = '#FFF1E6';
    ctx.font = '13px monospace';
    ctx.fillText(new Date().toISOString(), 640, 680);
  };

  render();
  const timer = setInterval(render, 1000);

  let stream: MediaStream;
  if ((canvas as any).captureStream) {
    stream = (canvas as any).captureStream(25);
  } else {
    throw new Error('Canvas captureStream not supported in this environment');
  }

  stream.getVideoTracks().forEach((track) => {
    track.addEventListener('ended', () => {
      clearInterval(timer);
    });
  });

  registerGlobalMediaStream(stream);
  return stream;
}

/**
 * Setup a device change / disconnect watcher
 * Calls onDeviceChange when devices are added, removed, or disconnected
 */
export function setupDeviceDisconnectListener(
  onDeviceChange: (devices: MediaDeviceInfo[]) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
    return () => {};
  }

  const handler = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      onDeviceChange(devices);
    } catch (err) {
      console.warn('Error reading devices on devicechange:', err);
    }
  };

  navigator.mediaDevices.addEventListener('devicechange', handler);

  return () => {
    navigator.mediaDevices.removeEventListener('devicechange', handler);
  };
}

/**
 * Check if the current device is a mobile phone or tablet
 */
export function isMobileOrTabletDevice(): boolean {
  const p = detectPlatform();
  return p === 'android' || p === 'ios' || p === 'tablet';
}

/**
 * Find the primary front camera from the list of detected cameras
 */
export function findFrontCamera(cameras: DetectedCamera[]): DetectedCamera | undefined {
  return cameras.find((c) => c.standardCategory === 'Front Camera' || c.isFront || c.facingMode === 'user');
}

/**
 * Find the primary rear camera from the list of detected cameras
 */
export function findRearCamera(cameras: DetectedCamera[]): DetectedCamera | undefined {
  return cameras.find((c) => c.standardCategory === 'Rear Camera' || c.isRear || c.facingMode === 'environment');
}

/**
 * Switch to the next available camera in cycle (front -> rear -> external -> built-in)
 */
export function getNextCamera(cameras: DetectedCamera[], currentDeviceId: string): DetectedCamera | undefined {
  if (!cameras || cameras.length === 0) return undefined;
  if (cameras.length === 1) return cameras[0];
  const currentIndex = cameras.findIndex((c) => c.deviceId === currentDeviceId);
  if (currentIndex === -1) return cameras[0];
  const nextIndex = (currentIndex + 1) % cameras.length;
  return cameras[nextIndex];
}

