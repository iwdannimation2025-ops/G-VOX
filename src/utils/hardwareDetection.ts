/**
 * Universal Camera Hardware Detection & WebRTC Video Device Management Engine
 * Uses standard browser MediaDevices API (navigator.mediaDevices.enumerateDevices & getUserMedia)
 * to detect, classify, authorize, and switch across all video input devices:
 * - Mobile phone front & rear cameras (Android / iPhone)
 * - Tablet front & rear cameras (iPad / Android tablets)
 * - Laptop built-in webcams (Windows / macOS / Linux)
 * - Desktop webcams
 * - External USB webcams & compatible professional cameras via USB capture cards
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

export type CameraPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'
  | 'insecure'
  | 'error';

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
  hasRealLabel?: boolean;
}

export interface CameraHardwareStatus {
  cameraConnected: boolean;
  cameraError: string | null;
  availableCameras: DetectedCamera[];
  selectedCamera: DetectedCamera | null;
}

export interface CameraDetectionResult {
  cameras: DetectedCamera[];
  preferredCamera: DetectedCamera | null;
  error: string | null;
  permissionState: CameraPermissionState;
  instructions?: string[];
}

export interface FormattedCameraError {
  title: string;
  message: string;
  instructions: string[];
  isPermissionDenied: boolean;
  isNoCamera: boolean;
  isBusy: boolean;
  isInsecure: boolean;
  isUnsupported: boolean;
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
 * Return clear, device-aware instructions for enabling camera permissions in browser settings
 */
export function getCameraPermissionInstructions(platform?: DevicePlatform): string[] {
  const p = platform || detectPlatform();
  if (p === 'ios') {
    return [
      'Tap the "aA" or Website Settings icon in the Safari address bar, choose Camera -> Allow.',
      'Or open iPhone/iPad Settings -> Safari (or your browser) -> Camera -> Allow.',
      'Reload or tap "Retry Camera Access" after enabling permission, or use "Upload Image".',
    ];
  }
  if (p === 'android') {
    return [
      'Tap the padlock or tune icon next to the website address in Chrome/Edge.',
      'Open Permissions -> Camera and switch it to "Allow".',
      'Tap "Retry Camera Access" below, or switch to "Upload Image" from gallery.',
    ];
  }
  return [
    'Click the camera or site-settings (lock/tune) icon on the left side of your browser address bar.',
    'Set Camera permission to "Allow" for this site.',
    'Ensure no other app (Zoom, Teams, OBS, Camera app) is locking the webcam, then click "Retry Camera Access" — or use "Upload Image".',
  ];
}

/**
 * Check if current runtime supports WebRTC MediaDevices API and is in a secure context (HTTPS/localhost)
 */
export function isCameraEnvironmentSupported(): {
  supported: boolean;
  secureContext: boolean;
  reason?: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, secureContext: false, reason: 'Browser media APIs are unavailable.' };
  }

  const secure =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!secure) {
    return {
      supported: false,
      secureContext: false,
      reason: 'Live camera access requires a secure HTTPS connection (or localhost). You can still upload an existing photo.',
    };
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !navigator.mediaDevices.enumerateDevices) {
    return {
      supported: false,
      secureContext: true,
      reason: 'This browser does not support WebRTC camera capture (MediaDevices API). Please update your browser or use Image Upload.',
    };
  }

  return { supported: true, secureContext: true };
}

/**
 * Query browser camera permission state safely without triggering a prompt
 */
export async function queryCameraPermissionState(): Promise<CameraPermissionState> {
  const env = isCameraEnvironmentSupported();
  if (!env.secureContext) return 'insecure';
  if (!env.supported) return 'unsupported';

  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
      if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
        return status.state;
      }
    }
  } catch {
    // Firefox / Safari may not support Permissions API for 'camera'
  }
  return 'prompt';
}

/**
 * Format any camera initialization/permission error into clear user-facing diagnostics & steps
 */
