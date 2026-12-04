import React, { useState, useRef, useEffect } from 'react';
import { Camera, Check, RotateCcw, Upload, Smartphone, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { optimizePassportFile } from '../../utils/imageOptimizer';

interface MobilePhoneCameraUploaderProps {
  sessionId: string;
  onDone?: () => void;
}

export const MobilePhoneCameraUploader: React.FC<MobilePhoneCameraUploaderProps> = ({
  sessionId,
  onDone,
}) => {
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isUploaded, setIsUploaded] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-launch camera when opened on phone if no photo taken yet
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!photoPreview && fileInputRef.current) {
        fileInputRef.current.click();
      }
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  const handleCameraFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);
    setIsProcessing(true);
    try {
      const optimized = await optimizePassportFile(file);
      setPhotoPreview(optimized.optimizedBase64);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to process voter photograph from phone camera.');
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  const handleUploadPhoto = async () => {
    if (!photoPreview) return;

    setIsUploading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/photo-sync/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          photo: photoPreview,
          deviceInfo: `Phone Camera (${navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Android'})`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsUploaded(true);
      } else {
        setErrorMessage(data.message || 'Failed to beam photograph to registration form.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Connection error. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRetake = () => {
    setPhotoPreview(null);
    setIsUploaded(false);
    setErrorMessage(null);
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 150);
  };

  return (
    <div className="min-h-screen bg-[#F36B14] text-white flex flex-col items-center justify-between p-4 sm:p-6 select-none">
      {/* Hidden Native Phone Camera Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture={facingMode}
        className="hidden"
        onChange={handleCameraFileChange}
      />

      {/* Top Header */}
      <header className="w-full max-w-md text-center py-4 space-y-1.5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white text-[#C2510A] text-xs font-extrabold uppercase tracking-wider shadow-xs">
          <Smartphone className="w-3.5 h-3.5 text-[#F36B14]" />
          <span>G-VOX Voter Registration Phone Shutter</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
          Capture Voter Photograph
        </h1>
        <p className="text-xs text-white/90">
          Photos taken here are automatically cropped and beamed to the registration screen.
        </p>
      </header>

      {/* Main Body */}
      <main className="w-full max-w-md flex-1 flex flex-col items-center justify-center my-4">
        {errorMessage && (
          <div className="w-full mb-4 p-3 bg-white border-2 border-[#D95A0B] rounded-xl text-[#111111] text-xs flex items-center gap-2 shadow-md">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F36B14]" />
            <span className="font-semibold">{errorMessage}</span>
          </div>
        )}

        {isUploaded ? (
          /* SUCCESS VIEW */
          <div className="w-full bg-white border-2 border-[#D95A0B] rounded-2xl p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 text-[#111111]">
            <div className="w-16 h-16 bg-[#FFF1E6] text-[#F36B14] border border-[#F36B14]/30 rounded-2xl flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10 text-[#F36B14]" />
            </div>

            <div>
              <h2 className="text-lg font-black text-[#111111]">Photograph Transferred!</h2>
              <p className="text-xs text-[#111111]/75 mt-1">
                The passport photo has been beamed directly to the voter registration form. You can now return to the registration screen.
              </p>
            </div>

            {photoPreview && (
              <div className="w-32 h-40 mx-auto rounded-xl overflow-hidden border-2 border-[#F36B14] shadow-md bg-[#FFF1E6]">
                <img src={photoPreview} alt="Captured Passport" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </div>
            )}

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRetake}
                className="admin-cmd-btn admin-cmd-btn-soft w-full py-3 text-xs gap-2"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Take Another Photo</span>
              </button>

              {onDone && (
                <button
                  type="button"
                  onClick={onDone}
                  className="admin-cmd-btn admin-cmd-btn-primary w-full py-3 text-xs"
                >
                  Return to Home
                </button>
              )}
            </div>
          </div>
        ) : photoPreview ? (
          /* PREVIEW VIEW */
          <div className="w-full bg-white border border-[#F36B14]/25 rounded-2xl p-5 text-center space-y-4 shadow-2xl text-[#111111]">
            <div className="flex items-center justify-between text-xs text-[#111111] font-bold px-1">
              <span>Preview Photograph</span>
              <span className="text-[#C2510A] text-[11px] font-mono tabular-nums">3:4 Official Passport Ratio</span>
            </div>

            <div className="relative w-48 h-64 mx-auto rounded-2xl overflow-hidden border-2 border-[#F36B14] shadow-lg bg-[#111111]">
              <img src={photoPreview} alt="Passport Preview" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              <div className="absolute top-2 inset-x-2 bg-black/80 backdrop-blur-xs text-white text-[10px] font-bold py-1 px-2 rounded-lg">
                Official Voter ID Crop
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={handleUploadPhoto}
                disabled={isUploading}
                className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[48px] py-3 px-4 text-sm gap-2"
              >
                {isUploading ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin text-white shrink-0" />
                    <span>Beaming to Registration Screen...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-5 h-5 text-white shrink-0" />
                    <span>Send to Registration Form</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRetake}
                disabled={isUploading}
                className="admin-cmd-btn admin-cmd-btn-soft w-full min-h-[44px] py-2.5 px-4 text-xs gap-2"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Retake Photograph</span>
              </button>
            </div>
          </div>
        ) : (
          /* IDLE / LAUNCH CAMERA VIEW */
          <div className="w-full bg-white border border-[#F36B14]/25 rounded-2xl p-6 text-center space-y-6 shadow-2xl text-[#111111]">
            <div className="w-20 h-20 bg-[#F36B14] rounded-2xl flex items-center justify-center mx-auto shadow-lg">
              <Camera className="w-10 h-10 text-white" />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-black text-[#111111]">Ready to Capture</h2>
              <p className="text-xs text-[#111111]/75 max-w-xs mx-auto">
                Tap below to open your phone's camera, center the voter's face, and take the official registration photograph.
              </p>
            </div>

            {/* Lens Selector */}
            <div className="flex items-center justify-center gap-1.5 bg-[#FFF1E6]/80 p-1.5 rounded-xl border border-[#F36B14]/25 max-w-xs mx-auto">
              <button
                type="button"
                onClick={() => setFacingMode('environment')}
                className={`admin-cmd-btn !rounded-lg flex-1 py-1.5 px-3 text-xs ${
                  facingMode === 'environment'
                    ? 'admin-cmd-btn-primary'
                    : 'admin-cmd-btn-ghost text-[#111111]'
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
                    : 'admin-cmd-btn-ghost text-[#111111]'
                }`}
              >
                Front Camera (Selfie)
              </button>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="admin-cmd-btn admin-cmd-btn-primary w-full min-h-[52px] py-3.5 px-6 text-base gap-3"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin shrink-0" />
                  <span>Processing Camera Snapshot...</span>
                </>
              ) : (
                <>
                  <Camera className="w-6 h-6 shrink-0" />
                  <span>Open Phone Camera Shutter</span>
                </>
              )}
            </button>
          </div>
        )}
      </main>

      {/* Footer Instructions */}
      <footer className="w-full max-w-md text-center py-2">
        <p className="text-[11px] text-white/90 font-medium tabular-nums">
          Session ID: <span className="font-mono text-white font-bold">{sessionId}</span> • Connected to Active Portal
        </p>
      </footer>
    </div>
  );
};
