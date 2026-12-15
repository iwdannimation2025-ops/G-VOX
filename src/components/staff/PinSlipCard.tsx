import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Voter } from '../../types';
import {
  ShieldCheck,
  Printer,
  QrCode,
  CheckCircle2,
  Copy,
  Check,
  Smartphone,
  FileText,
  User,
  RefreshCw,
  AlertCircle,
  X,
  Camera,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { downloadVoterPdf } from '../../utils/voterPdfGenerator';
import { prepareAndPrintVoterCard } from '../../utils/voterCardPrint';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { VoterPhotoCaptureModal } from '../voter/VoterPhotoCaptureModal';
import {
  formatGovVotingCode,
  getMaskedGovPinDisplay,
  isValidVoterPinInput,
} from '../../utils/votingCodeUtils';
import { formatWatLongDate } from '../../utils/watTime';

interface PinSlipCardProps {
  voter: Voter;
  plainPin: string;
  onClose: () => void;
}

export const PinSlipCard: React.FC<PinSlipCardProps> = ({ voter, plainPin, onClose }) => {
  const { election, authSession, updateVoter, voters } = useVoting();
  const [currentVoter, setCurrentVoter] = useState<Voter>(voter);
  const [showPhotoUpdateModal, setShowPhotoUpdateModal] = useState(false);
  const [isUpdatingPhoto, setIsUpdatingPhoto] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setCurrentVoter(voter);
  }, [voter]);

  const displayVoter =
    voters.find((v) => v.id === currentVoter.id || (currentVoter.voterId && v.voterId === currentVoter.voterId)) ||
    currentVoter;

  const canEditVoterPhoto = authSession?.role === 'admin' || authSession?.role === 'staff';

  useEffect(() => {
    let active = true;
    const portalVerifyUrl = `${window.location.origin}/?voterId=${encodeURIComponent(displayVoter?.voterId || '')}`;
    QRCode.toDataURL(portalVerifyUrl, {
      width: 240,
      margin: 1,
      color: {
        dark: '#F36B14',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [displayVoter?.voterId]);

  const handlePrint = async () => {
    if (!displayVoter || isPreparingPrint) return;
    setPrintError(null);
    try {
      setIsPreparingPrint(true);
      if (!qrDataUrl && displayVoter?.voterId) {
        try {
          const verifyUrl = `${window.location.origin}/?voterId=${encodeURIComponent(displayVoter.voterId)}`;
          const url = await QRCode.toDataURL(verifyUrl, {
            width: 240,
            margin: 1,
            color: { dark: '#F36B14', light: '#FFFFFF' },
          });
          setQrDataUrl(url);
        } catch {
          // Continue with QR icon fallback
        }
      }
      await prepareAndPrintVoterCard({
        elementId: 'printable-slip',
        requiredFields: [
          { label: 'Voter Name', value: displayVoter?.name || displayVoter?.fullName },
          { label: 'Voter ID', value: displayVoter?.voterId },
        ],
        onPreparingChange: setIsPreparingPrint,
      });
    } catch (err: any) {
      console.error('Error preparing voter card for printing:', err);
      setPrintError(
        err?.message ||
          'Unable to open the browser print dialog. Please allow printing on this device and retry.'
      );
      setIsPreparingPrint(false);
    }
  };

  const effectivePin =
    plainPin && isValidVoterPinInput(plainPin)
      ? formatGovVotingCode(plainPin, 'VOTING_PIN')
      : getMaskedGovPinDisplay();

  const handleCopyCredentials = () => {
    const text = `Voter: ${displayVoter?.name || displayVoter?.fullName || 'Voter'}\nVoter ID: ${displayVoter?.voterId || ''}\nVoting Access Code: Delivered via Registered SMS (Protected)\nElection: ${election?.title || 'Election'} (${election?.organization || 'Organization'})\nVote Link: ${window.location.origin}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadPdf = async () => {
    if (!displayVoter) return;
    try {
      setIsGeneratingPdf(true);
      await downloadVoterPdf({
        voter: displayVoter,
        plainPin: effectivePin,
        electionTitle: election?.title || 'GENERAL ELECTIONS',
        organization: election?.organization || 'G-VOX APPLICATION',
        sourceElementId: 'printable-slip',
      });
    } catch (err) {
      console.error('Error downloading PDF slip:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const voterPhoto = displayVoter?.passportPhoto || displayVoter?.photo || displayVoter?.voterPassportPhoto;

  return (
    <AdminModalFrame
      onClose={onClose}
      zIndexClass="z-[60]"
      title="G-VOX Secured Voter Credential Slip & PDF"
      subtitle={`${displayVoter?.name || displayVoter?.fullName || 'Voter'} · ${displayVoter?.voterId || 'Credential Slip'}`}
      icon={<CheckCircle2 className="w-5 h-5" />}
      headerTone="porcelain"
      defaultSize="xl"
      printHiddenChrome
      bodyClassName="p-3 sm:p-5 md:p-6 bg-[#FFF1E6]/40 print:bg-white flex justify-center items-start"
      headerActions={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="admin-cmd-btn admin-cmd-btn-primary !rounded-lg sm:!rounded-xl p-1.5 sm:px-3 sm:py-1.5 text-xs gap-1.5"
            title="Download official PDF Accreditation Document with voter picture and credentials"
          >
            {isGeneratingPdf ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">PDF Document</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={isPreparingPrint}
            className="admin-cmd-btn admin-cmd-btn-surface !rounded-lg sm:!rounded-xl p-1.5 sm:px-3 sm:py-1.5 text-xs gap-1.5"
            title="Print official Voter Card directly"
          >
            {isPreparingPrint ? (
              <RefreshCw className="w-3.5 h-3.5 text-[#F36B14] animate-spin shrink-0" />
            ) : (
              <Printer className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            )}
            <span className="hidden sm:inline">{isPreparingPrint ? 'Preparing...' : 'Print Voter Card'}</span>
          </button>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopyCredentials}
            className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg text-xs py-1.5 px-3 gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
            <span>{copied ? 'Credentials Copied!' : 'Copy Credentials'}</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {isPreparingPrint && (
              <span className="text-[11px] font-bold text-[#C2510A] flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25">
                <RefreshCw className="w-3 h-3 animate-spin text-[#F36B14]" />
                <span>Preparing your voter card for printing...</span>
              </span>
            )}
            {printError && !isPreparingPrint && (
              <span className="text-[11px] font-bold text-[#C2510A] flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/35">
                <AlertCircle className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>{printError}</span>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="underline font-extrabold text-[#111111] hover:text-[#F36B14] cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setPrintError(null)}
                  className="text-[#111111]/60 hover:text-[#F36B14] cursor-pointer"
                  aria-label="Dismiss print error"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isPreparingPrint}
              className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs gap-1.5"
            >
              {isPreparingPrint ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#F36B14] shrink-0" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
              )}
              <span>{isPreparingPrint ? 'Preparing...' : 'Print Voter Card'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="admin-cmd-btn admin-cmd-btn-surface px-5 py-2 text-xs"
            >
              Done
            </button>
          </div>
        </div>
      }
    >
      <div
        id="printable-slip"
        className="printable-area w-full max-w-xl bg-white border border-[#F36B14]/25 rounded-2xl p-4 sm:p-6 text-[#111111] shadow-md print:shadow-none print:border-[#F36B14]/35 relative overflow-hidden space-y-4 sm:space-y-5"
      >
            {/* Watermark / Background Accent */}
            <div className="absolute -right-8 -bottom-8 sm:-right-10 sm:-bottom-10 opacity-5 pointer-events-none">
              <ShieldCheck className="w-48 h-48 sm:w-64 sm:h-64 text-[#F36B14]" />
            </div>

            {/* Slip Top Brand - Responsive Flex */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#F36B14]/20 pb-3 sm:pb-4">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F36B14] flex items-center justify-center font-black text-white text-sm sm:text-base shrink-0 shadow-xs">
                  GV
                </div>
                <div className="min-w-0">
                  <h4 className="font-extrabold text-sm sm:text-base tracking-wider text-[#111111] truncate">
                    OFFICIAL VOTER ACCREDITATION SLIP
                  </h4>
                  <p className="text-[10px] sm:text-[11px] text-[#C2510A] font-bold uppercase tracking-wider truncate">
                    {election?.title || 'G-VOX Application'}
                  </p>
                  <p className="text-[8px] sm:text-[9px] text-[#111111]/70 uppercase tracking-widest font-mono font-bold truncate">
                    {election?.organization || 'G-VOX Electoral Commission'} · Every Voice. One Future.
                  </p>
                </div>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto text-left sm:text-right pt-1 sm:pt-0 border-t sm:border-t-0 border-[#F36B14]/20">
                <span className="px-2 py-0.5 rounded-lg bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 text-[9px] sm:text-[10px] font-bold uppercase">
                  CAMERA VERIFIED
                </span>
                <p className="text-[9px] sm:text-[10px] text-[#111111]/70 font-mono tabular-nums mt-0.5">
                  {formatWatLongDate(voter?.registeredAt || new Date().toISOString())}
                </p>
              </div>
            </div>

            {/* Voter Photo & Details Row */}
            <div className="flex flex-col sm:flex-row items-center gap-4 bg-[#FFF1E6]/50 p-3.5 sm:p-4 rounded-xl border border-[#F36B14]/20">
              {/* Voter Photograph with Live Camera verification label */}
              <div className="flex flex-col items-center shrink-0">
                <div className="w-24 h-30 sm:w-28 sm:h-34 rounded-xl overflow-hidden border-2 border-[#F36B14]/35 bg-[#111111] shadow flex items-center justify-center relative">
                  {voterPhoto ? (
                    <img
                      src={voterPhoto}
                      alt={displayVoter?.name || displayVoter?.fullName || 'Voter'}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex flex-col items-center text-white/80 p-2 text-center">
                      <User className="w-10 h-10 text-[#F36B14] mb-1" />
                      <span className="text-[9px]">No Photo</span>
                    </div>
                  )}
                  <div className="absolute bottom-0 inset-x-0 bg-[#F36B14] text-white text-[8px] font-bold text-center py-0.5 tracking-wider uppercase">
                    Official Photo
                  </div>
                </div>
                {canEditVoterPhoto && (
                  <button
                    type="button"
                    disabled={isUpdatingPhoto}
                    onClick={() => setShowPhotoUpdateModal(true)}
                    className="print:hidden mt-2 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFF1E6] hover:bg-[#F36B14] text-[#C2510A] hover:text-white border border-[#F36B14]/35 text-[10px] font-bold transition shadow-2xs cursor-pointer"
                    title="Capture with Camera or Upload & Crop Voter ID Photo"
                  >
                    <Camera className="w-3 h-3 shrink-0" />
                    <span>{isUpdatingPhoto ? 'Saving...' : voterPhoto ? 'Update Photo' : 'Add Photo'}</span>
                  </button>
                )}
              </div>

              {/* Voter Credentials Responsive Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 flex-1 min-w-0 text-xs w-full">
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Voter Full Name
                  </p>
                  <p className="font-bold text-[#111111] text-xs sm:text-sm mt-0.5 break-words">
                    {displayVoter?.name || displayVoter?.fullName || 'Authorized Voter'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Department / Polling Unit
                  </p>
                  <p className="font-semibold text-[#111111] mt-0.5 break-words">
                    {displayVoter?.department || 'General Electoral Roll'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Official Voter ID
                  </p>
                  <p className="font-mono tabular-nums font-black text-[#C2510A] text-xs sm:text-sm mt-0.5 break-all">
                    {displayVoter?.voterId || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Registered Phone
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 font-mono tabular-nums text-[11px]">
                    {displayVoter?.phone || displayVoter?.phoneNumber || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Email Address
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 break-all text-[11px]">
                    {displayVoter?.email || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Issuing Officer
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 truncate">
                    {displayVoter?.registeredByStaffName || 'Electoral Accreditation Staff'}
                  </p>
                </div>
              </div>
            </div>

            {/* Prominent Responsive G-VOX Voting Access Code Section */}
            <div className="bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl p-3 sm:p-4 text-center space-y-1 sm:space-y-1.5">
              <p className="text-[9px] sm:text-[10px] uppercase tracking-widest font-bold text-[#C2510A]">
                CONFIDENTIAL G-VOX VOTING ACCESS CODE
              </p>
              <div className="text-xl sm:text-3xl md:text-4xl font-mono tabular-nums font-black tracking-[0.14em] sm:tracking-[0.22em] text-[#F36B14] select-none py-0.5">
                {effectivePin}
              </div>
              <p className="text-[9px] sm:text-[10px] text-[#111111]/75 font-medium px-2">
                Your G-VOX Voting Access Code is delivered privately via SMS and activates on the official voting date.
              </p>
            </div>

            {/* QR & Instructions - Responsive Stack / Flex */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3 sm:gap-4 pt-1">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white p-1.5 rounded-xl shrink-0 flex items-center justify-center border border-[#F36B14]/25 shadow-xs overflow-hidden">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Voter Verification QR Code"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QrCode className="w-full h-full text-[#F36B14]" />
                )}
              </div>

              <div className="text-[10px] sm:text-[11px] text-[#111111] space-y-1 w-full text-left">
                <p className="font-bold text-[#111111] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Ballot Voting Instructions:</span>
                </p>
                <ol className="list-decimal list-inside text-[#111111]/80 space-y-0.5 text-[9px] sm:text-[10px]">
                  <li>
                    Open <strong className="text-[#111111]">G-VOX Portal</strong> on kiosk or personal device.
                  </li>
                  <li>
                    Enter your <strong className="text-[#111111] font-mono tabular-nums">Voter ID ({displayVoter?.voterId || ''})</strong> and confidential <strong className="text-[#111111]">G-VOX Voting Access Code</strong>.
                  </li>
                  <li>Verify your passport photograph on screen indicating you are voting.</li>
                  <li>Select your preferred candidates and cast ballot securely.</li>
                </ol>
              </div>
            </div>

            {/* Security Footer */}
            <div className="text-[8px] sm:text-[9px] text-[#111111]/65 text-center border-t border-[#F36B14]/20 pt-2.5 sm:pt-3 font-mono tabular-nums break-all">
              SECURITY SERIAL: {(displayVoter?.pinHash || '').substring(0, 18)}... • G-VOX ONE PERSON, ONE VOTE
            </div>
      </div>

      {showPhotoUpdateModal && (
        <VoterPhotoCaptureModal
          isOpen={showPhotoUpdateModal}
          zIndexClass="z-[70]"
          voterId={displayVoter?.voterId || ''}
          voterName={displayVoter?.name || displayVoter?.fullName || 'Voter'}
          currentPassportPhoto={voterPhoto}
          title="Update Voter Identification Card Photo"
          subtitle="Capture from any detected camera or upload & crop official portrait"
          onClose={() => setShowPhotoUpdateModal(false)}
          onCaptureSuccess={async (res) => {
            setShowPhotoUpdateModal(false);
            setCurrentVoter((prev) => ({
              ...prev,
              passportPhoto: res.passportPhoto,
              photo: res.passportPhoto,
              voterPassportPhoto: res.passportPhoto,
              cameraDeviceUsed: res.deviceInformation,
            }));
            const targetId = displayVoter?.id || displayVoter?.voterId;
            if (targetId && updateVoter) {
              try {
                setIsUpdatingPhoto(true);
                await updateVoter(targetId, {
                  passportPhoto: res.passportPhoto,
                  photo: res.passportPhoto,
                  voterPassportPhoto: res.passportPhoto,
                  cameraDeviceUsed: res.deviceInformation,
                });
              } catch (err) {
                console.error('Failed to sync voter ID card photo:', err);
              } finally {
                setIsUpdatingPhoto(false);
              }
            }
          }}
        />
      )}
    </AdminModalFrame>
  );
};

