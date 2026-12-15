import React, { useState, useEffect, useMemo } from 'react';
import { useVoting } from '../../context/VotingContext';
import confetti from 'canvas-confetti';
import {
  Vote,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Lock,
  ChevronRight,
  UserCheck,
  Printer,
  Check,
  AlertCircle,
  Landmark,
  RefreshCw,
  User,
  LogOut,
  Layers,
  Trophy,
  ArrowLeft,
  QrCode,
  Smartphone,
  Ticket,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { getOptimizedBallotLayout } from '../../utils/ballotUtils';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { GVoxLogo } from '../common/GVoxLogo';
import { prepareAndPrintVoterCard } from '../../utils/voterCardPrint';
import { formatWat12hTime, formatWatShortDate } from '../../utils/watTime';

interface VoterPortalProps {
  onViewResults: () => void;
  onNavigateHome?: () => void;
}

export const VoterPortal: React.FC<VoterPortalProps> = ({
  onViewResults,
  onNavigateHome,
}) => {
  const {
    authSession,
    positions,
    candidates,
    voters,
    election,
    timeRemainingSeconds,
    castVote,
    logout,
  } = useVoting();

  // Cached election settings during session for stability
  const cachedElection = useMemo(() => {
    return {
      title: election?.title || 'General Election',
      organization: election?.organization || 'Electoral Commission',
      instructions: election?.ballotInstructions || '',
    };
  }, [election?.id, election?.title, election?.organization, election?.ballotInstructions]);

  // Optimized Ballot Structure: Pre-filtered active positions & approved candidates, with unopposed calculation
  const ballotStructure = useMemo(() => {
    return getOptimizedBallotLayout(positions, candidates);
  }, [positions, candidates]);

  const activePositions = ballotStructure.activePositions;
  const contestedPositions = ballotStructure.contestedPositions;
  const unopposedPositions = ballotStructure.unopposedPositions;

  // Voting selections: positionId -> candidateId
  const [selections, setSelections] = useState<Record<string, string>>({});

  // Automatically pre-select all unopposed candidates so they are seamlessly included in the certified ballot
  useEffect(() => {
    if (unopposedPositions.length === 0) return;
    setSelections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of unopposedPositions) {
        const candId = item.unopposedCandidate?.id || item.approvedCandidates[0]?.id;
        if (candId && next[item.position.id] !== candId) {
          next[item.position.id] = candId;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [unopposedPositions]);

  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [isSubmittingVote, setIsSubmittingVote] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isBallotConfirmed, setIsBallotConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Vote cast success state & receipt
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    receiptId: string;
    timestamp: string;
    voterId: string;
    voterName: string;
    authType?: 'registered_voter' | 'scratch_card';
    maskedSerial?: string;
    selections: Record<string, string>;
  } | null>(null);

  // Current authenticated voter with photo resolution (or verified scratch card session)
  const currentVoter = useMemo(() => {
    if (authSession.role !== 'voter' || !authSession.user) return null;
    const sessionUser = authSession.user as any;
    if (sessionUser.authType === 'scratch_card') {
      return {
        ...sessionUser,
        name: sessionUser.name || 'Verified Scratch Card Voter',
        fullName: sessionUser.name || 'Verified Scratch Card Voter',
        voterId: sessionUser.maskedSerial || 'SCRATCH-CARD',
        passportPhoto: '',
        photo: '',
      };
    }

    const matchedVoter = voters.find(
      (v) =>
        (v.voterId && sessionUser.voterId && v.voterId.toUpperCase() === sessionUser.voterId.toUpperCase()) ||
        v.id === sessionUser.id
    );
    const resolvedPhoto =
      sessionUser.passportPhoto ||
      sessionUser.photo ||
      matchedVoter?.passportPhoto ||
      matchedVoter?.photo ||
      '';

    return {
      ...matchedVoter,
      ...sessionUser,
      passportPhoto: resolvedPhoto,
      photo: resolvedPhoto,
    };
  }, [authSession, voters]);

  const isScratchCardVoter = currentVoter?.authType === 'scratch_card';

  // Dedicated Voter Card & Receipt print readiness state
  const [isPreparingVoterCardPrint, setIsPreparingVoterCardPrint] = useState(false);
  const [isPreparingReceiptPrint, setIsPreparingReceiptPrint] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [voterQrDataUrl, setVoterQrDataUrl] = useState<string>('');
  const [showMobileVoterCardModal, setShowMobileVoterCardModal] = useState(false);

  useEffect(() => {
    const handleOpenVoterCardModal = () => {
      setShowMobileVoterCardModal(true);
    };
    window.addEventListener('gvox-open-mobile-voter-card', handleOpenVoterCardModal);
    return () => window.removeEventListener('gvox-open-mobile-voter-card', handleOpenVoterCardModal);
  }, []);

  const printableVoterId = !isScratchCardVoter
    ? currentVoter?.voterId || submittedReceipt?.voterId || ''
    : '';
  useEffect(() => {
    let active = true;
    if (!printableVoterId) {
      setVoterQrDataUrl('');
      return;
    }
    const verifyUrl = `${window.location.origin}/?voterId=${encodeURIComponent(printableVoterId)}`;
    QRCode.toDataURL(verifyUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#F36B14', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setVoterQrDataUrl(url);
      })
      .catch(() => {
        if (active) setVoterQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [printableVoterId]);

  const handlePrintVoterCard = async () => {
    if (!currentVoter || isScratchCardVoter || isPreparingVoterCardPrint) return;
    setPrintError(null);
    try {
      setIsPreparingVoterCardPrint(true);
      if (!voterQrDataUrl && printableVoterId) {
        try {
          const verifyUrl = `${window.location.origin}/?voterId=${encodeURIComponent(printableVoterId)}`;
          const url = await QRCode.toDataURL(verifyUrl, {
            width: 240,
            margin: 1,
            color: { dark: '#F36B14', light: '#FFFFFF' },
          });
          setVoterQrDataUrl(url);
        } catch {
          // Proceed with QR fallback icon if generation fails
        }
      }
      await prepareAndPrintVoterCard({
        elementId: 'voter-card-print',
        requiredFields: [
          { label: 'Voter Name', value: currentVoter.fullName || currentVoter.name },
          { label: 'Voter ID', value: currentVoter.voterId },
        ],
        onPreparingChange: setIsPreparingVoterCardPrint,
      });
    } catch (err: any) {
      console.error('Failed to prepare voter card for printing:', err);
      setPrintError(
        err?.message ||
          'Unable to open the browser print dialog. Please ensure printing is allowed on this device and try again.'
      );
      setIsPreparingVoterCardPrint(false);
    }
  };

  const handlePrintReceipt = async () => {
    if (!submittedReceipt || isPreparingReceiptPrint) return;
    setPrintError(null);
    try {
      await prepareAndPrintVoterCard({
        elementId: 'voter-official-receipt-print',
        requiredFields: [
          { label: 'Voter ID', value: submittedReceipt.voterId },
          { label: 'Receipt Reference', value: submittedReceipt.receiptId },
        ],
        onPreparingChange: setIsPreparingReceiptPrint,
      });
    } catch (err: any) {
      console.error('Failed to prepare receipt for printing:', err);
      setPrintError(
        err?.message ||
          'Unable to open the browser print dialog for your receipt. Please try again.'
      );
      setIsPreparingReceiptPrint(false);
    }
  };

  // Formatted countdown timer
  const formatCountdown = (totalSeconds: number) => {
    if (totalSeconds <= 0) return '00:00:00';
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Check if voter has already voted
  const voterHasVoted = useMemo(() => {
    if (!currentVoter) return false;
    return (
      currentVoter.hasVoted ||
      currentVoter.votingStatus === 'Voted' ||
      currentVoter.voting_status === 'voted'
    );
  }, [currentVoter]);

  // Select candidate for a position
  const handleSelectCandidate = (positionId: string, candidateId: string) => {
    const pos = activePositions.find((p) => p.position.id === positionId);
    if (pos && pos.isUnopposed) return;

    setSelections((prev) => {
      if (prev[positionId] === candidateId) {
        const copy = { ...prev };
        delete copy[positionId];
        return copy;
      }
      return { ...prev, [positionId]: candidateId };
    });
  };

  // Open confirmation modal
  const handleInitiateCast = () => {
    setVoteError(null);
    setIsBallotConfirmed(false);
    setConfirmError(null);
    setHasAttemptedSubmit(true);

    if (activePositions.length === 0) {
      setVoteError('No active positions available for this election.');
      return;
    }

    const unvotedContested = contestedPositions.filter((p) => !selections[p.position.id]);

    if (unvotedContested.length > 0) {
      const missingTitles = unvotedContested.map((p) => `"${p.position.title}"`).join(', ');
      setVoteError(
        `Ballot Incomplete: Please select your preferred candidate for contested position${
          unvotedContested.length > 1 ? 's' : ''
        }: ${missingTitles}.`
      );
      const firstId = unvotedContested[0]?.position.id;
      if (firstId) {
        const el = document.getElementById(`ballot-position-${firstId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }

    setShowConfirmModal(true);
  };

  // Final confirmation and submission
  const handleConfirmAndCast = async () => {
    setConfirmError(null);

    if (!currentVoter) {
      setConfirmError('Voter session expired. Please re-authenticate.');
      return;
    }

    if (!isBallotConfirmed) {
      setConfirmError('Please select the authorization check box to enable ballot submission.');
      return;
    }

    setIsSubmittingVote(true);

    try {
      const allCertifiedSelections: Record<string, string> = { ...selections };
      for (const unItem of unopposedPositions) {
        const candId = unItem.unopposedCandidate?.id || unItem.approvedCandidates[0]?.id;
        if (candId) {
          allCertifiedSelections[unItem.position.id] = candId;
        }
      }

      const res = await castVote(currentVoter.voterId || currentVoter.id, allCertifiedSelections);

      if (res.success) {
        setShowConfirmModal(false);
        const receipt = {
          receiptId: res.receiptId || `REC-${Math.floor(100000 + Math.random() * 900000)}`,
          timestamp: new Date().toISOString(),
          voterId: isScratchCardVoter
            ? res.checkout?.voterId || 'ANON-SCRATCH'
            : currentVoter.voterId || currentVoter.id,
          voterName: isScratchCardVoter
            ? 'Verified Scratch Card Voter'
            : currentVoter.fullName || currentVoter.name,
          authType: isScratchCardVoter ? ('scratch_card' as const) : ('registered_voter' as const),
          maskedSerial: currentVoter.maskedSerial,
          selections: { ...allCertifiedSelections },
        };
        setSubmittedReceipt(receipt);

        try {
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 },
            colors: ['#F36B14', '#D95A0B', '#FFF1E6', '#FFFFFF'],
          });
        } catch {
          // ignore
        }
      } else {
        setConfirmError(res.message || 'Failed to submit ballot. Please retry.');
      }
    } catch (err: any) {
      setConfirmError(err?.message || 'An error occurred during ballot submission.');
    } finally {
      setIsSubmittingVote(false);
    }
  };

  // Guard: Voter Portal requires an authenticated voter session (or active post-vote receipt)
  if (!currentVoter && !submittedReceipt) {
    return null;
  }

  // ============================================================================
  // AUTHENTICATED VOTER SESSION: BALLOT, ALREADY VOTED, OR OFFICIAL RECEIPT
  // ============================================================================
  return (
    <div id="voter-portal-root" className="w-full min-h-[calc(100vh-4rem)] bg-white text-[#111111]">
      {/* Attached Voter Session Bar */}
      <div className="w-full bg-[#FFF1E6] border-b border-[#F36B14]/20">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 lg:px-8 py-3 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {onNavigateHome && (
                <button
                  type="button"
                  id="btn-voter-top-bar-home"
                  onClick={onNavigateHome}
                  className="min-h-[38px] px-2.5 sm:px-3 py-1.5 sm:py-2 bg-white hover:bg-[#F36B14] text-[#111111] hover:text-white border border-[#F36B14]/25 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
                  title="Return to Home Page"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden xs:inline sm:inline">Home</span>
                </button>
              )}
              <div className="p-2 sm:p-2.5 bg-[#F36B14] text-white rounded-xl shrink-0">
                <Landmark className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold text-[#C2510A] uppercase tracking-widest block truncate">
                  G-VOX VOTER PORTAL
                </span>
                <h1 className="text-sm sm:text-lg font-extrabold text-[#111111] truncate">
                  {cachedElection.title || 'General Election Balloting'}
                </h1>
              </div>
            </div>

            {currentVoter && (
              <button
                type="button"
                onClick={logout}
                className="sm:hidden min-h-[38px] px-2.5 py-1.5 bg-white text-[#C2510A] border border-[#F36B14]/30 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                aria-label="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-between sm:justify-end">
            <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#F36B14]/25 text-xs font-semibold text-[#111111]">
              <Clock className="w-4 h-4 text-[#F36B14]" />
              <span>
                Time Left:{' '}
                <strong className="font-mono text-[#C2510A] tabular-nums">
                  {formatCountdown(timeRemainingSeconds)}
                </strong>
              </span>
            </div>

            {currentVoter && (
              <div className="flex items-center gap-2">
                {isScratchCardVoter ? (
                  <div className="hidden sm:flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#F36B14]/25">
                    <Ticket className="w-4 h-4 text-[#F36B14] shrink-0" />
                    <div className="text-left">
                      <span className="text-[9px] text-[#111111]/70 font-bold uppercase block leading-tight">
                        Scratch Card Session
                      </span>
                      <strong className="text-xs font-mono text-[#111111] font-bold leading-tight block">
                        {currentVoter.maskedSerial || 'VERIFIED'}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="hidden sm:flex items-center gap-2 bg-white px-2.5 py-1 rounded-xl border border-[#F36B14]/20">
                      <div className="w-7 h-8 rounded-lg overflow-hidden border border-[#F36B14]/35 bg-[#FFF1E6] shrink-0">
                        {currentVoter.passportPhoto || currentVoter.photo ? (
                          <img
                            src={currentVoter.passportPhoto || currentVoter.photo}
                            alt={currentVoter.fullName || currentVoter.name || 'Voter'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#F36B14]">
                            <User className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                      <div className="text-left hidden sm:block">
                        <span className="text-[9px] text-[#111111]/70 font-bold uppercase block leading-tight">
                          Voting as:
                        </span>
                        <strong className="text-xs text-[#111111] font-bold leading-tight truncate block max-w-[130px]">
                          {currentVoter.fullName || currentVoter.name}
                        </strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      id="btn-print-voter-card-top"
                      onClick={handlePrintVoterCard}
                      disabled={isPreparingVoterCardPrint}
                      className="hidden sm:flex group px-3 py-1.5 bg-white hover:bg-[#F36B14] text-[#111111] hover:text-white border border-[#F36B14]/30 rounded-xl text-xs font-bold transition items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                      title="Prepare and print your official G-VOX Voter Card"
                    >
                      {isPreparingVoterCardPrint ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#F36B14] group-hover:text-white" />
                      ) : (
                        <Printer className="w-3.5 h-3.5 text-[#F36B14] group-hover:text-white" />
                      )}
                      <span>{isPreparingVoterCardPrint ? 'Preparing...' : 'Print Voter Card'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMobileVoterCardModal(true)}
                      className="sm:hidden min-h-[38px] px-3 py-1.5 bg-[#F36B14] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>My Card</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={logout}
                  className="hidden sm:flex px-3 py-1.5 bg-white hover:bg-[#F36B14] text-[#C2510A] hover:text-white border border-[#F36B14]/30 rounded-xl text-xs font-bold transition items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Exit</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {(isPreparingVoterCardPrint || isPreparingReceiptPrint) && (
        <div
          role="status"
          aria-live="polite"
          className="print:hidden fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[120] bg-[#111111] text-white px-5 py-3 rounded-2xl shadow-2xl border border-[#F36B14]/50 flex items-center gap-3 text-xs font-bold animate-in fade-in duration-150"
        >
          <RefreshCw className="w-4 h-4 text-[#F36B14] animate-spin shrink-0" />
          <span>
            {isPreparingVoterCardPrint
              ? 'Preparing your voter card for printing...'
              : 'Preparing your official receipt for printing...'}
          </span>
        </div>
      )}

      {printError && !isPreparingVoterCardPrint && !isPreparingReceiptPrint && (
        <div
          role="alert"
          className="print:hidden fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[120] max-w-md w-[calc(100vw-2rem)] bg-white text-[#111111] px-4 py-3.5 rounded-2xl shadow-2xl border-2 border-[#F36B14]/45 flex items-start gap-3 text-xs animate-in fade-in duration-150"
        >
          <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-2">
            <p className="font-bold text-[#C2510A] leading-snug">{printError}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintVoterCard}
                className="px-3 py-1 bg-[#F36B14] hover:bg-[#D95A0B] text-white rounded-lg text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1"
              >
                <Printer className="w-3 h-3" />
                <span>Retry Print</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintError(null)}
                className="px-2.5 py-1 bg-[#FFF1E6] hover:bg-[#FFE4CE] text-[#111111] rounded-lg text-[11px] font-bold transition cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPrintError(null)}
            className="p-1 text-[#111111]/60 hover:text-[#F36B14] rounded-md cursor-pointer"
            aria-label="Close print error message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Authenticated Content */}
      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-8 pb-24 md:pb-8 space-y-5 sm:space-y-6">
        {/* VIEW 1: SUBMITTED RECEIPT SCREEN */}
        {submittedReceipt ? (
          <div className="bg-white rounded-2xl shadow-lg border border-[#F36B14]/20 p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="inline-flex p-3.5 bg-[#FFF1E6] text-[#F36B14] rounded-2xl border border-[#F36B14]/30">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#111111]">
                Ballot Cast &amp; Cryptographically Certified
              </h2>
              <p className="text-xs sm:text-sm text-[#111111]/80 max-w-lg mx-auto">
                Thank you for exercising your voting right. Your ballot has been sealed and recorded in the certified G-VOX electoral database.
              </p>
            </div>

            {/* Official Digital Receipt Slip */}
            <div
              id="voter-official-receipt-print"
              className="printable-area w-full max-w-lg mx-auto bg-[#FFF1E6]/50 border-2 border-dashed border-[#F36B14]/35 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#F36B14]/20 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#F36B14]" />
                  <span className="text-xs font-extrabold uppercase text-[#111111] tracking-wider">
                    Official Ballot Receipt
                  </span>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#111111] tabular-nums">
                  {formatWat12hTime(submittedReceipt.timestamp)} WAT
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-3.5 rounded-xl border border-[#F36B14]/20">
                {submittedReceipt.authType === 'scratch_card' ? (
                  <div className="w-16 h-16 rounded-xl border-2 border-[#F36B14] bg-[#FFF1E6] shrink-0 flex flex-col items-center justify-center text-[#F36B14]">
                    <Ticket className="w-7 h-7" />
                    <span className="text-[8px] font-extrabold uppercase tracking-wider text-[#C2510A] mt-0.5">
                      Used
                    </span>
                  </div>
                ) : (
                  <div className="w-20 h-26 sm:w-22 sm:h-28 rounded-xl overflow-hidden border-2 border-[#F36B14] bg-[#FFF1E6] shrink-0 relative">
                    {currentVoter?.passportPhoto || currentVoter?.photo ? (
                      <img
                        src={currentVoter.passportPhoto || currentVoter.photo}
                        alt={submittedReceipt.voterName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#F36B14]">
                        <User className="w-8 h-8" />
                      </div>
                    )}
                    <div className="absolute bottom-0 inset-x-0 bg-[#F36B14] text-white text-[8px] font-bold text-center py-0.5 uppercase tracking-wider">
                      Voted
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 text-xs flex-1 w-full">
                  <div>
                    <span className="text-[10px] text-[#111111]/70 font-semibold block">
                      {submittedReceipt.authType === 'scratch_card'
                        ? 'Verification Method'
                        : 'Accredited Voter'}
                    </span>
                    <strong className="text-[#111111] text-xs sm:text-sm">
                      {submittedReceipt.voterName}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#111111]/70 font-semibold block">
                      {submittedReceipt.authType === 'scratch_card'
                        ? 'Anonymous Ballot Ref'
                        : 'Official Voter ID'}
                    </span>
                    <strong className="font-mono text-[#111111] tabular-nums">
                      {submittedReceipt.authType === 'scratch_card'
                        ? submittedReceipt.maskedSerial || submittedReceipt.voterId
                        : submittedReceipt.voterId}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#111111]/70 font-semibold block">
                      Receipt Ref
                    </span>
                    <strong className="font-mono text-[#C2510A] tabular-nums">
                      {submittedReceipt.receiptId}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#111111]/70 font-semibold block">
                      Status
                    </span>
                    <strong className="text-[#C2510A] flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 text-[#F36B14]" /> Recorded &amp; Sealed
                    </strong>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 text-xs">
                <span className="text-[10px] font-bold uppercase text-[#111111] tracking-wider block tabular-nums">
                  Recorded Positions ({Object.entries(submittedReceipt.selections).length}):
                </span>
                {Object.entries(submittedReceipt.selections).map(([posId, candId]) => {
                  const pos = positions.find((p) => p.id === posId);
                  const cand = candidates.find((c) => c.id === candId);
                  const isUnopposedPos = unopposedPositions.some((u) => u.position.id === posId);
                  const candPhoto =
                    cand?.photoUrl ||
                    (cand as any)?.photo_url ||
                    (cand as any)?.photo ||
                    (cand as any)?.imageUrl ||
                    '';

                  return (
                    <div
                      key={posId}
                      className="flex items-center justify-between gap-3 py-2 border-b border-[#F36B14]/15 text-xs last:border-b-0"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-11 rounded-lg overflow-hidden border border-[#F36B14]/20 bg-white shrink-0">
                          {candPhoto ? (
                            <img
                              src={candPhoto}
                              alt={cand?.name || 'Aspirant'}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const sib = e.currentTarget.nextElementSibling as HTMLElement;
                                if (sib) sib.style.display = 'flex';
                              }}
                            />
                          ) : null}
                          <div
                            className={`w-full h-full items-center justify-center bg-[#FFF1E6] text-[#F36B14] ${
                              candPhoto ? 'hidden' : 'flex'
                            }`}
                          >
                            <User className="w-3.5 h-3.5" />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <span className="text-[#111111]/70 text-[10px] uppercase font-medium block truncate">
                            {pos?.title || 'Contested Office'}
                          </span>
                          <strong className="text-[#111111] font-bold block truncate text-xs">
                            {cand?.name || 'Selected Choice'}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 gap-1">
                        <span className="text-[#C2510A] text-[11px] font-bold">
                          {cand?.party || 'Independent'}
                        </span>
                        {isUnopposedPos ? (
                          <span className="text-[9px] font-bold uppercase text-[#111111] bg-[#FFF1E6] px-1.5 py-0.5 rounded border border-[#F36B14]/25 inline-flex items-center gap-1">
                            <Check className="w-2.5 h-2.5 text-[#F36B14] stroke-[3]" />
                            Unopposed (Auto-Certified)
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold uppercase text-[#C2510A] bg-[#FFF1E6] px-1.5 py-0.5 rounded border border-[#F36B14]/25">
                            Contested Choice
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="text-center pt-2 text-[11px] text-[#111111]/75 flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Protected G-VOX Digital Ballot Record</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handlePrintReceipt}
                disabled={isPreparingReceiptPrint}
                className="w-full sm:w-auto px-6 py-2.5 bg-white border border-[#F36B14]/25 hover:border-[#F36B14] hover:bg-[#FFF1E6] text-[#111111] rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isPreparingReceiptPrint ? (
                  <RefreshCw className="w-4 h-4 text-[#F36B14] animate-spin" />
                ) : (
                  <Printer className="w-4 h-4 text-[#F36B14]" />
                )}
                <span>{isPreparingReceiptPrint ? 'Preparing...' : 'Print Official Receipt'}</span>
              </button>
              <button
                type="button"
                onClick={onViewResults}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#F36B14] hover:bg-[#D95A0B] text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Proceed to Live Results</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : voterHasVoted ? (
          /* VIEW 2: VOTER HAS ALREADY VOTED */
          <div className="bg-white rounded-2xl shadow-sm border border-[#F36B14]/35 p-6 sm:p-10 text-center space-y-4">
            <div className="inline-flex p-3.5 bg-[#FFF1E6] text-[#F36B14] rounded-2xl border border-[#F36B14]/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-extrabold text-[#C2510A]">Ballot Already Cast</h2>
            <p className="text-sm text-[#111111]/80 max-w-md mx-auto leading-relaxed">
              Under electoral one-person-one-vote regulations, you have already cast your vote for this election. Multiple voting is strictly prohibited.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onViewResults}
                className="px-6 py-2.5 bg-[#F36B14] hover:bg-[#D95A0B] text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
              >
                View Live Results
              </button>
              <button
                type="button"
                onClick={logout}
                className="px-5 py-2.5 bg-white border border-[#F36B14]/25 hover:bg-[#FFF1E6] text-[#111111] rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          /* VIEW 3: OFFICIAL DIGITAL BALLOT */
          <div className="space-y-5 sm:space-y-6">
            {isScratchCardVoter ? (
              <div className="bg-white rounded-2xl shadow-sm border border-[#F36B14]/25 p-4 sm:p-5 relative overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/30 text-[#F36B14] flex items-center justify-center shrink-0">
                      <Ticket className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A]">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                        <span>Verified G-VOX Scratch Card Session</span>
                      </span>
                      <h2 className="text-base sm:text-lg font-extrabold text-[#111111] truncate">
                        Anonymous Scratch Card Voter
                      </h2>
                      <p className="text-xs text-[#111111]/75 font-medium">
                        Card Ref: <strong className="font-mono text-[#C2510A]">{currentVoter?.maskedSerial || 'VERIFIED'}</strong> · Anonymous Ballot Privacy Active
                      </p>
                    </div>
                  </div>
                  <div className="bg-[#FFF1E6]/60 px-3.5 py-2.5 rounded-xl border border-[#F36B14]/20 shrink-0">
                    <span className="text-[9px] text-[#111111]/70 font-bold uppercase block">
                      Ballot Progress
                    </span>
                    <strong className="text-[#C2510A] text-xs sm:text-sm tabular-nums">
                      {contestedPositions.filter((p) => selections[p.position.id]).length} of{' '}
                      {contestedPositions.length} Contested
                      {unopposedPositions.length > 0 && (
                        <span className="text-[#111111] text-[11px] block font-bold mt-0.5 tabular-nums">
                          +{unopposedPositions.length} Unopposed (Auto)
                        </span>
                      )}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Compact Mobile Accredited Voter App Tile (< 768px) */}
                <div className="md:hidden bg-white rounded-2xl border border-[#F36B14]/25 p-3.5 shadow-2xs space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-14 rounded-xl overflow-hidden border-2 border-[#F36B14] bg-[#FFF1E6] shrink-0">
                      {currentVoter?.passportPhoto || currentVoter?.photo ? (
                        <img
                          src={currentVoter.passportPhoto || currentVoter.photo}
                          alt={currentVoter.fullName || currentVoter.name || 'Voter'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#F36B14]">
                          <User className="w-5 h-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A] flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-[#F36B14]" />
                        <span>Accredited Voter</span>
                      </span>
                      <h2 className="text-sm font-extrabold text-[#111111] truncate">
                        {currentVoter?.fullName || currentVoter?.name}
                      </h2>
                      <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-[#111111]/75 tabular-nums">
                        <span>{currentVoter?.voterId}</span>
                        <span>·</span>
                        <span className="truncate font-sans">{currentVoter?.department || 'Electoral Roll'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMobileVoterCardModal(true)}
                      className="min-h-[44px] bg-[#FFF1E6] border border-[#F36B14]/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left active:scale-[0.98] transition cursor-pointer"
                    >
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#C2510A] block">Digital ID</span>
                        <span className="text-xs font-extrabold text-[#111111]">View / Print Card</span>
                      </div>
                      <QrCode className="w-4 h-4 text-[#F36B14] shrink-0" />
                    </button>

                    <div className="min-h-[44px] bg-[#FFF1E6]/55 border border-[#F36B14]/20 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase text-[#111111]/70 block">Progress</span>
                        <span className="text-xs font-extrabold text-[#C2510A] tabular-nums">
                          {contestedPositions.filter((p) => selections[p.position.id]).length}/{contestedPositions.length} Selected
                        </span>
                      </div>
                      <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                    </div>
                  </div>
                </div>

                {/* Desktop/Tablet Accredited Voter Identity & Verification Banner */}
                <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-[#F36B14]/25 p-4 sm:p-6 relative overflow-hidden">
                  <div className="absolute top-0 right-0 bg-[#F36B14] text-white text-[10px] font-bold uppercase px-3.5 py-1 rounded-bl-xl tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-white" />
                    <span>Verified Accredited Citizen</span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 pt-2 sm:pt-0">
                    <div className="flex flex-col items-center shrink-0">
                      <div className="w-24 h-32 sm:w-28 sm:h-36 rounded-xl overflow-hidden border-2 border-[#F36B14] bg-[#FFF1E6] shadow-xs relative">
                        {currentVoter?.passportPhoto || currentVoter?.photo ? (
                          <img
                            src={currentVoter.passportPhoto || currentVoter.photo}
                            alt={currentVoter.fullName || currentVoter.name || 'Accredited Voter'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-[#F36B14] p-2 text-center">
                            <User className="w-9 h-9 mb-1" />
                            <span className="text-[9px] font-bold">Official Photo</span>
                          </div>
                        )}
                        <div className="absolute bottom-0 inset-x-0 bg-[#F36B14] text-white text-[8px] font-bold text-center py-1 tracking-wider uppercase">
                          Active Voter
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-[#111111] mt-2 tabular-nums">
                        ID: {currentVoter?.voterId}
                      </span>
                    </div>

                    <div className="space-y-3 text-center sm:text-left flex-1 min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-[#C2510A] text-xs font-bold uppercase tracking-wider">
                        <UserCheck className="w-4 h-4 text-[#F36B14]" />
                        <span>Currently Voting As</span>
                      </div>

                      <div>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-[#111111] tracking-tight">
                          {currentVoter?.fullName || currentVoter?.name}
                        </h2>
                        <p className="text-xs text-[#111111]/75 font-medium mt-0.5">
                          Accredited citizen verified by electoral registry. Select one candidate per contested office below.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                        <div className="bg-[#FFF1E6]/60 p-2.5 rounded-xl border border-[#F36B14]/20">
                          <span className="text-[9px] text-[#111111]/70 font-bold uppercase block">
                            Official Voter ID
                          </span>
                          <strong className="font-mono text-[#111111] text-xs sm:text-sm break-all tabular-nums">
                            {currentVoter?.voterId}
                          </strong>
                        </div>
                        <div className="bg-[#FFF1E6]/60 p-2.5 rounded-xl border border-[#F36B14]/20">
                          <span className="text-[9px] text-[#111111]/70 font-bold uppercase block">
                            Polling Unit / Dept
                          </span>
                          <strong className="text-[#111111] text-xs truncate block">
                            {currentVoter?.department || 'General Electoral Roll'}
                          </strong>
                        </div>
                        <div className="bg-[#FFF1E6]/60 p-2.5 rounded-xl border border-[#F36B14]/20 col-span-2 sm:col-span-1">
                          <span className="text-[9px] text-[#111111]/70 font-bold uppercase block">
                            Ballot Progress
                          </span>
                          <strong className="text-[#C2510A] text-xs sm:text-sm tabular-nums">
                            {contestedPositions.filter((p) => selections[p.position.id]).length} of{' '}
                            {contestedPositions.length} Contested
                            {unopposedPositions.length > 0 && (
                              <span className="text-[#111111] text-[11px] block font-bold mt-0.5 tabular-nums">
                                +{unopposedPositions.length} Unopposed (Auto)
                              </span>
                            )}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Ballot Position Quick-Jump Navigation */}
            {activePositions.filter((p) => p.approvedCandidates && p.approvedCandidates.length > 0)
              .length > 1 && (
              <div className="bg-white rounded-2xl border border-[#F36B14]/20 p-3.5 shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#111111]/80 font-bold uppercase tracking-wider px-1">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#F36B14]" />
                    Quick Jump — Elective Offices
                  </span>
                  <span className="tabular-nums text-[#C2510A]">
                    {Object.keys(selections).length} /{' '}
                    {activePositions.filter((p) => p.approvedCandidates.length > 0).length} Ready
                  </span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                  {activePositions
                    .filter(
                      (posItem) => posItem.approvedCandidates && posItem.approvedCandidates.length > 0
                    )
                    .map((posItem, idx) => {
                      const isDone =
                        posItem.isUnopposed || Boolean(selections[posItem.position.id]);
                      return (
                        <button
                          key={posItem.position.id}
                          type="button"
                          onClick={() => {
                            const el = document.getElementById(
                              `ballot-position-${posItem.position.id}`
                            );
                            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer border ${
                            posItem.isUnopposed
                              ? 'bg-[#FFF1E6] text-[#111111] border-[#F36B14]/25'
                              : isDone
                              ? 'bg-[#F36B14] text-white border-[#F36B14]'
                              : 'bg-white text-[#111111] border-[#F36B14]/20 hover:bg-[#FFF1E6]'
                          }`}
                        >
                          <span className="font-mono tabular-nums">{idx + 1}.</span>
                          <span>{posItem.position.title}</span>
                          {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {voteError && (
              <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/35 rounded-xl text-xs text-[#C2510A] flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                <span className="font-semibold">{voteError}</span>
              </div>
            )}

            {/* BALLOT POSITIONS & CANDIDATES */}
            <div className="space-y-6">
              {activePositions
                .filter(
                  (posItem) => posItem.approvedCandidates && posItem.approvedCandidates.length > 0
                )
                .map((posItem) => {
                  const position = posItem.position;
                  const posCandidates = posItem.approvedCandidates;
                  const isUnopposed = posItem.isUnopposed;
                  const chosenCandidateId = selections[position.id];
                  const isContestedUnvoted =
                    !isUnopposed && hasAttemptedSubmit && !chosenCandidateId;

                  return (
                    <div
                      key={position.id}
                      id={`ballot-position-${position.id}`}
                      className={`bg-white rounded-2xl shadow-sm border transition-colors overflow-hidden ${
                        isUnopposed
                          ? 'border-[#F36B14]/30'
                          : isContestedUnvoted
                          ? 'border-[#F36B14] ring-2 ring-[#F36B14]/25'
                          : chosenCandidateId
                          ? 'border-[#F36B14]/50'
                          : 'border-[#F36B14]/20'
                      }`}
                    >
                      <div className="bg-[#FFF1E6]/60 px-5 py-3.5 border-b border-[#F36B14]/15 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm sm:text-base font-extrabold text-[#111111]">
                              {position.title}
                            </h4>
                            {isUnopposed ? (
                              <span className="text-[10px] font-bold tracking-wide px-2.5 py-0.5 rounded-md bg-[#F36B14] text-white uppercase inline-flex items-center gap-1">
                                <Trophy className="w-3 h-3 text-white" />
                                Unopposed — Automatic
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white text-[#C2510A] border border-[#F36B14]/30 uppercase">
                                Contested Office
                              </span>
                            )}
                          </div>
                          {position.description && (
                            <p className="text-[11px] text-[#111111]/75 mt-0.5">
                              {position.description}
                            </p>
                          )}
                        </div>

                        {isUnopposed ? (
                          <span className="text-[11px] font-bold px-3 py-1 rounded-lg border bg-white text-[#111111] border-[#F36B14]/25 inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#F36B14]" />
                            <span>Auto-Selected (Unopposed)</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                              chosenCandidateId
                                ? 'text-white bg-[#F36B14] border-[#F36B14]'
                                : isContestedUnvoted
                                ? 'text-[#C2510A] bg-[#FFF1E6] border-[#F36B14]/45'
                                : 'text-[#111111] bg-white border-[#F36B14]/25'
                            }`}
                          >
                            {chosenCandidateId ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                                <span>1 Candidate Selected</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-3.5 h-3.5 text-[#F36B14]" />
                                <span>Vote Required (Select 1)</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      {isUnopposed && (
                        <div className="bg-[#FFF1E6]/40 border-b border-[#F36B14]/15 px-5 py-2.5 text-xs text-[#111111] font-medium flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
                          <span>
                            <strong>Unopposed Office:</strong> This aspirant is automatically selected by the system and included on your certified ballot.
                          </span>
                        </div>
                      )}

                      {isContestedUnvoted && (
                        <div className="bg-[#FFF1E6] border-b border-[#F36B14]/30 px-5 py-2 text-xs text-[#C2510A] font-bold flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
                          <span>
                            Vote Required: Every contested office must receive exactly one vote to complete your ballot.
                          </span>
                        </div>
                      )}

                      <div className="p-4 sm:p-5">
                        {posCandidates.length === 0 ? (
                          <p className="text-xs text-[#111111]/75 italic">
                            No approved candidates registered for this position.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {posCandidates.map((candidate, candIndex) => {
                              const isSelected = isUnopposed || chosenCandidateId === candidate.id;
                              const photo =
                                candidate.photoUrl ||
                                (candidate as any).photo_url ||
                                (candidate as any).photo ||
                                (candidate as any).imageUrl ||
                                (candidate as any).avatar ||
                                '';
                              const candNumber =
                                candidate.candidateNumber ||
                                candidate.candidate_number ||
                                `${candIndex + 1}`;

                              return (
                                <div
                                  key={candidate.id}
                                  id={`ballot-aspirant-${candidate.id}`}
                                  onClick={() => {
                                    if (!isUnopposed) {
                                      handleSelectCandidate(position.id, candidate.id);
                                    }
                                  }}
                                  className={`p-4 rounded-2xl border transition-all duration-150 flex items-center gap-4 relative group ${
                                    isUnopposed
                                      ? 'bg-[#FFF1E6]/50 border-[#F36B14]/30 cursor-default select-none'
                                      : 'cursor-pointer select-none'
                                  } ${
                                    !isUnopposed && isSelected
                                      ? 'bg-[#FFF1E6] border-2 border-[#F36B14] shadow-[0_8px_20px_rgba(243,107,20,0.14)]'
                                      : !isUnopposed
                                      ? 'bg-white border-[#F36B14]/20 hover:border-[#F36B14]/50 hover:bg-[#FFF1E6]/40'
                                      : ''
                                  }`}
                                >
                                  <div className="relative w-20 h-24 sm:w-22 sm:h-26 rounded-xl overflow-hidden border border-[#F36B14]/25 bg-[#FFF1E6] shrink-0">
                                    {photo ? (
                                      <img
                                        src={photo}
                                        alt={candidate.name}
                                        loading="lazy"
                                        decoding="async"
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover object-top"
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                          const sibling = e.currentTarget
                                            .nextElementSibling as HTMLElement;
                                          if (sibling) sibling.style.display = 'flex';
                                        }}
                                      />
                                    ) : null}
                                    <div
                                      className={`w-full h-full flex-col items-center justify-center bg-[#F36B14] text-white ${
                                        photo ? 'hidden' : 'flex'
                                      }`}
                                    >
                                      <User className="w-7 h-7 text-white mb-1" />
                                      <span className="text-[8px] font-bold uppercase tracking-wider text-white/95">
                                        Candidate
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h5 className="font-extrabold text-[#111111] text-sm sm:text-base leading-snug">
                                        {candidate.name}
                                      </h5>
                                      <span className="px-2 py-0.5 rounded-md bg-[#FFF1E6] border border-[#F36B14]/20 text-[#111111] text-[10px] font-mono font-bold tabular-nums">
                                        #{candNumber}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap text-xs">
                                      <span className="text-[#C2510A] font-bold text-[11px]">
                                        {candidate.party || 'Independent'}
                                      </span>
                                      {isUnopposed ? (
                                        <span className="px-2 py-0.5 rounded-md bg-white text-[#111111] border border-[#F36B14]/25 text-[10px] font-bold uppercase inline-flex items-center gap-1">
                                          <Trophy className="w-3 h-3 text-[#F36B14]" />
                                          Returned Unopposed
                                        </span>
                                      ) : (
                                        candidate.status &&
                                        candidate.status !== 'cleared' && (
                                          <span className="px-2 py-0.5 rounded-md bg-[#FFF1E6] text-[#111111] text-[10px] font-bold uppercase border border-[#F36B14]/20">
                                            {candidate.status}
                                          </span>
                                        )
                                      )}
                                    </div>

                                    {(candidate.manifesto || candidate.bio) && (
                                      <p className="text-[11px] text-[#111111]/75 line-clamp-2 leading-relaxed pt-0.5 font-medium">
                                        {candidate.manifesto || candidate.bio}
                                      </p>
                                    )}
                                  </div>

                                  {isUnopposed ? (
                                    <div className="shrink-0 self-center">
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F36B14] text-white font-bold text-xs">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                                        <span>Auto</span>
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="shrink-0 self-center">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleSelectCandidate(position.id, candidate.id);
                                        }}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                          isSelected
                                            ? 'bg-[#D95A0B] hover:bg-[#B84905] text-white shadow-xs'
                                            : 'bg-[#F36B14] hover:bg-[#D95A0B] text-white'
                                        }`}
                                      >
                                        {isSelected ? (
                                          <>
                                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                                            <span>Selected</span>
                                          </>
                                        ) : (
                                          <>
                                            <Vote className="w-3.5 h-3.5" />
                                            <span>Select</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* BALLOT SUBMIT BUTTON (Desktop & Tablet Inline) */}
            <div className="hidden md:flex bg-white rounded-2xl shadow-sm border border-[#F36B14]/20 p-5 sm:p-6 flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <span className="text-sm font-extrabold text-[#111111] block tracking-tight">
                  Ready to Cast Your Ballot?
                </span>
                <p className="text-xs text-[#111111]/75 font-medium mt-0.5">
                  Verify all your selections above, then confirm to seal and submit your ballot.
                </p>
              </div>

              <button
                type="button"
                onClick={handleInitiateCast}
                className="w-full sm:w-auto min-h-[44px] px-7 py-3 bg-[#F36B14] hover:bg-[#D95A0B] text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Vote className="w-4 h-4 text-white" />
                <span>Review &amp; Cast Ballot</span>
              </button>
            </div>

            {/* Sticky Mobile Ballot Cast Bar (< md) */}
            <div className="md:hidden fixed bottom-14 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#F36B14]/25 px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-[0_-8px_24px_-8px_rgba(17,17,17,0.12)] print:hidden">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2510A] block">
                  Ballot Selection
                </span>
                <span className="text-xs font-extrabold text-[#111111] tabular-nums">
                  {contestedPositions.filter((p) => selections[p.position.id]).length} of{' '}
                  {contestedPositions.length} Ready
                </span>
              </div>
              <button
                type="button"
                onClick={handleInitiateCast}
                className="min-h-[44px] px-5 py-2.5 bg-[#F36B14] active:bg-[#D95A0B] text-white rounded-xl text-xs font-extrabold shadow-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Vote className="w-4 h-4 text-white" />
                <span>Review &amp; Cast</span>
              </button>
            </div>
          </div>
        )}

        {/* AUTHORIZE & CAST CERTIFIED BALLOT MODAL */}
        {showConfirmModal && (
          <AdminModalFrame
            id="ballot-confirm-modal-overlay"
            onClose={() => {
              if (!isSubmittingVote) setShowConfirmModal(false);
            }}
            closeDisabled={isSubmittingVote}
            title="Authorize & Cast Certified Ballot"
            subtitle="Review your selected candidates and authorize below to permanently seal your official ballot"
            icon={<ShieldCheck className="w-5 h-5" />}
            headerTone="executive-dark"
            defaultSize="lg"
            bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
            footerClassName="justify-between flex-wrap"
            footer={
              <>
                <span className="text-[11px] font-semibold text-[#111111]/70 hidden sm:inline tabular-nums">
                  {activePositions.length} certified {activePositions.length === 1 ? 'office' : 'offices'} ready to seal
                </span>
                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    disabled={isSubmittingVote}
                    className="admin-cmd-btn admin-cmd-btn-surface flex-1 sm:flex-none px-4 py-2.5 text-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                    <span>Back to Ballot</span>
                  </button>
                  <button
                    type="button"
                    id="btn-seal-cast-vote"
                    onClick={handleConfirmAndCast}
                    disabled={isSubmittingVote || !isBallotConfirmed}
                    className="admin-cmd-btn admin-cmd-btn-primary flex-1 sm:flex-none px-5 py-2.5 text-xs gap-2"
                  >
                    {isSubmittingVote ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
                        <span>Sealing Vote...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 text-white stroke-[3] shrink-0" />
                        <span>Seal &amp; Cast Vote</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            }
          >
            {/* Accredited Voter Credential Banner */}
            {currentVoter && (
              <div className="flex items-center gap-3.5 bg-[#FFF1E6]/65 p-3.5 rounded-2xl border border-[#F36B14]/25 shadow-2xs">
                <div className="w-14 h-18 rounded-xl overflow-hidden border-2 border-[#F36B14] bg-[#FFF1E6] shrink-0 relative shadow-xs">
                  {currentVoter.passportPhoto || currentVoter.photo ? (
                    <img
                      src={currentVoter.passportPhoto || currentVoter.photo}
                      alt={currentVoter.fullName || currentVoter.name || 'Voter'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#F36B14]">
                      <User className="w-6 h-6" />
                    </div>
                  )}
                  <div className="absolute bottom-0 inset-x-0 bg-[#F36B14] text-white text-[8px] font-extrabold text-center py-0.5 uppercase tracking-wider">
                    Verified
                  </div>
                </div>
                <div className="text-left min-w-0 flex-1 space-y-0.5">
                  <span className="text-[10px] font-extrabold text-[#C2510A] uppercase tracking-[0.12em] block">
                    Voting As Accredited Citizen
                  </span>
                  <h4 className="font-extrabold text-[#111111] text-sm sm:text-base truncate">
                    {currentVoter.fullName || currentVoter.name}
                  </h4>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <span className="font-mono font-bold text-[#111111] bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/20 tabular-nums">
                      ID: {currentVoter.voterId}
                    </span>
                    <span className="text-[#111111]/75 font-semibold truncate">
                      {currentVoter.department || 'General Electoral Roll'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {confirmError && (
              <div className="p-3.5 bg-[#FFF1E6] border border-[#F36B14]/40 rounded-xl text-xs text-[#C2510A] font-bold flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0 mt-0.5" />
                <span>{confirmError}</span>
              </div>
            )}

            {/* Certified Ballot Overview Bar */}
            <div className="bg-[#111111] text-white px-4 py-2.5 rounded-xl flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-wider tabular-nums flex items-center gap-2">
                <Vote className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                <span>Certified Ballot ({activePositions.length} Offices)</span>
              </span>
              <span className="text-[10px] text-[#FFF1E6] bg-white/12 px-2.5 py-0.5 rounded-md border border-white/15 font-bold tabular-nums">
                {contestedPositions.length} Contested · {unopposedPositions.length} Unopposed
              </span>
            </div>

            {/* Contested & Unopposed Ballot Breakdown */}
            <div className="space-y-3">
              {contestedPositions.length > 0 && (
                <div className="bg-white p-3.5 rounded-2xl border border-[#F36B14]/20 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-2">
                    <span className="text-[10px] font-extrabold text-[#111111] uppercase tracking-wider tabular-nums">
                      Contested Selections (
                      {contestedPositions.filter((p) => selections[p.position.id]).length} of{' '}
                      {contestedPositions.length})
                    </span>
                    <span className="text-[10px] text-[#C2510A] font-bold">
                      1 Vote per Office
                    </span>
                  </div>

                  {contestedPositions.map((p) => {
                    const posId = p.position.id;
                    const candId = selections[posId];
                    const cand = candidates.find((c) => c.id === candId);
                    const candPhoto =
                      cand?.photoUrl ||
                      (cand as any)?.photo_url ||
                      (cand as any)?.photo ||
                      (cand as any)?.imageUrl ||
                      '';

                    return (
                      <div
                        key={posId}
                        className="flex items-center justify-between gap-3 border-b border-[#F36B14]/12 pb-2.5 last:border-b-0 last:pb-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-12 rounded-xl overflow-hidden border border-[#F36B14]/25 bg-[#FFF1E6] shrink-0">
                            {candPhoto ? (
                              <img
                                src={candPhoto}
                                alt={cand?.name || 'Candidate'}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  const sib = e.currentTarget.nextElementSibling as HTMLElement;
                                  if (sib) sib.style.display = 'flex';
                                }}
                              />
                            ) : null}
                            <div
                              className={`w-full h-full items-center justify-center bg-[#FFF1E6] text-[#F36B14] ${
                                candPhoto ? 'hidden' : 'flex'
                              }`}
                            >
                              <User className="w-4 h-4" />
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="text-[#111111]/70 font-bold block text-[10px] uppercase tracking-wide truncate">
                              {p.position.title}
                            </span>
                            <strong className="text-[#111111] block truncate text-xs sm:text-sm font-extrabold">
                              {cand?.name || 'Selected Candidate'}
                            </strong>
                            <span className="text-[#C2510A] text-[10px] font-bold">
                              {cand?.party || 'Independent'}
                            </span>
                          </div>
                        </div>

                        <span className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] border border-[#F36B14]/25 text-[#C2510A] text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1">
                          <Check className="w-3 h-3 text-[#F36B14] stroke-[3]" />
                          Selected
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {unopposedPositions.length > 0 && (
                <div className="bg-[#FFF1E6]/45 p-3.5 rounded-2xl border border-[#F36B14]/25 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#F36B14]/15 pb-2">
                    <span className="text-[10px] font-extrabold text-[#111111] uppercase tracking-wider flex items-center gap-1.5 tabular-nums">
                      <Trophy className="w-3.5 h-3.5 text-[#F36B14]" />
                      Unopposed Auto-Selections ({unopposedPositions.length})
                    </span>
                    <span className="text-[10px] font-bold text-[#111111] bg-white px-2 py-0.5 rounded-md border border-[#F36B14]/25">
                      Auto-Included
                    </span>
                  </div>

                  <div className="space-y-2">
                    {unopposedPositions.map((unItem) => {
                      const cand = unItem.unopposedCandidate || unItem.approvedCandidates[0];
                      const candPhoto =
                        cand?.photoUrl ||
                        (cand as any)?.photo_url ||
                        (cand as any)?.photo ||
                        (cand as any)?.imageUrl ||
                        '';

                      return (
                        <div
                          key={unItem.position.id}
                          className="bg-white p-2.5 rounded-xl border border-[#F36B14]/20 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-12 rounded-xl overflow-hidden border border-[#F36B14]/20 bg-[#FFF1E6] shrink-0">
                              {candPhoto ? (
                                <img
                                  src={candPhoto}
                                  alt={cand?.name || 'Unopposed Candidate'}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover object-top"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const sib = e.currentTarget.nextElementSibling as HTMLElement;
                                    if (sib) sib.style.display = 'flex';
                                  }}
                                />
                              ) : null}
                              <div
                                className={`w-full h-full items-center justify-center bg-[#FFF1E6] text-[#F36B14] ${
                                  candPhoto ? 'hidden' : 'flex'
                                }`}
                              >
                                <User className="w-4 h-4" />
                              </div>
                            </div>

                            <div className="min-w-0">
                              <span className="text-[#111111]/70 font-bold block text-[10px] uppercase tracking-wide truncate">
                                {unItem.position.title}
                              </span>
                              <strong className="text-[#111111] block truncate text-xs sm:text-sm font-extrabold">
                                {cand?.name || 'Unopposed Candidate'}
                              </strong>
                              <span className="text-[#C2510A] text-[10px] font-bold">
                                {cand?.party || 'Independent'}
                              </span>
                            </div>
                          </div>

                          <span className="px-2.5 py-1 rounded-lg bg-[#FFF1E6] text-[#111111] border border-[#F36B14]/25 text-[10px] font-extrabold uppercase shrink-0 inline-flex items-center gap-1">
                            <Check className="w-3 h-3 text-[#F36B14] stroke-[3]" />
                            Auto
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Authorization Certification Checkbox */}
            <label
              htmlFor="authorize-ballot-checkbox"
              className={`flex items-start gap-3 p-4 rounded-2xl border-2 transition-all cursor-pointer select-none ${
                isBallotConfirmed
                  ? 'bg-[#FFF1E6] border-[#F36B14] shadow-[0_6px_18px_-8px_rgba(243,107,20,0.35)]'
                  : 'bg-white border-[#F36B14]/25 hover:border-[#F36B14]'
              }`}
            >
              <div className="relative flex items-center justify-center shrink-0 mt-0.5">
                <input
                  id="authorize-ballot-checkbox"
                  type="checkbox"
                  checked={isBallotConfirmed}
                  onChange={(e) => {
                    setIsBallotConfirmed(e.target.checked);
                    if (confirmError) setConfirmError(null);
                  }}
                  className="sr-only peer"
                />
                <div
                  className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                    isBallotConfirmed
                      ? 'bg-[#F36B14] border-[#F36B14] text-white'
                      : 'border-[#F36B14]/50 bg-white'
                  }`}
                >
                  {isBallotConfirmed && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                </div>
              </div>

              <div className="text-xs space-y-1 min-w-0">
                <span className="font-extrabold text-[#111111] block leading-snug">
                  I confirm and authorize my ballot choices
                </span>
                <p className="text-[11px] text-[#111111]/75 leading-relaxed font-medium">
                  I certify that I have verified my candidate selections and unopposed offices above. Checking this enables permanent submission of my ballot.
                </p>
              </div>
            </label>
          </AdminModalFrame>
        )}
      </div>

      {/* Mobile Interactive Digital Voter Card Preview Modal */}
      {showMobileVoterCardModal && currentVoter && !isScratchCardVoter && (
        <AdminModalFrame
          onClose={() => setShowMobileVoterCardModal(false)}
          title="Official Voter Accreditation Card"
          subtitle={cachedElection.title || 'G-VOX General Election'}
          icon={<QrCode className="w-5 h-5" />}
          headerTone="orange"
          defaultSize="md"
          bodyClassName="p-4 sm:p-5 space-y-4"
          footer={
            <div className="flex items-center gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setShowMobileVoterCardModal(false)}
                className="admin-cmd-btn admin-cmd-btn-surface flex-1 min-h-[44px] text-xs"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileVoterCardModal(false);
                  handlePrintVoterCard();
                }}
                disabled={isPreparingVoterCardPrint}
                className="admin-cmd-btn admin-cmd-btn-primary flex-1 min-h-[44px] text-xs gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>{isPreparingVoterCardPrint ? 'Preparing...' : 'Print Voter Card'}</span>
              </button>
            </div>
          }
        >
          <div className="bg-[#FFF1E6]/60 border border-[#F36B14]/30 rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-20 h-24 rounded-xl overflow-hidden border-2 border-[#F36B14] bg-white shrink-0">
                {currentVoter.passportPhoto || currentVoter.photo ? (
                  <img
                    src={currentVoter.passportPhoto || currentVoter.photo}
                    alt={currentVoter.fullName || currentVoter.name || 'Voter'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#F36B14]">
                    <User className="w-7 h-7" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="inline-block px-2 py-0.5 rounded-md bg-[#F36B14] text-white text-[10px] font-extrabold uppercase tracking-wider">
                  {voterHasVoted ? 'Ballot Cast' : 'Verified Citizen'}
                </span>
                <h4 className="text-base font-extrabold text-[#111111] truncate">
                  {currentVoter.fullName || currentVoter.name}
                </h4>
                <p className="text-xs font-mono font-black text-[#C2510A] tabular-nums">
                  {currentVoter.voterId}
                </p>
                <p className="text-[11px] font-semibold text-[#111111]/75 truncate">
                  {currentVoter.department || 'General Electoral Roll'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 bg-white rounded-xl border border-[#F36B14]/20 p-3">
              <div className="w-16 h-16 shrink-0 bg-white border border-[#F36B14]/20 rounded-lg p-1 flex items-center justify-center">
                {voterQrDataUrl ? (
                  <img src={voterQrDataUrl} alt="Voter QR" className="w-full h-full object-contain" />
                ) : (
                  <QrCode className="w-8 h-8 text-[#F36B14]" />
                )}
              </div>
              <div className="text-[11px] text-[#111111]/80 leading-relaxed min-w-0">
                <p className="font-bold text-[#111111]">Digital Accreditation Pass</p>
                <p className="truncate">Org: {cachedElection.organization}</p>
                <p className="truncate font-mono text-[10px] text-[#C2510A]">
                  {currentVoter.phone || currentVoter.email || 'Accredited Roll'}
                </p>
              </div>
            </div>
          </div>
        </AdminModalFrame>
      )}

      {/* Dedicated Print-Ready Official Voter Card Component (#voter-card-print) */}
      {currentVoter && !isScratchCardVoter && (
        <div aria-hidden="true" className="gvox-offscreen-print-host">
          <div
            id="voter-card-print"
            className="w-[576px] max-w-full bg-white border border-[#F36B14]/35 rounded-2xl p-6 text-[#111111] relative overflow-hidden space-y-5"
          >
            {/* Subtle G-VOX Watermark */}
            <div className="absolute -right-10 -bottom-10 opacity-5 pointer-events-none">
              <ShieldCheck className="w-64 h-64 text-[#F36B14]" />
            </div>

            {/* Header Branding with Official G-VOX Logo */}
            <div className="flex items-center justify-between gap-3 border-b border-[#F36B14]/25 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <GVoxLogo size="sm" />
                <div className="min-w-0 border-l border-[#F36B14]/25 pl-3">
                  <h4 className="font-extrabold text-sm tracking-wider text-[#111111] truncate">
                    OFFICIAL VOTER ACCREDITATION CARD
                  </h4>
                  <p className="text-[11px] text-[#C2510A] font-bold uppercase tracking-wider truncate">
                    {cachedElection.title || 'G-VOX General Election'}
                  </p>
                  <p className="text-[9px] text-[#111111]/70 uppercase tracking-widest font-mono font-bold truncate">
                    {cachedElection.organization || 'G-VOX Electoral Commission'} · Every Voice. One Future.
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-end text-right shrink-0">
                <span className="px-2.5 py-0.5 rounded-lg bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/25 text-[10px] font-bold uppercase">
                  {voterHasVoted ? 'BALLOT CAST' : 'CAMERA VERIFIED'}
                </span>
                <p className="text-[10px] text-[#111111]/70 font-mono tabular-nums mt-1">
                  {currentVoter.registeredAt
                    ? formatWatShortDate(currentVoter.registeredAt)
                    : formatWatShortDate(new Date().toISOString())}
                </p>
              </div>
            </div>

            {/* Voter Photo & Core Registry Fields */}
            <div className="flex items-center gap-4 bg-[#FFF1E6]/50 p-4 rounded-xl border border-[#F36B14]/25">
              <div className="flex flex-col items-center shrink-0">
                <div className="w-28 h-34 rounded-xl overflow-hidden border-2 border-[#F36B14]/40 bg-[#111111] flex items-center justify-center relative">
                  {currentVoter.passportPhoto || currentVoter.photo ? (
                    <img
                      src={currentVoter.passportPhoto || currentVoter.photo}
                      alt={currentVoter.fullName || currentVoter.name || 'Voter'}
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
              </div>

              <div className="grid grid-cols-2 gap-3 flex-1 min-w-0 text-xs">
                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Voter Full Name
                  </p>
                  <p className="font-bold text-[#111111] text-sm mt-0.5 break-words">
                    {currentVoter.fullName || currentVoter.name || 'Authorized Voter'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Department / Polling Unit
                  </p>
                  <p className="font-semibold text-[#111111] mt-0.5 break-words">
                    {currentVoter.department || 'General Electoral Roll'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Official Voter ID
                  </p>
                  <p className="font-mono tabular-nums font-black text-[#C2510A] text-sm mt-0.5 break-all">
                    {currentVoter.voterId || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Registered Phone
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 font-mono tabular-nums text-[11px]">
                    {currentVoter.phone || currentVoter.phoneNumber || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Email Address
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 break-all text-[11px]">
                    {currentVoter.email || 'N/A'}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] text-[#111111]/65 uppercase tracking-wider font-bold">
                    Issuing Officer
                  </p>
                  <p className="font-medium text-[#111111] mt-0.5 truncate">
                    {currentVoter.registeredByStaffName || 'Electoral Accreditation Staff'}
                  </p>
                </div>
              </div>
            </div>

            {/* Accreditation Status & Voter ID Highlight */}
            <div className="bg-[#FFF1E6] border border-[#F36B14]/30 rounded-xl p-4 text-center space-y-1.5">
              <p className="text-[10px] uppercase tracking-widest font-bold text-[#C2510A]">
                VERIFIED VOTER CREDENTIAL STATUS
              </p>
              <div className="text-2xl font-mono tabular-nums font-black tracking-[0.14em] text-[#F36B14] py-0.5">
                {currentVoter.voterId || 'ACCREDITED'}
              </div>
              <p className="text-[10px] text-[#111111]/75 font-medium px-2">
                {voterHasVoted
                  ? 'Electoral Status: Ballot Cast & Sealed · One-Person-One-Vote Certified'
                  : 'Electoral Status: Active & Accredited for Official Digital Balloting'}
              </p>
            </div>

            {/* QR Verification & Instructions */}
            <div className="flex items-start gap-4 pt-1">
              <div className="w-20 h-20 bg-white p-1.5 rounded-xl shrink-0 flex items-center justify-center border border-[#F36B14]/25 overflow-hidden">
                {voterQrDataUrl ? (
                  <img
                    src={voterQrDataUrl}
                    alt="Voter Verification QR Code"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QrCode className="w-full h-full text-[#F36B14]" />
                )}
              </div>

              <div className="text-[11px] text-[#111111] space-y-1 w-full text-left">
                <p className="font-bold text-[#111111] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>Official Accreditation Verification:</span>
                </p>
                <ol className="list-decimal list-inside text-[#111111]/80 space-y-0.5 text-[10px]">
                  <li>
                    Present this card with your <strong className="text-[#111111] font-mono tabular-nums">Voter ID ({currentVoter.voterId || ''})</strong> at any G-VOX polling station.
                  </li>
                  <li>
                    Scan the QR code to verify accreditation against the live <strong className="text-[#111111]">G-VOX Registry</strong>.
                  </li>
                  <li>Confirm your passport photograph matches your official voter profile.</li>
                  <li>One-person-one-vote integrity is enforced across the electoral roll.</li>
                </ol>
              </div>
            </div>

            {/* Security Serial Footer */}
            <div className="text-[9px] text-[#111111]/65 text-center border-t border-[#F36B14]/20 pt-3 font-mono tabular-nums break-all">
              SECURITY SERIAL: {(currentVoter.pinHash || currentVoter.id || 'GVOX-VERIFIED').toString().substring(0, 18)} • G-VOX ONE PERSON, ONE VOTE
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
