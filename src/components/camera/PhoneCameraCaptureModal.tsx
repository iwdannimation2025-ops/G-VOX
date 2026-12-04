import React, { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  QrCode,
  Camera,
  RefreshCw,
  CheckCircle2,
  Copy,
  Check,
  Zap,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import QRCodeLib from 'qrcode';
import { optimizePassportFile } from '../../utils/imageOptimizer';
import { AdminModalFrame } from '../admin/AdminModalFrame';

export interface PhoneCameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (photoBase64: string, deviceInfo: string) => void;
  voterName?: string;
  voterId?: string;
  zIndexClass?: string;
}

export const PhoneCameraCaptureModal: React.FC<PhoneCameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapture,
  voterName = 'Voter',
  voterId = '',
  zIndexClass = 'z-[70]',
}) => {
  const [sessionId, setSessionId] = useState<string>(() => `sync-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [isWaitingForPhone, setIsWaitingForPhone] = useState<boolean>(true);
  const [receivedPhoto, setReceivedPhoto] = useState<string | null>(null);
  const [phoneDeviceLabel, setPhoneDeviceLabel] = useState<string>('Phone Camera');
  const [isProcessingLocal, setIsProcessingLocal] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'qr' | 'direct'>('qr');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const directCameraInputRef = useRef<HTMLInputElement | null>(null);
  const pollIntervalRef = useRef<any>(null);

  // Generate session pairing URL
  const pairingUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/?phoneCaptureSession=${sessionId}`
    : '';

  // Initialize session and QR Code
  useEffect(() => {
    if (!isOpen) {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      return;
    }

    const newSession = `sync-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    setSessionId(newSession);
    setReceivedPhoto(null);
    setIsWaitingForPhone(true);

    const targetUrl = `${window.location.origin}/?phoneCaptureSession=${newSession}`;
    QRCodeLib.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#F36B14',
        light: '#ffffff',
      },
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((err) => console.warn('QR code generation error:', err));

    // Register session on backend
    fetch('/api/photo-sync/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: newSession }),
    }).catch(() => {});

    // Start polling for photo uploads from phone
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/photo-sync/check/${newSession}`);
        const data = await res.json();
        if (data.success && data.hasPhoto && data.photo) {
          setReceivedPhoto(data.photo);
          setPhoneDeviceLabel(data.device || 'Mobile Phone Camera');
          setIsWaitingForPhone(false);
          clearInterval(pollIntervalRef.current);
        }
      } catch {
        // network polling silent catch
      }
    }, 1500);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [isOpen]);

  // Handle direct file input on smartphone or browser
  const handleDirectCameraSnap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingLocal(true);
    try {
      const optimized = await optimizePassportFile(file);
      setReceivedPhoto(optimized.optimizedBase64);
      setPhoneDeviceLabel(`Native Phone Camera (${file.name})`);
      setIsWaitingForPhone(false);
    } catch (err: any) {
      console.warn('Direct phone snap error:', err);
    } finally {
      setIsProcessingLocal(false);
      e.target.value = '';
    }
  };

  const handleCopyLink = () => {
    if (!pairingUrl) return;
    navigator.clipboard.writeText(pairingUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleConfirmAndUse = () => {
    if (!receivedPhoto) return;
    onCapture(receivedPhoto, phoneDeviceLabel);
    onClose();
  };

  const handleRetake = () => {
    setReceivedPhoto(null);
    setIsWaitingForPhone(true);
  };

  if (!isOpen) return null;

  return (
    <AdminModalFrame
      id="phone-camera-capture-modal-overlay"
      onClose={onClose}
      zIndexClass={zIndexClass}
      title="Capture from Phone Camera"
      subtitle={voterName ? `Mobile Sync · Taking photo for ${voterName}` : 'Mobile Sync · Wireless voter photograph capture'}
      icon={<Smartphone className="w-5 h-5" />}
      headerTone="orange"
      defaultSize="lg"
      customBodyLayout
      footer={
        <div className="w-full flex items-center justify-between text-xs text-[#C2510A] gap-2">
          <span className="flex items-center gap-1.5 font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            <span>Automatic 3:4 aspect ratio passport cropping</span>
          </span>

          <button
            type="button"
            onClick={onClose}
            className="admin-cmd-btn admin-cmd-btn-surface px-4 py-1.5 text-xs"
          >
            Cancel
          </button>
        </div>
      }
    >
      {/* Hidden Native Camera Input for Direct Shutter */}
      <input
        ref={directCameraInputRef}
        type="file"
        accept="image/*"
        capture={facingMode}
        className="hidden"
        onChange={handleDirectCameraSnap}
      />

      {/* Tab Selector */}
      <div className="bg-[#FFF1E6] border-b border-[#F36B14]/20 px-5 py-2.5 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('qr')}
          className={`admin-cmd-btn !rounded-lg flex-1 py-2 px-3 text-xs gap-2 ${
            activeTab === 'qr'
              ? 'admin-cmd-btn-primary'
              : 'admin-cmd-btn-surface'
          }`}
        >
          <QrCode className="w-4 h-4 shrink-0" />
          <span>Wireless QR Code Pairing</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('direct');
            directCameraInputRef.current?.click();
          }}
          className={`admin-cmd-btn !rounded-lg flex-1 py-2 px-3 text-xs gap-2 ${
            activeTab === 'direct'
              ? 'admin-cmd-btn-primary'
              : 'admin-cmd-btn-surface'
          }`}
        >
          <Camera className="w-4 h-4 shrink-0" />
          <span>Open Phone Camera Shutter</span>
        </button>
      </div>

      {/* Modal Body */}
      <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-4">
          {receivedPhoto ? (
            /* PHOTO RECEIVED VIEW */
            <div className="text-center space-y-4 animate-in zoom-in-95">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#FFF1E6] text-[#111111] text-xs font-bold border border-[#F36B14]/30 shadow-xs">
                <CheckCircle2 className="w-4 h-4 text-[#F36B14]" />
                <span>Photograph Successfully Received from Phone!</span>
              </div>

              <div className="relative w-44 h-58 mx-auto rounded-2xl overflow-hidden border-2 border-[#F36B14] shadow-xl bg-[#111111]">
                <img src={receivedPhoto} alt="Voter Passport from Phone" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                <div className="absolute bottom-1.5 inset-x-1.5 bg-black/80 backdrop-blur-xs text-white text-[10px] font-mono py-1 rounded-lg">
                  {phoneDeviceLabel}
                </div>
              </div>

              <p className="text-xs text-[#111111]/75 max-w-sm mx-auto">
                Official 3:4 passport crop and resolution optimization applied. Click <strong className="text-[#111111]">Save to Registration Form</strong> to stage this voter photo.
              </p>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleConfirmAndUse}
                  className="admin-cmd-btn admin-cmd-btn-primary flex-1 min-h-[44px] py-2.5 px-4 text-xs gap-2"
                >
                  <Check className="w-4 h-4 text-white shrink-0" />
                  <span>Save to Registration Form</span>
                </button>

                <button
                  type="button"
                  onClick={handleRetake}
                  className="admin-cmd-btn admin-cmd-btn-surface min-h-[44px] py-2.5 px-4 text-xs gap-2"
                >
                  <RotateCcw className="w-4 h-4 text-[#F36B14] shrink-0" />
                  <span>Take Another Photo</span>
                </button>
              </div>
            </div>
          ) : activeTab === 'qr' ? (
            /* QR CODE WIRELESS PAIRING VIEW */
            <div className="text-center space-y-4">
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-[#111111]">
                  Scan QR Code with Phone Camera
                </h4>
                <p className="text-xs text-[#111111]/75 max-w-sm mx-auto">
                  Open your smartphone's camera app or QR scanner and point it at the code below to launch the voter photo shutter.
                </p>
              </div>

              {/* QR Code Container */}
              <div className="p-4 bg-white border-2 border-[#F36B14]/25 rounded-2xl shadow-md inline-block relative group">
                {qrCodeDataUrl ? (
                  <img
                    src={qrCodeDataUrl}
                    alt="Pairing QR Code"
                    referrerPolicy="no-referrer"
                    className="w-52 h-52 mx-auto rounded-xl"
                  />
                ) : (
                  <div className="w-52 h-52 flex flex-col items-center justify-center bg-[#FFF1E6] rounded-xl text-[#C2510A] gap-2">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#F36B14]" />
                    <span className="text-xs font-semibold">Generating Pairing Code...</span>
                  </div>
                )}

                {/* Live waiting badge */}
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-[#F36B14] text-white text-[10px] font-black px-3 py-0.5 rounded-lg shadow-sm flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-white" />
                  <span>Waiting for Phone Snapshot</span>
                </div>
              </div>

              {/* Direct Shutter Trigger Backup */}
              <div className="p-3 bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl flex items-center justify-between gap-3 text-left">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-[#111111] flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#F36B14] fill-[#F36B14]" />
                    <span>Already on your phone?</span>
                  </span>
                  <span className="text-[11px] text-[#111111]/75">
                    Tap to trigger the phone camera shutter right now.
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => directCameraInputRef.current?.click()}
                  className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs shrink-0"
                >
                  Snap from Phone
                </button>
              </div>

              {/* Copy URL Link Option */}
              <div className="pt-1 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={pairingUrl}
                  className="flex-1 bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl px-3 py-2 text-[11px] text-[#111111] font-mono select-all truncate"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="admin-cmd-btn admin-cmd-btn-primary px-3.5 py-2 text-xs gap-1.5 shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-white shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                  <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
            </div>
          ) : (
            /* DIRECT PHONE CAMERA SHUTTER VIEW */
            <div className="text-center space-y-5 py-4">
              <div className="w-16 h-16 bg-[#FFF1E6] text-[#F36B14] rounded-2xl flex items-center justify-center mx-auto border border-[#F36B14]/30">
                <Camera className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-[#111111]">
                  Open Phone Native Shutter
                </h4>
                <p className="text-xs text-[#111111]/75 max-w-sm mx-auto">
                  Triggers your phone's built-in camera app with full resolution, autofocus, and lens selection.
                </p>
              </div>

              {/* Lens Selection */}
              <div className="flex items-center justify-center gap-2 max-w-xs mx-auto">
                <button
                  type="button"
                  onClick={() => setFacingMode('environment')}
                  className={`admin-cmd-btn !rounded-lg flex-1 py-1.5 px-3 text-xs ${
                    facingMode === 'environment'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-surface'
                  }`}
                >
                  Rear Camera
                </button>
                <button
                  type="button"
                  onClick={() => setFacingMode('user')}
                  className={`admin-cmd-btn !rounded-lg flex-1 py-1.5 px-3 text-xs ${
                    facingMode === 'user'
                      ? 'admin-cmd-btn-primary'
                      : 'admin-cmd-btn-surface'
                  }`}
                >
                  Front Camera
                </button>
              </div>

              <button
                type="button"
                onClick={() => directCameraInputRef.current?.click()}
                disabled={isProcessingLocal}
                className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[48px] py-3 px-6 text-sm gap-2"
              >
                {isProcessingLocal ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin shrink-0" />
                    <span>Processing Photo...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-5 h-5 shrink-0" />
                    <span>Launch Camera Shutter Now</span>
                  </>
                )}
              </button>
            </div>
          )}
      </div>
    </AdminModalFrame>
  );
};
