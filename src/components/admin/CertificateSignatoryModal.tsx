import React, { useState } from 'react';
import { CandidateWinnerData } from './WinnerCertificateModal';
import { Award, ArrowRight, ShieldCheck, UserCheck } from 'lucide-react';
import { AdminModalFrame } from './AdminModalFrame';

interface CertificateSignatoryModalProps {
  winner: CandidateWinnerData;
  initialChiefReturningOfficer?: string;
  onProceed: (chiefReturningOfficer: string) => void;
  onClose: () => void;
}

export const CertificateSignatoryModal: React.FC<CertificateSignatoryModalProps> = ({
  winner,
  initialChiefReturningOfficer = 'Dr. Arthur Pendelton',
  onProceed,
  onClose,
}) => {
  const [chiefReturningOfficer, setChiefReturningOfficer] = useState(
    initialChiefReturningOfficer || 'Dr. Arthur Pendelton'
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalChief = chiefReturningOfficer.trim() || 'Dr. Arthur Pendelton';
    onProceed(finalChief);
  };

  return (
    <AdminModalFrame
      id="certificate-signatory-modal-overlay"
      onClose={onClose}
      zIndexClass="z-[60]"
      title="Certificate Electoral Chairman"
      subtitle={`${winner.candidateName} · ${winner.positionTitle}`}
      icon={<Award className="w-5 h-5" />}
      headerTone="orange"
      defaultSize="lg"
      customBodyLayout
    >
      <form
        id="certificate-signatory-modal-content"
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          <div className="p-3.5 bg-[#FFF1E6]/60 border border-[#F36B14]/20 rounded-xl space-y-1">
            <div className="flex items-center gap-2 text-xs font-black text-[#111111]">
              <ShieldCheck className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>Official Return Certificate Issuance</span>
            </div>
            <p className="text-xs text-[#111111]/80 leading-relaxed">
              Enter the Electoral Chairman who will authenticate and certify this official Certificate of Return for <strong className="text-[#111111]">{winner.candidateName}</strong>.
            </p>
          </div>

          <div className="space-y-4">
            {/* Field C: ENTER ELECTORAL CHAIRMAN */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="electoral-chairman-field-c"
                  className="text-xs font-black text-[#111111] uppercase tracking-wider flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#F36B14]" />
                  <span>ENTER ELECTORAL CHAIRMAN</span>
                </label>
                <span className="text-[10px] font-mono text-[#C2510A] italic font-semibold">
                  Field C
                </span>
              </div>
              <input
                id="electoral-chairman-field-c"
                type="text"
                value={chiefReturningOfficer}
                onChange={(e) => setChiefReturningOfficer(e.target.value)}
                placeholder="ENTER ELECTORAL CHAIRMAN"
                required
                autoFocus
                className="w-full px-4 py-2.5 bg-white border border-[#F36B14]/25 rounded-xl text-xs sm:text-sm font-semibold text-[#111111] placeholder:text-[#111111]/40 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 transition"
              />
              <p className="text-[11px] text-[#111111]/75 font-medium flex items-center gap-1.5">
                <span className="font-bold text-[#F36B14]">•</span>
                <span>Replaces the default signatory <strong className="text-[#111111]">"Dr. Arthur Pendelton"</strong> on the generated certificate.</span>
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-[#F36B14]/15 bg-[#FFFBF7] flex items-center justify-end gap-2.5 flex-wrap">
          <button
            id="cancel-cert-signatory-btn"
            type="button"
            onClick={onClose}
            className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2.5 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            id="proceed-cert-generate-btn"
            type="submit"
            className="admin-cmd-btn admin-cmd-btn-primary px-5 py-2.5 text-xs font-extrabold gap-2"
          >
            <Award className="w-4 h-4 text-white shrink-0" />
            <span>Generate Certificate</span>
            <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
          </button>
        </div>
      </form>
    </AdminModalFrame>
  );
};
