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
  MessageSquare,
  LayoutDashboard,
  ListFilter,
  Users,
} from 'lucide-react';
import { Voter } from '../../types';
import { PinSlipCard } from './PinSlipCard';
import { VoterRegistrationModal } from '../voter/VoterRegistrationModal';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';

export const StaffDashboard: React.FC = () => {
  const { voters, registerVoter, regenerateVoterPin, authSession, isVoterRegistrationOpen, isWorkClosed, election } = useVoting();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'voted' | 'unvoted'>('all');

  // New Voter Modal State
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [voterName, setVoterName] = useState('');
  const [voterEmail, setVoterEmail] = useState('');
  const [voterPhone, setVoterPhone] = useState('');
  const [voterDept, setVoterDept] = useState('');

  // PIN Slip Modal State
  const [activePinSlip, setActivePinSlip] = useState<{ voter: Voter; plainPin: string } | null>(null);

  useEffect(() => {
    const handleOpenRegister = () => {
      if (isWorkClosed) return;
      if (!isVoterRegistrationOpen) {
        return;
      }
      setShowRegisterModal(true);
    };
    window.addEventListener('gvox-open-staff-register', handleOpenRegister);
    return () => window.removeEventListener('gvox-open-staff-register', handleOpenRegister);
  }, [isWorkClosed, isVoterRegistrationOpen]);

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
              The Election Administrator has activated the <strong className="text-white underline">Work Close</strong> master power switch for {election.organization}. All staff activities, voter registrations, PIN issuances, and Master Directory views are locked until work is resumed by the Administrator.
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
      alert('Please enter a valid 11-digit Nigerian mobile phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    try {
      const formattedPhone = voterPhone.trim() ? formatNigerianPhone(voterPhone) : 'N/A';
      const result = await registerVoter({
        name: voterName,
        email: voterEmail,
        phone: formattedPhone,
        department: voterDept.trim() || 'General',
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
      alert(err.message || 'Failed to register voter.');
    }
  };

  const handleRegenerate = async (voter: Voter) => {
    if (voter?.hasVoted) {
      alert('Cannot regenerate PIN for voters who have already cast their ballot.');
      return;
    }

    if (window.confirm(`Regenerate 6-digit secure PIN for ${voter?.name || 'Voter'} (${voter?.voterId || ''})?`)) {
      try {
        const newPin = await regenerateVoterPin(voter?.voterId || voter?.id || '');
        setActivePinSlip({
          voter: { ...voter, pin: newPin },
          plainPin: newPin,
        });
      } catch {
        // Error feedback is already displayed via global CRUD notification
      }
    }
  };

  const handleSendWhatsAppPin = (voter: Voter) => {
    const cleanPhone = (voter?.phone || '').replace(/[^0-9]/g, '');
    const message = `Hello ${voter?.name || 'Voter'},\n\nYour official voter registration details for ${election.title} (${election.organization}):\n\nFull Name: ${voter?.name || 'N/A'}\nOfficial Voter ID: ${voter?.voterId || ''}\nCONFIDENTIAL VOTING PIN: ${voter?.pin || ''}\n\nKeep this 6-digit PIN secret. It is required to authenticate your secret ballot.\n\nCast your vote online at:\n${window.location.origin}`;
    
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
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
              <span className="px-3 py-1 rounded-lg bg-white text-[#C2510A] font-bold text-[11px] uppercase tracking-wider shadow-xs">
                G-VOX Staff Registration Desk
              </span>
              <span className="text-xs text-white font-semibold font-mono bg-white/15 px-3 py-1 rounded-lg border border-white/25 truncate max-w-[220px] sm:max-w-none">
                Officer: {staffUser?.name || 'Authorized Staff'}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Voter Management & PIN Issuance
            </h1>
            <p className="text-xs sm:text-sm text-white/90 font-medium max-w-2xl leading-relaxed hidden sm:block">
              Register voters, generate encrypted PIN credentials, print PIN slip cards, and audit voting participation.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!isVoterRegistrationOpen) {
                  alert('Voter registration is currently closed according to the election schedule.');
                  return;
                }
                setShowRegisterModal(true);
              }}
              className={`w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-xl font-bold text-xs shadow-md flex items-center justify-center gap-2 transition ${
                isVoterRegistrationOpen
                  ? 'bg-white hover:bg-[#FFF1E6] text-[#C2510A] cursor-pointer'
                  : 'bg-white/20 text-white/75 cursor-not-allowed border border-white/25'
              }`}
            >
              <UserPlus className="w-4 h-4 text-[#F36B14]" />
              <span>{isVoterRegistrationOpen ? 'Register New Voter' : 'Registration Closed'}</span>
            </button>

            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg text-center border ${
                isVoterRegistrationOpen
                  ? 'bg-white/15 text-white border-white/25'
                  : 'bg-[#111111]/60 text-white/90 border-white/20'
              }`}
            >
              {isVoterRegistrationOpen ? 'Registration Window Open' : 'Registration Window Closed'}
            </span>
          </div>
        </div>
      </div>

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
          <div className="space-y-2 max-w-lg mx-auto">
            <h3 className="text-xl font-extrabold text-[#111111]">Voter Master Directory Access Locked</h3>
            <p className="text-xs text-[#111111]/75 leading-relaxed">
              The voter registration window closed on{' '}
              <strong className="text-[#111111] font-bold">
                {election.voterRegistrationEndDate
                  ? new Date(election.voterRegistrationEndDate).toLocaleString()
                  : 'the scheduled deadline'}
              </strong>
              . In accordance with electoral rules, Staff access to the Voter Master Directory is closed after the registration date has passed.
            </p>
          </div>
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
    </div>
  );
};
