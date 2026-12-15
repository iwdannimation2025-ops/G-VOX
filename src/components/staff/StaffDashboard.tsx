import React, { useState, useEffect } from 'react';
import { useVoting } from '../../context/VotingContext';
import { VoterMasterDirectory } from '../voter/VoterMasterDirectory';
import {
  UserPlus,
  Search,
  KeyRound,
  Printer,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldAlert,
  FileText,
  UserCheck,
  Building,
  Mail,
  Phone,
  RefreshCw,
  Lock,
  LayoutDashboard,
  ListFilter,
  Users,
} from 'lucide-react';
import { Voter, Staff } from '../../types';
import { PinSlipCard } from './PinSlipCard';
import { VoterRegistrationModal } from '../voter/VoterRegistrationModal';
import { AdminModalFrame } from '../admin/AdminModalFrame';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import {
  INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
  getVotingModeMeta,
  isScratchCardMode,
} from '../../utils/votingModeUtils';
import { InactiveWorkflowBanner } from '../common/InactiveWorkflowBanner';
import { computeElectionScheduleLifecycleClient, formatWat12hDateTime } from '../../utils/watTime';

export const StaffDashboard: React.FC = () => {
  const {
    voters,
    registerVoter,
    regenerateVoterPin,
    authSession,
    isVoterRegistrationOpen,
    staffRegistrationEnabled,
    isWorkClosed,
    election,
  } = useVoting();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'voted' | 'unvoted'>('all');
  const [staffNotice, setStaffNotice] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null);
  const [regenTargetVoter, setRegenTargetVoter] = useState<Voter | null>(null);

  // New Voter Modal State
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [voterName, setVoterName] = useState('');
  const [voterEmail, setVoterEmail] = useState('');
  const [voterPhone, setVoterPhone] = useState('');
  const [voterDept, setVoterDept] = useState('');

  // PIN Slip Modal State
  const [activePinSlip, setActivePinSlip] = useState<{ voter: Voter; plainPin: string } | null>(null);

  const isScratchLocked = isScratchCardMode(election?.votingAuthMode);
  const canStaffRegister = isVoterRegistrationOpen && staffRegistrationEnabled && !isScratchLocked;

  useEffect(() => {
    const handleOpenRegister = () => {
      if (isWorkClosed) return;
      if (!canStaffRegister) {
        setStaffNotice({
          type: 'error',
          message: isScratchLocked
            ? INACTIVE_REGISTRATION_WORKFLOW_MESSAGE
            : 'Voter registration is currently unavailable.',
        });
        return;
      }
      setShowRegisterModal(true);
    };
    window.addEventListener('gvox-open-staff-register', handleOpenRegister);
    return () => window.removeEventListener('gvox-open-staff-register', handleOpenRegister);
  }, [isWorkClosed, canStaffRegister, isScratchLocked, election?.votingAuthMode]);

  // If Work Close is activated by Admin, render Work Closed Lock Screen
  if (isWorkClosed) {
    return (
      <div className="space-y-8 animate-in fade-in duration-300">
        <div className="bg-[#F36B14] border border-[#D95A0B] rounded-2xl p-8 sm:p-14 text-white shadow-xl text-center space-y-6">
          <div className="w-20 h-20 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mx-auto text-white shadow-lg">
            <Lock className="w-10 h-10" />
          </div>

          <div className="space-y-3 max-w-xl mx-auto">
            <span className="px-4 py-1.5 rounded-lg bg-[#111111] text-white text-xs font-bold uppercase tracking-widest inline-block shadow-xs">
              WORK CLOSE POWER LOCK ACTIVE
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              G-VOX Electoral Staff Desk Operations Locked
            </h2>
            <p className="text-xs sm:text-sm text-white/95 leading-relaxed">
              The Election Administrator has activated the <strong className="text-white underline">Work Close</strong> master power switch for {election.organization}. All staff activities, voter registrations, voting credential issuances, and Master Directory views are locked until work is resumed by the Administrator.
            </p>
          </div>

          <div className="bg-[#111111]/85 border border-white/20 rounded-xl p-4 max-w-md mx-auto text-xs text-white font-mono space-y-1">
            <p><span className="text-[#F36B14] font-bold">STATUS:</span> WORK CLOSED / DESK SUSPENDED</p>
            <p className="text-white/90"><span className="text-white font-bold">POLICY:</span> No staff can perform operations while Work Close is active.</p>
          </div>
        </div>
      </div>
    );
  }

  // Register Submit
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voterName.trim() || !voterEmail.trim()) return;

    if (voterPhone.trim() && !isValidNigerianPhone(voterPhone)) {
      setStaffNotice({
        type: 'error',
        message: 'Please enter a valid 11-digit Nigerian mobile phone number (e.g. 08012345678 or +2348012345678).',
      });
      return;
    }

    try {
      const formattedPhone = voterPhone.trim() ? formatNigerianPhone(voterPhone) : 'N/A';
      const result = await registerVoter({
        name: voterName,
        email: voterEmail,
        phone: formattedPhone,
        department: voterDept.trim() || 'General',
        electionId: election?.id,
      });

      // Reset Form
      setVoterName('');
      setVoterEmail('');
      setVoterPhone('');
      setVoterDept('');
      setShowRegisterModal(false);

      // Show PIN Slip
      setActivePinSlip({
        voter: result.voter,
        plainPin: result.plainPin,
      });
    } catch (err: any) {
      setStaffNotice({
        type: 'error',
        message: err.message || 'Failed to register voter.',
      });
    }
  };

  const handleRegenerate = async (voter: Voter) => {
    if (voter?.hasVoted) {
      setStaffNotice({
        type: 'error',
        message: 'Cannot regenerate Voting Access Code for voters who have already cast their ballot.',
      });
      return;
    }
    setRegenTargetVoter(voter);
  };

  const confirmRegeneratePin = async () => {
    if (!regenTargetVoter) return;
    const target = regenTargetVoter;
    setRegenTargetVoter(null);
    try {
      await regenerateVoterPin(target?.voterId || target?.id || '');
      setActivePinSlip({
        voter: target,
        plainPin: 'GVOX-••••-••••',
      });
    } catch {
      // Error feedback is already displayed via global CRUD notification
    }
  };

  const filteredVoters = voters.filter((v) => {
    if (!v) return false;
    const nameStr = (v.name || '').toLowerCase();
    const idStr = (v.voterId || '').toLowerCase();
    const deptStr = (v.department || '').toLowerCase();
    const term = searchTerm.toLowerCase();

    const matchesSearch =
      nameStr.includes(term) ||
      idStr.includes(term) ||
      deptStr.includes(term);

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'voted' && v.hasVoted) ||
      (statusFilter === 'unvoted' && !v.hasVoted);

    return matchesSearch && matchesStatus;
  });

  const staffUser = authSession.role === 'staff' ? authSession.user : null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Banner */}
      <div className="bg-[#F36B14] border border-[#D95A0B] rounded-2xl p-4 sm:p-7 text-white shadow-lg relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-5 relative z-10">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {staffUser && 'avatarUrl' in staffUser && (staffUser as Staff).avatarUrl && (
                <img
                  src={(staffUser as Staff).avatarUrl}
                  alt={staffUser.name}
                  className="w-8 h-8 rounded-lg object-cover border-2 border-white shadow-xs shrink-0"
                  referrerPolicy="no-referrer"
                />
              )}
              <span className="px-3 py-1 rounded-lg bg-white text-[#C2510A] font-bold text-[11px] uppercase tracking-wider shadow-xs">
                G-VOX Staff Registration Desk
              </span>
              <span className="text-xs text-white font-semibold font-mono bg-white/15 px-3 py-1 rounded-lg border border-white/25 truncate max-w-[220px] sm:max-w-none">
                Officer: {staffUser?.name || 'Authorized Staff'}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Voter Management & Voting Access Code Issuance
            </h1>
            <p className="text-xs sm:text-sm text-white/90 font-medium max-w-2xl leading-relaxed hidden sm:block">
              Register voters, generate encrypted voting access codes, print voter credential slips, and audit voting participation.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isScratchLocked) {
                  setStaffNotice({
                    type: 'error',
                    message: INACTIVE_REGISTRATION_WORKFLOW_MESSAGE,
                  });
                  return;
                }
                if (!staffRegistrationEnabled) {
                  setStaffNotice({
                    type: 'error',
                    message: 'Staff-Assisted Voter Registration is currently turned OFF by the Super Administrator.',
                  });
                  return;
                }
                if (!isVoterRegistrationOpen) {
                  const regLifecycle = computeElectionScheduleLifecycleClient(election);
                  setStaffNotice({
                    type: 'error',
                    message:
                      !election?.id
                        ? 'No election is currently configured. Voter registration is closed.'
                        : regLifecycle.registrationState === 'not_configured'
                        ? 'Voter registration schedule has not been configured yet.'
                        : regLifecycle.registrationState === 'upcoming'
                        ? `Voter registration has not opened yet. Opens ${formatWat12hDateTime(election?.voterRegistrationStartDate)}.`
                        : 'Voter registration is currently closed according to the election schedule.',
                  });
                  return;
                }
                setStaffNotice(null);
                setShowRegisterModal(true);
              }}
              className={`w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-xl font-bold text-xs shadow-md flex items-center justify-center gap-2 transition ${
                canStaffRegister
                  ? 'bg-white hover:bg-[#FFF1E6] text-[#C2510A] cursor-pointer'
                  : 'bg-white/20 text-white/75 cursor-not-allowed border border-white/25'
              }`}
            >
              <UserPlus className="w-4 h-4 text-[#F36B14]" />
              <span>
                {isScratchLocked
                  ? 'Scratch Card Mode Active'
                  : !staffRegistrationEnabled
                  ? 'Staff Registration Disabled'
                  : isVoterRegistrationOpen
                  ? 'REGISTER VOTER AT OFFICE'
                  : 'Registration Closed'}
              </span>
            </button>

            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg text-center border ${
                canStaffRegister
                  ? 'bg-white/15 text-white border-white/25'
                  : 'bg-[#111111]/60 text-white/90 border-white/20'
              }`}
            >
              {isScratchLocked
                ? `Office Reg Disabled (${getVotingModeMeta(election?.votingAuthMode).shortLabel})`
                : !staffRegistrationEnabled
                ? 'Staff Channel Paused by Admin'
                : computeElectionScheduleLifecycleClient(election).registrationLabel}
            </span>
          </div>
        </div>
      </div>

      {staffNotice && (
        <div
          className={`rounded-2xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold border ${
            staffNotice.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <span>{staffNotice.message}</span>
          <button
            type="button"
            onClick={() => setStaffNotice(null)}
            className="text-xs font-bold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {isScratchLocked && (
        <InactiveWorkflowBanner
          votingAuthMode={election?.votingAuthMode}
          electionTitle={election?.title}
          processLabel="Staff Office Voter Registration"
        />
      )}

      {!staffRegistrationEnabled && !isScratchLocked && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3 text-amber-950 shadow-xs">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-0.5">
            <p className="font-extrabold">Staff-Assisted Voter Registration Is Currently Turned OFF</p>
            <p className="text-amber-900/85">
              The Super Administrator has paused new Staff-assisted voter registrations. You can still view the Voter Master Directory and issue voter credential slips for existing voters.
            </p>
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-[#F36B14]/20 p-3.5 sm:p-5 rounded-2xl flex items-center justify-between shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)]">
          <div>
            <p className="text-[10px] sm:text-[11px] text-[#111111]/70 uppercase font-bold tracking-wider">Registered Voters</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#111111] mt-1 tabular-nums">{voters.length.toLocaleString()}</p>
          </div>
          <div className="p-2.5 sm:p-3 bg-[#FFF1E6] text-[#F36B14] rounded-xl border border-[#F36B14]/20">
            <UserCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>

        <div className="bg-white border border-[#F36B14]/20 p-3.5 sm:p-5 rounded-2xl flex items-center justify-between shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)]">
          <div>
            <p className="text-[10px] sm:text-[11px] text-[#111111]/70 uppercase font-bold tracking-wider">Ballots Cast</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#111111] mt-1 tabular-nums">
              {voters.filter((v) => v && v.hasVoted).length.toLocaleString()}
            </p>
          </div>
          <div className="p-2.5 sm:p-3 bg-[#FFF1E6] text-[#F36B14] rounded-xl border border-[#F36B14]/20">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white border border-[#F36B14]/20 p-3.5 sm:p-5 rounded-2xl flex items-center justify-between shadow-[0_4px_16px_-6px_rgba(243,107,20,0.08)]">
          <div>
            <p className="text-[10px] sm:text-[11px] text-[#111111]/70 uppercase font-bold tracking-wider">Pending Voters</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#F36B14] mt-1 tabular-nums">
              {voters.filter((v) => v && !v.hasVoted).length.toLocaleString()}
            </p>
          </div>
          <div className="p-2.5 sm:p-3 bg-[#FFF1E6] text-[#F36B14] rounded-xl border border-[#F36B14]/25">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
      </div>

      {/* Voters Directory Section / Lock State */}
      {!isVoterRegistrationOpen ? (
        <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-8 sm:p-12 text-center space-y-4 shadow-sm text-[#111111]">
          <div className="w-16 h-16 rounded-2xl bg-[#FFF1E6] border border-[#F36B14]/25 flex items-center justify-center mx-auto text-[#F36B14]">
            <Lock className="w-8 h-8" />
          </div>
          {(() => {
            const regLifecycle = computeElectionScheduleLifecycleClient(election);
            if (!election?.id || regLifecycle.registrationState === 'not_configured') {
              return (
                <div className="space-y-2 max-w-lg mx-auto">
                  <h3 className="text-xl font-extrabold text-[#111111]">
                    {!election?.id ? 'No Election Configured' : 'Schedule Not Configured'}
                  </h3>
                  <p className="text-xs text-[#111111]/75 leading-relaxed">
                    {!election?.id
                      ? 'There is currently no active election in the system. Voter registration and Staff Voter Master Directory access remain closed until an election and schedule are created.'
                      : 'The voter registration schedule has not been configured yet. Voter registration and Staff Voter Master Directory access remain closed until an Administrator sets the registration dates.'}
                  </p>
                </div>
              );
            }
            if (regLifecycle.registrationState === 'upcoming') {
              return (
                <div className="space-y-2 max-w-lg mx-auto">
                  <h3 className="text-xl font-extrabold text-[#111111]">Registration Upcoming</h3>
                  <p className="text-xs text-[#111111]/75 leading-relaxed">
                    Voter registration opens on{' '}
                    <strong className="text-[#111111] font-bold">
                      {formatWat12hDateTime(election.voterRegistrationStartDate)}
                    </strong>
                    . Staff Voter Master Directory access unlocks once the registration period begins.
                  </p>
                </div>
              );
            }
            return (
              <div className="space-y-2 max-w-lg mx-auto">
                <h3 className="text-xl font-extrabold text-[#111111]">Voter Master Directory Access Locked</h3>
                <p className="text-xs text-[#111111]/75 leading-relaxed">
                  The voter registration window closed on{' '}
                  <strong className="text-[#111111] font-bold">
                    {election.voterRegistrationEndDate
                      ? formatWat12hDateTime(election.voterRegistrationEndDate)
                      : 'the scheduled deadline'}
                  </strong>
                  . In accordance with electoral rules, Staff access to the Voter Master Directory is closed after the registration date has passed.
                </p>
              </div>
            );
          })()}
        </div>
      ) : (
        <VoterMasterDirectory userRole="staff" />
      )}

      {/* Biometric Voter Registration Modal */}
      {showRegisterModal && (
        <VoterRegistrationModal
          onClose={() => setShowRegisterModal(false)}
          onRegisteredSuccess={(voter, pin) => {
            setActivePinSlip({ voter, plainPin: pin });
          }}
        />
      )}

      {/* Active PIN Slip Card Modal */}
      {activePinSlip && (
        <PinSlipCard
          voter={activePinSlip.voter}
          plainPin={activePinSlip.plainPin}
          onClose={() => setActivePinSlip(null)}
        />
      )}

      {/* PIN Regeneration Confirmation Modal */}
      {regenTargetVoter && (
        <AdminModalFrame
          onClose={() => setRegenTargetVoter(null)}
          title="Regenerate G-VOX Voting Access Code"
          subtitle={`${regenTargetVoter.name || 'Voter'} (${regenTargetVoter.voterId})`}
          icon={<KeyRound className="w-5 h-5" />}
          defaultSize="md"
          footer={
            <div className="w-full flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegenTargetVoter(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmRegeneratePin()}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold"
              >
                Confirm Regenerate
              </button>
            </div>
          }
        >
          <p className="text-xs text-[#111111]/80 leading-relaxed">
            A new confidential G-VOX Voting Access Code (e.g. GVOX-K7M9-XP4Q) will be generated and queued for the Administrator to dispatch via the Voter Credentials &amp; SMS Centre.
          </p>
        </AdminModalFrame>
      )}
    </div>
  );
};