export function formatCameraError(err: any): FormattedCameraError {
  const platform = detectPlatform();
  const env = isCameraEnvironmentSupported();

  if (!env.secureContext) {
    return {
      title: 'HTTPS Required for Live Camera',
      message: env.reason || 'Camera access requires HTTPS.',
      instructions: [
        'Open this portal using https:// to enable live webcam/phone camera capture.',
        'Alternatively, use the "Upload Image" tab to select and crop an existing photograph.',
      ],
      isPermissionDenied: false,
      isNoCamera: false,
      isBusy: false,
      isInsecure: true,
      isUnsupported: false,
    };
  }

  if (!env.supported) {
    return {
      title: 'Browser Camera Unsupported',
      message: env.reason || 'MediaDevices API is unavailable.',
      instructions: [
        'Use a modern browser such as Chrome, Edge, Safari, or Firefox.',
        'Or use "Upload Image" to select a photo from your device.',
      ],
      isPermissionDenied: false,
      isNoCamera: false,
      isBusy: false,
      isInsecure: false,
      isUnsupported: true,
    };
  }

  const name = err?.name || '';
  const rawMsg = String(err?.message || '').toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    rawMsg.includes('permission') ||
    rawMsg.includes('denied')
  ) {
    return {
      title: 'Camera Permission Required',
      message: 'Camera access was denied or blocked by your browser settings.',
      instructions: getCameraPermissionInstructions(platform),
      isPermissionDenied: true,
      isNoCamera: false,
      isBusy: false,
      isInsecure: false,
      isUnsupported: false,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || rawMsg.includes('no camera')) {
    return {
      title: 'No Camera Device Detected',
      message: 'No built-in, USB, or mobile camera was found on this device.',
      instructions: [
        'Connect an external USB webcam or capture card and click "Refresh Cameras".',
        'Or switch to "Upload Image" to upload and crop a portrait from your device.',
      ],
      isPermissionDenied: false,
      isNoCamera: true,
      isBusy: false,
      isInsecure: false,
      isUnsupported: false,
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    name === 'AbortError' ||
    rawMsg.includes('could not start video source') ||
    rawMsg.includes('in use')
  ) {
    return {
      title: 'Camera Temporarily Busy',
      message: 'The selected camera is currently in use by another application or browser tab.',
      instructions: [
        'Close other apps using the camera (Zoom, Teams, Camera app, OBS) and click "Retry Camera".',
        'Or choose another connected camera from the dropdown, or use "Upload Image".',
      ],
      isPermissionDenied: false,
      isNoCamera: false,
      isBusy: true,
      isInsecure: false,
      isUnsupported: false,
    };
  }

  return {
    title: 'Camera Initialization Notice',
    message: err?.message || 'Unable to start the selected camera.',
    instructions: [
      'Click "Refresh Cameras" or select another camera from the dropdown.',
      'You can also upload an image from your device at any time.',
    ],
    isPermissionDenied: false,
    isNoCamera: false,
    isBusy: false,
    isInsecure: false,
    isUnsupported: false,
  };
}

/**
 * Classify a camera by its device label, index, and platform
 */
export function classifyCamera(
  device: { deviceId: string; label: string; kind?: string },
  index: number,
  platform: DevicePlatform
): DetectedCamera {
  const rawLabel = (device.label || '').trim();
  const label = rawLabel.toLowerCase();
  const isMobileOrTablet = platform === 'android' || platform === 'ios' || platform === 'tablet';

  // Phone / Mobile camera detection (native on phone or connected via Continuity / DroidCam / Camo / Iriun)
  const isPhoneCamera =
    isMobileOrTablet ||
    /phone|iphone|android|droidcam|camo|iriun|epoccam|continuity|wireless cam|mobile cam/i.test(label);

  // External USB Camera & Capture Card detection (UVC, Logitech, Elgato, Magewell, Blackmagic, DSLR capture, etc.)
  const isExternalUsb =
    !isPhoneCamera &&
    (/usb|external|c920|c922|c930|brio|streamcam|cam link|camlink|avermedia|obs|capture|elgato|uvc|plug-in|external camera|webcam c|hd pro|logitech|razer|sony|nikon|canon|lumix|fujifilm|panasonic|dslr|gopro|ndi|blackmagic|epiphan|magewell|ptz|meeting|conference|anker|depstech|nexigo|aukey|creative|trust|ausdom|hd usb|uvc camera|video capture|hdmi/i.test(
      label
    ) ||
      (!isMobileOrTablet &&
        index > 0 &&
        rawLabel.length > 0 &&
        !/internal|integrated|built-in|facetime|inbuilt|laptop|ir camera|windows hello/i.test(label)));

  // Front vs Back detection
  const isFront =
    /front|user|selfie|facing front|facetime front|true_depth|truedepth|camera2 1|front-facing/i.test(label) ||
    (isPhoneCamera && !/back|rear|environment|wide|telephoto|main|camera2 0/i.test(label) && index === 1);

  const isBack =
    /back|rear|environment|facing back|facetime back|wide|ultra wide|telephoto|main camera|triple|dual|back camera|camera2 0|rear-facing/i.test(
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
    priority = 1;
  } else {
    sourceType = 'device';
    const isLaptop =
      platform === 'macos' ||
      /internal|integrated|built-in|facetime|laptop|easynote|inbuilt|webcam/i.test(label);

    if (isLaptop) {
      category = 'Laptop Webcam';
      priority = 3;
    } else {
      category = 'Desktop Webcam';
      priority = 3;
    }
    facingMode = 'user';
  }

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

  let cleanLabel = rawLabel;
  if (!cleanLabel) {
    if (category === 'Android Phone Rear Camera') cleanLabel = `Phone Rear Camera ${index + 1}`;
    else if (category === 'Android Phone Front Camera') cleanLabel = `Phone Front Camera ${index + 1}`;
    else if (category === 'iPhone Rear Camera') cleanLabel = `iPhone Rear Camera ${index + 1}`;
    else if (category === 'iPhone Front Camera') cleanLabel = `iPhone Front Camera ${index + 1}`;
    else if (category === 'Tablet Camera') cleanLabel = `Tablet Camera (${facingMode === 'environment' ? 'Rear' : 'Front'})`;
    else if (category === 'External USB Camera') cleanLabel = `External USB Camera ${index + 1}`;
    else if (category === 'Laptop Webcam') cleanLabel = `Built-in Camera ${index + 1}`;
    else cleanLabel = `Camera ${index + 1}`;
  }

  return {
    deviceId: device.deviceId || `cam-slot-${index}`,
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
    hasRealLabel: rawLabel.length > 0 && Boolean(device.deviceId),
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
    (c) =>
      c.sourceType === 'phone' ||
      c.standardCategory === 'Front Camera' ||
      c.standardCategory === 'Rear Camera' ||
      c.standardCategory === 'Phone Camera'
  );
}

/**
 * Format camera label for display in the standard camera selection dropdown
 */
export function formatCameraDropdownLabel(cam: DetectedCamera): string {
  const sourcePrefix =
    cam.sourceType === 'phone'
      ? cam.isRear
        ? 'Rear Camera'
        : cam.isFront
        ? 'Front Camera'
        : 'Phone Camera'
      : cam.sourceType === 'external'
      ? 'External USB'
      : 'Built-in';

  const rawLabel = cam.label || cam.standardCategory;
  return `${sourcePrefix} — ${rawLabel}`;
}

// Memory cache for detected cameras (invalidated automatically on permission changes & devicechange)
let cachedCameraList: {
  timestamp: number;
  result: CameraDetectionResult;
} | null = null;
const CACHE_TTL_MS = 10000;

export function invalidateCameraCache(): void {
  cachedCameraList = null;
}

// Track all active streams globally across components to prevent hardware lock collisions
const activeGlobalStreams = new Set<MediaStream>();

export function registerGlobalMediaStream(stream: MediaStream): void {
  activeGlobalStreams.add(stream);
  stream.getTracks().forEach((track) => {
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

export function isSyntheticDeviceId(deviceId?: string): boolean {
  return !deviceId || deviceId.trim().length === 0 || deviceId.startsWith('cam-slot-');
}

/**
 * Sort cameras cleanly according to device type
 */
function sortDetectedCameras(classified: DetectedCamera[], isMobile: boolean): DetectedCamera[] {
  return [...classified].sort((a, b) => {
    if (isMobile) {
      if (a.isRear && !b.isRear) return -1;
      if (!a.isRear && b.isRear) return 1;
    } else {
      if (a.isUsb && !b.isUsb) return -1;
      if (!a.isUsb && b.isUsb) return 1;
    }
    return a.priority - b.priority;
  });
}

/**
 * Enumerate all connected video input devices.
 * When `requestPermission` is true, requests browser camera permission FIRST if labels/deviceIds
 * are hidden, stops the temporary probe stream cleanly, and refreshes `enumerateDevices()`
 * so all real camera device names and IDs are returned.
 */
export async function detectAvailableCameras(
  forceRefresh = false,
  requestPermission = false
): Promise<CameraDetectionResult> {
  const env = isCameraEnvironmentSupported();
  const platform = detectPlatform();

  if (!env.secureContext) {
    return {
      cameras: [],
      preferredCamera: null,
      error: env.reason || 'HTTPS is required to access device cameras.',
      permissionState: 'insecure',
      instructions: [
        'Use an HTTPS URL (or localhost) to activate live camera detection.',
        'You can upload an existing photo from your device at any time.',
      ],
    };
  }

  if (!env.supported) {
    return {
      cameras: [],
      preferredCamera: null,
      error: env.reason || 'WebRTC MediaDevices API is not supported on this browser.',
      permissionState: 'unsupported',
      instructions: ['Switch to a modern browser or use the Image Upload option.'],
    };
  }

  let permissionState = await queryCameraPermissionState();
  if (permissionState === 'denied') {
    return {
      cameras: [],
      preferredCamera: null,
      error: 'Camera permission is currently blocked in browser settings.',
      permissionState: 'denied',
      instructions: getCameraPermissionInstructions(platform),
    };
  }

  // Return cached result only when we don't need a fresh permission probe and labels were already populated
  if (
    !forceRefresh &&
    !requestPermission &&
    cachedCameraList &&
    Date.now() - cachedCameraList.timestamp < CACHE_TTL_MS &&
    cachedCameraList.result.cameras.every((c) => c.hasRealLabel)
  ) {
    return cachedCameraList.result;
  }

  try {
    const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';

    let devices = await navigator.mediaDevices.enumerateDevices();
    let videoDevices = devices.filter((d) => d.kind === 'videoinput');

    const needsPermissionForLabels =
      videoDevices.length === 0 || videoDevices.some((d) => !d.label || !d.deviceId);

    // IMPORTANT: Request camera permission before relying on enumerateDevices() for labels,
    // then refresh the device list immediately after permission is granted.
    if (requestPermission && needsPermissionForLabels) {
      let probeStream: MediaStream | null = null;
      try {
        stopAllGlobalMediaStreams();
        probeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        permissionState = 'granted';
      } catch (permErr: any) {
        const formatted = formatCameraError(permErr);
        const deniedState: CameraPermissionState = formatted.isPermissionDenied
          ? 'denied'
          : formatted.isNoCamera
          ? 'granted'
          : 'error';
        invalidateCameraCache();
        return {
          cameras: [],
          preferredCamera: null,
          error: formatted.message,
          permissionState: deniedState,
          instructions: formatted.instructions,
        };
      } finally {
        if (probeStream) {
          probeStream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
          await new Promise((r) => setTimeout(r, 90));
        }
      }

      // Refresh available device list now that permission has been granted
      devices = await navigator.mediaDevices.enumerateDevices();
      videoDevices = devices.filter((d) => d.kind === 'videoinput');
    } else if (videoDevices.some((d) => Boolean(d.label) && Boolean(d.deviceId))) {
      permissionState = 'granted';
    }

    // Do NOT fabricate a fake camera if zero video inputs actually exist
    if (videoDevices.length === 0) {
      invalidateCameraCache();
      return {
        cameras: [],
        preferredCamera: null,
        error: 'No camera detected on this device. Connect a webcam or use the Upload Image option.',
        permissionState,
        instructions: [
          'Connect a built-in, external USB, or capture-card camera and click "Refresh Cameras".',
          'Or select "Upload Image" to upload and crop a portrait from your device.',
        ],
      };
    }

    const classified = sortDetectedCameras(
      videoDevices.map((dev, idx) => classifyCamera(dev, idx, platform)),
      isMobile
    );

    const preferred = classified[0] || null;
    const finalResult: CameraDetectionResult = {
      cameras: classified,
      preferredCamera: preferred,
      error: null,
      permissionState,
    };

    if (classified.some((c) => c.hasRealLabel)) {
      cachedCameraList = { timestamp: Date.now(), result: finalResult };
    }

    return finalResult;
  } catch (err: any) {
    const formatted = formatCameraError(err);
    return {
      cameras: [],
      preferredCamera: null,
      error: formatted.message,
      permissionState: formatted.isPermissionDenied ? 'denied' : 'error',
      instructions: formatted.instructions,
    };
  }
}

/**
 * Explicitly request camera permission AND return the newly refreshed list of cameras with real labels
 */
export async function requestCameraPermissionAndEnumerate(): Promise<CameraDetectionResult> {
  invalidateCameraCache();
  return detectAvailableCameras(true, true);
}

/**
 * Request a clean camera MediaStream using exact deviceId when selected, with facingMode & generic fallbacks.
 * Properly stops any previously active global streams first to avoid multi-stream contention.
 */
export async function request720pCameraStream(
  deviceId?: string,
  facingMode?: 'user' | 'environment'
): Promise<MediaStream> {
  const env = isCameraEnvironmentSupported();
  if (!env.secureContext) {
    throw new Error(env.reason || 'HTTPS connection is required to access device cameras.');
  }
  if (!env.supported || !navigator.mediaDevices?.getUserMedia) {
    throw new Error(env.reason || 'WebRTC MediaDevices API is not supported on this browser.');
  }

  // Stop any previously active streams cleanly before opening a new stream
  stopAllGlobalMediaStreams();
  await new Promise((r) => setTimeout(r, 150));

  const platform = detectPlatform();
  const isMobile = platform === 'android' || platform === 'ios' || platform === 'tablet';
  const targetFacingMode = facingMode || (isMobile ? 'environment' : 'user');
  const hasRealDeviceId = !isSyntheticDeviceId(deviceId);

  const constraintsList: MediaStreamConstraints[] = [];

  if (hasRealDeviceId && deviceId) {
    // 1. Exact selected deviceId + ideal 720p (ensures USB / Front / Rear switch strictly uses chosen hardware)
    constraintsList.push({
      video: {
        deviceId: { exact: deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    // 2. Exact selected deviceId without resolution constraint (supports older / pro capture cards)
    constraintsList.push({
      video: {
        deviceId: { exact: deviceId },
      },
      audio: false,
    });
    // 3. Ideal deviceId fallback
    constraintsList.push({
      video: {
        deviceId: { ideal: deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } else {
    // Mobile/generic facingMode constraints (when no specific deviceId or slot placeholder)
    constraintsList.push({
      video: {
        facingMode: { ideal: targetFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    constraintsList.push({
      video: {
        facingMode: { ideal: targetFacingMode },
      },
      audio: false,
    });
  }

  // Final generic fallbacks if hardware rejected resolution or specific facing constraints
  constraintsList.push({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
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
      invalidateCameraCache();
      return stream;
    } catch (err: any) {
      lastError = err;

      // Never hammer browser repeatedly if user denied permission
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'SecurityError') {
        throw err;
      }

      const isBusy =
        err?.name === 'NotReadableError' ||
        err?.name === 'TrackStartError' ||
        (err?.message && err.message.toLowerCase().includes('could not start video source'));

      if (isBusy && i < constraintsList.length - 1) {
        await new Promise((r) => setTimeout(r, 220));
      }
    }
  }

  throw lastError || new Error('Could not initialize camera stream on this device.');
}

/**
 * Create a synthetic live camera stream only when explicitly requested as a diagnostic fallback.
 */
export function createSyntheticCameraStream(): MediaStream {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  const render = () => {
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, '#1A1A1A');
    grad.addColorStop(1, '#111111');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(640, 360, 220, 280, 0, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#F36B14';
    ctx.stroke();

    ctx.fillStyle = 'rgba(243, 107, 20, 0.16)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(520, 320);
    ctx.lineTo(760, 320);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('G-VOX BIOMETRIC PHOTO STUDIO (TEST FEED)', 640, 90);

    ctx.fillStyle = '#F36B14';
    ctx.font = '15px sans-serif';
    ctx.fillText('ALIGN HEAD INSIDE OVAL • READY FOR CAPTURE', 640, 120);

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
    clearInterval(timer);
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
 * Invalidates camera cache and triggers callback when cameras are connected or disconnected
 */
export function setupDeviceDisconnectListener(
  onDeviceChange: (devices: MediaDeviceInfo[]) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
    return () => {};
  }

  const handler = async () => {
    invalidateCameraCache();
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
