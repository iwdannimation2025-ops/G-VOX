import React, { useState } from 'react';
import { useVoting } from '../../context/VotingContext';
import { formatNigerianPhone, isValidNigerianPhone } from '../../utils/phoneUtils';
import {
  X,
  UserPlus,
  Mail,
  User,
  Lock,
  Phone,
  Building2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface AdminSignupModalProps {
  onClose: () => void;
  onSuccess: () => void;
  onSwitchToLogin?: () => void;
}

export const AdminSignupModal: React.FC<AdminSignupModalProps> = ({
  onClose,
  onSuccess,
  onSwitchToLogin,
}) => {
  const { registerAdmin, loginAdmin, admins, staffList } = useVoting();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [role, setRole] = useState<'admin' | 'super_admin'>('admin');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();
  const isDuplicateAdminEmail = Boolean(
    cleanEmail && admins.some((a) => a.email && a.email.trim().toLowerCase() === cleanEmail)
  );
  const isDuplicateStaffEmail = Boolean(
    cleanEmail && staffList.some((s) => s.email && s.email.trim().toLowerCase() === cleanEmail)
  );
  const isEmailError =
    Boolean(errorMsg && (errorMsg.toLowerCase().includes('email') || errorMsg.toLowerCase().includes('already'))) ||
    isDuplicateAdminEmail ||
    isDuplicateStaffEmail;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!name.trim()) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    const existingInAdmin = admins.some((a) => a.email && a.email.trim().toLowerCase() === cleanEmail);
    if (existingInAdmin) {
      setErrorMsg('This email address is already registered to an administrator account.');
      return;
    }

    const existingInStaff = staffList.some((s) => s.email && s.email.trim().toLowerCase() === cleanEmail);
    if (existingInStaff) {
      setErrorMsg('This email address is already in use within the system and cannot be registered again.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (phone.trim() && !isValidNigerianPhone(phone)) {
      setErrorMsg('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678 or +2348012345678).');
      return;
    }

    const formattedPhone = phone.trim() ? formatNigerianPhone(phone) : 'N/A';

    try {
      const newAdmin = await registerAdmin({
        name: name.trim(),
        email: email.trim(),
        username: username.trim() || email.trim().split('@')[0],
        password: password,
        phone: formattedPhone,
        department: department.trim() || 'Electoral Commission',
        role,
      });

      await loginAdmin(newAdmin.email, password);

      setSuccessMsg(`Account created successfully. Logging in as ${newAdmin.name}...`);

      setTimeout(() => {
        onSuccess();
        onClose();
      }, 750);
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred during administrator registration.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#111111]/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div
        data-signup-form="true"
        data-auth-form="true"
        className="bg-white border border-[#F36B14]/25 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-8 text-[#111111]"
      >
        {/* Header */}
        <div className="bg-[#F36B14] px-6 py-5 border-b border-[#D95A0B] relative text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-4 right-4 text-white hover:bg-white/15 p-1.5 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 pr-10">
            <div className="w-10 h-10 rounded-xl bg-white text-[#F36B14] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white tracking-tight flex items-center gap-2 flex-wrap">
                <span>G-VOX Administrator Registration</span>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-md bg-white text-[#F36B14] font-bold">
                  New Admin
                </span>
              </h3>
              <p className="text-xs text-white/90">Register new electoral commissioner credentials</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-6">
          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-[#FFF1E6] border border-[#F36B14] text-[#111111] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 rounded-xl bg-[#FFF1E6] border border-[#F36B14]/45 text-[#111111] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    placeholder="Enter your Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider flex items-center justify-between">
                  <span>Email Address *</span>
                  {isDuplicateAdminEmail && (
                    <span className="text-[10px] text-[#C2510A] font-bold">Admin Email Exists</span>
                  )}
                  {isDuplicateStaffEmail && (
                    <span className="text-[10px] text-[#C2510A] font-bold">Staff Email Exists</span>
                  )}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="email"
                    required
                    autoComplete="off"
                    placeholder="Enter your Email Address"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    className={`w-full rounded-xl pl-9 pr-3 py-2.5 text-sm placeholder:text-[#111111]/45 focus:outline-none transition-colors ${
                      isEmailError
                        ? 'border-2 border-[#F36B14] bg-[#FFF1E6] text-[#111111] font-medium'
                        : 'bg-white border border-[#F36B14]/30 text-[#111111] focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] flex items-center justify-between uppercase tracking-wider">
                  <span>Username</span>
                  <span className="text-[10px] text-[#111111]/60 font-semibold">Optional</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="text"
                    name="username"
                    data-keep-case="true"
                    autoComplete="off"
                    placeholder="Enter your Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider">Department / Unit</label>
                <div className="relative">
                  <Building2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder="Enter your Department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] flex items-center justify-between uppercase tracking-wider">
                  <span>Phone Number</span>
                  <span className="text-[10px] text-[#111111]/60 font-semibold">+234</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="tel"
                    name="phone"
                    data-phone-input="true"
                    data-keep-case="true"
                    autoComplete="off"
                    placeholder="Enter your Phone Number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onBlur={() => {
                      if (phone.trim()) {
                        setPhone(formatNigerianPhone(phone));
                      }
                    }}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider">Administrative Level</label>
                <div className="relative">
                  <ShieldAlert className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'admin' | 'super_admin')}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20 cursor-pointer font-medium"
                  >
                    <option value="admin">Electoral Officer (Admin)</option>
                    <option value="super_admin">Super Administrator</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider">Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Enter your Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#111111] uppercase tracking-wider">Confirm Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#F36B14]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Confirm your Password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-white border border-[#F36B14]/30 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:border-[#F36B14] focus:ring-2 focus:ring-[#F36B14]/20"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full mt-2 py-3 rounded-xl bg-[#F36B14] hover:bg-[#D95A0B] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-white" />
              <span>Complete Admin Signup &amp; Enter Panel</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>

            {onSwitchToLogin && (
              <div className="pt-3 border-t border-[#F36B14]/15 text-center">
                <p className="text-xs text-[#111111]/80">
                  Already registered as an administrator?{' '}
                  <button
                    type="button"
                    onClick={onSwitchToLogin}
                    className="text-[#C2510A] hover:text-[#F36B14] hover:underline font-bold cursor-pointer"
                  >
                    Login to Admin Portal
                  </button>
                </p>
              </div>
            )}
          </form>
        </div>

        <div className="bg-[#FFF1E6] px-6 py-3 border-t border-[#F36B14]/20 flex items-center justify-center gap-2 text-[11px] text-[#111111] font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
          <span>Admin account privileges are logged and monitored in the system audit trail.</span>
        </div>
      </div>
    </div>
  );
};
