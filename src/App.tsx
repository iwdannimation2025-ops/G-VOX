import React, { useState, useEffect } from 'react';
import { VotingProvider, useVoting } from './context/VotingContext';
import { Header, AppView } from './components/common/Header';
import { Footer } from './components/common/Footer';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { OverviewDashboard } from './components/dashboard/OverviewDashboard';
import { VoterPortal } from './components/voter/VoterPortal';
import { StaffDashboard } from './components/staff/StaffDashboard';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { LiveResultsDashboard } from './components/results/LiveResultsDashboard';
import { LoginModal } from './components/auth/LoginModal';
import { CastVoteModal } from './components/auth/CastVoteModal';
import { MobilePhoneCameraUploader } from './components/camera/MobilePhoneCameraUploader';
import { TeamLeadPortal } from './components/delegate/TeamLeadPortal';
import { DelegateSelfRegistrationPage } from './components/delegate/DelegateSelfRegistrationPage';
import { PublicCertificateVerificationPage } from './components/results/PublicCertificateVerificationPage';
import { AlertCircle, CheckCircle2, Database, Info, RefreshCw, X } from 'lucide-react';

function MainAppContent() {
  const [phoneCaptureSession, setPhoneCaptureSession] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('phoneCaptureSession');
    }
    return null;
  });

  const [initialDelegateCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (params.get('code') || '').trim().toUpperCase();
    }
    return '';
  });

  const [initialVerifyCertId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return (params.get('verify-cert') || params.get('verifyCert') || '').trim().toUpperCase();
    }
    return '';
  });

  const [currentView, setCurrentView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('verify-cert') || params.get('verifyCert')) {
        return 'verify_certificate';
      }
      if (params.get('delegateRegister') === '1' || params.get('code')) {
        return 'delegate_register';
      }
      if (params.get('teamLeadPortal') === '1') {
        return 'team_lead_portal';
      }
    }
    return 'dashboard';
  });
  const [showCastVoteModal, setShowCastVoteModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const openSecureAccessModal = () => {
    setShowLoginModal(true);
  };

  const {
    authSession,
    syncStatus,
    syncMessage,
    fetchFreshData,
    crudFeedback,
    clearCrudFeedback,
  } = useVoting();
  const [showSyncBanner, setShowSyncBanner] = useState(false);

  const handleOpenCastVote = () => {
    if (authSession.role === 'voter') {
      setCurrentView('voter');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setShowCastVoteModal(true);
  };

  // If opening via phone camera pairing link, render dedicated mobile camera capture screen
  if (phoneCaptureSession) {
    return (
      <MobilePhoneCameraUploader
        sessionId={phoneCaptureSession}
        onDone={() => {
          setPhoneCaptureSession(null);
          window.history.replaceState({}, '', window.location.pathname);
        }}
      />
    );
  }

  useEffect(() => {
    if (syncStatus === 'error') {
      setShowSyncBanner(true);
    } else {
      setShowSyncBanner(false);
    }
  }, [syncStatus, syncMessage]);

  // Enforce session access: if user is logged out or session is closed, route away from privileged portals
  useEffect(() => {
    if (currentView === 'admin' && authSession.role !== 'admin') {
      setCurrentView('dashboard');
    } else if (currentView === 'staff' && authSession.role !== 'staff') {
      setCurrentView('dashboard');
    } else if (currentView === 'voter' && authSession.role !== 'voter') {
      setCurrentView('dashboard');
    }
  }, [currentView, authSession.role]);

  const handleLoginSuccess = (role: 'admin' | 'staff') => {
    setShowLoginModal(false);
    if (role === 'staff') setCurrentView('staff');
    else if (role === 'admin') setCurrentView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen crystal-bg text-[#111111] flex flex-col font-sans selection:bg-[#F36B14] selection:text-white relative">
      {/* Global Header (hidden inside full-viewport Admin Command Centre) */}
      {currentView !== 'admin' && (
        <Header
          currentView={currentView}
          setCurrentView={setCurrentView}
          onOpenCastVote={handleOpenCastVote}
          onOpenLogin={openSecureAccessModal}
        />
      )}

      {/* Main App Canvas */}
      <main
        className={
          currentView === 'dashboard' || currentView === 'results' || currentView === 'voter'
            ? 'flex-1 w-full'
            : currentView === 'admin'
            ? 'flex-1 w-full bg-[#F5F7FC] min-h-screen'
            : 'flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl'
        }
      >
        <div
          className="w-full"
        >
        {currentView === 'dashboard' && (
          <OverviewDashboard
            onNavigate={(view) => setCurrentView(view)}
            onOpenCastVote={handleOpenCastVote}
          />
        )}

        {currentView === 'voter' && authSession.role === 'voter' && (
          <VoterPortal
            onViewResults={() => setCurrentView('results')}
            onNavigateHome={() => setCurrentView('dashboard')}
          />
        )}

        {currentView === 'staff' && <StaffDashboard />}

        {currentView === 'admin' && (
          <AdminDashboard
            onViewResults={() => setCurrentView('results')}
            onNavigate={(view) => setCurrentView(view)}
          />
        )}

        {currentView === 'results' && (
          <LiveResultsDashboard
            onNavigate={(view) => setCurrentView(view)}
            onOpenCastVote={handleOpenCastVote}
          />
        )}

        {currentView === 'team_lead_portal' && (
          <TeamLeadPortal
            onNavigateHome={() => setCurrentView('dashboard')}
            onOpenSelfRegister={() => setCurrentView('delegate_register')}
          />
        )}

        {currentView === 'delegate_register' && (
          <DelegateSelfRegistrationPage
            initialCode={initialDelegateCode}
            onNavigateHome={() => setCurrentView('dashboard')}
            onOpenTeamLeadPortal={() => setCurrentView('team_lead_portal')}
            onOpenCastVote={handleOpenCastVote}
          />
        )}

        {currentView === 'verify_certificate' && (
          <PublicCertificateVerificationPage
            initialCertId={initialVerifyCertId}
            onNavigateHome={() => {
              window.history.replaceState({}, '', window.location.pathname);
              setCurrentView('dashboard');
            }}
          />
        )}
        </div>
      </main>

      {/* Universal CRUD Action Feedback Toast */}
      {crudFeedback && (
        <div className="pointer-events-none fixed bottom-20 md:bottom-6 right-3 md:right-6 left-3 md:left-auto z-[9999] flex justify-end">
          <div
            key={crudFeedback.id}
            role={crudFeedback.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-2xl border text-xs sm:text-sm font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 max-w-md w-full md:w-auto ${
              crudFeedback.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-400/40 shadow-emerald-950/20'
                : crudFeedback.type === 'error'
                ? 'bg-red-600 text-white border-red-400/40 shadow-red-950/20'
                : 'bg-[#111111] text-white border-white/15 shadow-black/25'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {crudFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-white flex-shrink-0" />
              ) : crudFeedback.type === 'error' ? (
                <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-white flex-shrink-0" />
              ) : (
                <Info className="w-4 h-4 sm:w-5 sm:h-5 text-[#F36B14] flex-shrink-0" />
              )}
              <span className="leading-snug break-words">{crudFeedback.message}</span>
            </div>

            <button
              type="button"
              onClick={clearCrudFeedback}
              className="ml-1 p-1 text-white/80 hover:text-white rounded-md transition cursor-pointer flex-shrink-0"
              aria-label="Dismiss notification"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Database Connection Error Recovery Toast */}
      {showSyncBanner && !crudFeedback && (
        <div className="fixed bottom-20 md:bottom-6 right-3 md:right-6 left-3 md:left-auto z-[9998] animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs sm:text-sm font-semibold transition-all bg-[#F36B14] text-white border-[#FFFFFF]/30 shadow-[#F36B14]/25"
          >
            {syncStatus === 'loading' ? (
              <RefreshCw className="w-4 h-4 text-white animate-spin flex-shrink-0" />
            ) : (
              <Database className="w-4 h-4 text-white flex-shrink-0" />
            )}

            <span>{syncMessage}</span>

            {syncStatus === 'error' && (
              <button
                onClick={() => fetchFreshData(false)}
                className="ml-2 px-2.5 py-1 rounded-lg bg-white hover:bg-[#FFF1E6] text-[#F36B14] text-xs font-bold transition cursor-pointer shadow-xs"
              >
                Retry
              </button>
            )}

            <button
              onClick={() => setShowSyncBanner(false)}
              className="ml-1 p-1 text-white/85 hover:text-white rounded-md transition cursor-pointer"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Shared Cast Your Vote Authentication Modal */}
      <CastVoteModal
        isOpen={showCastVoteModal}
        onClose={() => setShowCastVoteModal(false)}
        onSuccess={() => {
          setShowCastVoteModal(false);
          setCurrentView('voter');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Unified Personnel Secure System Access Modal */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSuccess={handleLoginSuccess}
      />

      {/* Mobile App Bottom Navigation */}
      {currentView !== 'admin' && (
        <MobileBottomNav
          currentView={currentView}
          setCurrentView={setCurrentView}
          onOpenCastVote={handleOpenCastVote}
          onOpenLogin={openSecureAccessModal}
        />
      )}

      {/* Global Footer */}
      {currentView !== 'admin' && (
        <Footer
          onNavigate={(view) => setCurrentView(view)}
          onOpenCastVote={handleOpenCastVote}
          onOpenLogin={openSecureAccessModal}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <VotingProvider>
      <MainAppContent />
    </VotingProvider>
  );
}
