import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useVoting } from '../../context/VotingContext';
import { HeroBanner } from '../../types';
import { HeroBannerStage, BannerCtaButton } from '../common/HeroBannerStage';
import { AdminModalFrame } from './AdminModalFrame';
import {
  optimizeBannerImageFile,
  isValidBannerDestination,
} from '../../utils/bannerImageOptimizer';
import {
  formatWatDateTime,
  getBannerScheduleState,
  utcIsoToWatInput,
  watInputToUtcIso,
} from '../../utils/watTime';

interface BannerFormState {
  id: string | null;
  title: string;
  description: string;
  imageUrl: string;
  imageMimeType: string;
  imageSizeBytes: number;
  buttonLabel: string;
  buttonDestination: string;
  destinationPreset: 'none' | 'cast-vote' | 'how-it-works' | 'results' | 'dashboard' | 'custom';
  displayDurationSeconds: number;
  displayOrder: number;
  isActive: boolean;
  startAtWat: string;
  expiresAtWat: string;
  overlayStrength: 'soft' | 'medium' | 'rich';
}

const PRESET_BACKGROUNDS = [
  {
    label: 'G-VOX Civic Hall',
    url: '/banners/gvox-civic-hall.jpg',
    mime: 'image/jpeg',
  },
  {
    label: 'Broadcast Stage',
    url: '/banners/gvox-broadcast-stage.jpg',
    mime: 'image/jpeg',
  },
  {
    label: 'Voter Kiosks',
    url: '/banners/gvox-voter-kiosk.jpg',
    mime: 'image/jpeg',
  },
];

function inferDestinationPreset(dest?: string): BannerFormState['destinationPreset'] {
  const clean = (dest || '').trim();
  if (!clean) return 'none';
  if (clean === 'cast-vote' || clean === 'how-it-works' || clean === 'results' || clean === 'dashboard') {
    return clean;
  }
  return 'custom';
}

function createEmptyFormState(nextOrder: number): BannerFormState {
  return {
    id: null,
    title: '',
    description: '',
    imageUrl: '',
    imageMimeType: 'image/webp',
    imageSizeBytes: 0,
    buttonLabel: '',
    buttonDestination: '',
    destinationPreset: 'none',
    displayDurationSeconds: 6,
    displayOrder: nextOrder,
    isActive: true,
    startAtWat: '',
    expiresAtWat: '',
    overlayStrength: 'medium',
  };
}

export const HeroBannerManager: React.FC = () => {
  const {
    election,
    allHeroBanners,
    activeHeroBanners,
    uploadHeroBannerImage,
    createHeroBanner,
    updateHeroBanner,
    reorderHeroBanners,
    toggleHeroBannerStatus,
    deleteHeroBanner,
    refreshHeroBanners,
  } = useVoting();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<BannerFormState>(() =>
    createEmptyFormState(allHeroBanners.length)
  );
  const [imageMetaInfo, setImageMetaInfo] = useState<string>('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Live Preview Controls
  const [previewTarget, setPreviewTarget] = useState<'home' | 'results'>('home');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewBannerOverrideId, setPreviewBannerOverrideId] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<HeroBanner | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const sortedBanners = useMemo(
    () =>
      [...allHeroBanners].sort(
        (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
      ),
    [allHeroBanners]
  );

  // Build preview banner object combining current draft when user uploads/edits or clicks Preview
  const previewDraftBanner: HeroBanner | null = useMemo(() => {
    if (!form.imageUrl && !form.title && !form.description) {
      if (previewBannerOverrideId) {
        return sortedBanners.find((b) => b.id === previewBannerOverrideId) || null;
      }
      return null;
    }

    return {
      id: form.id || 'draft-preview',
      title: form.title,
      description: form.description,
      imageUrl: form.imageUrl || '/banners/gvox-civic-hall.jpg',
      buttonLabel: form.buttonLabel,
      buttonDestination: form.buttonDestination,
      displayDurationSeconds: form.displayDurationSeconds || 6,
      displayOrder: form.displayOrder ?? 0,
      isActive: form.isActive,
      overlayStrength: form.overlayStrength,
      startAt: watInputToUtcIso(form.startAtWat),
      expiresAt: watInputToUtcIso(form.expiresAtWat),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [form, previewBannerOverrideId, sortedBanners]);

  const previewBannerList: HeroBanner[] = useMemo(() => {
    if (previewDraftBanner) {
      return [previewDraftBanner];
    }
    if (activeHeroBanners.length > 0) {
      return activeHeroBanners;
    }
    return sortedBanners.slice(0, 1);
  }, [previewDraftBanner, activeHeroBanners, sortedBanners]);

  const handleSelectEditBanner = (banner: HeroBanner) => {
    const destPreset = inferDestinationPreset(banner.buttonDestination);
    setForm({
      id: banner.id,
      title: banner.title || '',
      description: banner.description || '',
      imageUrl: banner.imageUrl || '',
      imageMimeType: banner.imageMimeType || 'image/jpeg',
      imageSizeBytes: banner.imageSizeBytes || 0,
      buttonLabel: banner.buttonLabel || '',
      buttonDestination: banner.buttonDestination || '',
      destinationPreset: destPreset,
      displayDurationSeconds: banner.displayDurationSeconds || 6,
      displayOrder: banner.displayOrder ?? 0,
      isActive: Boolean(banner.isActive),
      startAtWat: utcIsoToWatInput(banner.startAt),
      expiresAtWat: utcIsoToWatInput(banner.expiresAt),
      overlayStrength: banner.overlayStrength || 'medium',
    });
    setImageMetaInfo(
      banner.imageSizeBytes
        ? `${Math.round(banner.imageSizeBytes / 1024)} KB · Ready`
        : 'Current active image loaded'
    );
    setPreviewBannerOverrideId(banner.id);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetForm = () => {
    setForm(createEmptyFormState(sortedBanners.length));
    setImageMetaInfo('');
    setPreviewBannerOverrideId(null);
    setFeedback(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFeedback(null);
    setIsUploadingImage(true);

    try {
      const optimized = await optimizeBannerImageFile(file);
      const uploadRes = await uploadHeroBannerImage(optimized.dataUrl, optimized.mimeType);

      if (!uploadRes.success || !uploadRes.imageUrl) {
        setFeedback({
          type: 'error',
          message: uploadRes.message || 'Unable to upload banner image.',
        });
        return;
      }

      setForm((prev) => ({
        ...prev,
        imageUrl: uploadRes.imageUrl!,
        imageMimeType: uploadRes.mimeType || optimized.mimeType,
        imageSizeBytes: uploadRes.sizeBytes || optimized.sizeBytes,
      }));
      setImageMetaInfo(
        `${optimized.width}×${optimized.height}px · ${Math.round(
          (uploadRes.sizeBytes || optimized.sizeBytes) / 1024
        )} KB (${optimized.mimeType.replace('image/', '').toUpperCase()})`
      );
      setFeedback({
        type: 'success',
        message: 'Banner image uploaded and optimized cleanly. Preview updated below.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to process selected image.',
      });
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmitBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!form.imageUrl.trim()) {
      setFeedback({
        type: 'error',
        message: 'Please upload a banner image (or pick a preset background) before saving.',
      });
      return;
    }

    if (form.buttonLabel.trim() && !form.buttonDestination.trim()) {
      setFeedback({
        type: 'error',
        message: 'Please choose a destination link or action when providing a CTA button label.',
      });
      return;
    }

    if (form.buttonDestination.trim() && !isValidBannerDestination(form.buttonDestination)) {
      setFeedback({
        type: 'error',
        message: 'Destination URL must be a valid app action or https:// link.',
      });
      return;
    }

    const startIso = watInputToUtcIso(form.startAtWat);
    const expiresIso = watInputToUtcIso(form.expiresAtWat);
    if (startIso && expiresIso && new Date(expiresIso).getTime() <= new Date(startIso).getTime()) {
      setFeedback({
        type: 'error',
        message: 'Expiration date & time (WAT) must be later than the start date & time.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload: Partial<HeroBanner> = {
        title: form.title.trim(),
        description: form.description.trim(),
        imageUrl: form.imageUrl.trim(),
        imageMimeType: form.imageMimeType,
        imageSizeBytes: form.imageSizeBytes || undefined,
        buttonLabel: form.buttonLabel.trim(),
        buttonDestination: form.buttonDestination.trim(),
        displayDurationSeconds: Math.min(60, Math.max(3, Number(form.displayDurationSeconds) || 6)),
        displayOrder: Math.max(0, Number(form.displayOrder) || 0),
        isActive: form.isActive,
        startAt: startIso,
        expiresAt: expiresIso,
        overlayStrength: form.overlayStrength,
      };

      const res = form.id
        ? await updateHeroBanner(form.id, payload)
        : await createHeroBanner(payload);

      if (!res.success) {
        setFeedback({
          type: 'error',
          message: res.message || 'Could not save hero banner.',
        });
        return;
      }

      const actionWord = form.id ? 'updated' : 'published';
      handleResetForm();
      setFeedback({
        type: 'success',
        message: `Hero banner ${actionWord} successfully. Homepage and Live Results Hero sections are synchronized.`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedBanners.length) return;

    setIsReordering(true);
    setFeedback(null);
    try {
      const nextList = [...sortedBanners];
      const [moved] = nextList.splice(index, 1);
      nextList.splice(targetIdx, 0, moved);
      const res = await reorderHeroBanners(nextList.map((b) => b.id));
      if (!res.success) {
        setFeedback({ type: 'error', message: res.message || 'Failed to reorder banners.' });
      }
    } finally {
      setIsReordering(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await deleteHeroBanner(deleteTarget.id);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.message || 'Failed to delete banner.' });
      } else {
        if (form.id === deleteTarget.id) {
          handleResetForm();
        }
        setFeedback({
          type: 'success',
          message: `Hero banner "${deleteTarget.title || deleteTarget.id}" deleted.`,
        });
      }
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const liveCount = activeHeroBanners.length;

  return (
    <div className="space-y-6">
      {/* Feedback Notice */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-[#FFF1E6] border-[#F36B14]/35 text-[#111111]'
              : 'bg-[#F36B14]/10 border-[#F36B14] text-[#C2510A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#F36B14] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#F36B14] shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="admin-cmd-btn admin-cmd-btn-icon !min-w-[28px] !min-h-[28px] p-1 text-[#111111]"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Two-Column Workspace: Editor Form + Live Responsive Dual-Hero Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Upload / Edit Form */}
        <form
          onSubmit={handleSubmitBanner}
          className="xl:col-span-6 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_6px_24px_-8px_rgba(243,107,20,0.12)] space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#F36B14] text-white flex items-center justify-center shrink-0">
                {form.id ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#111111]">
                  {form.id ? 'Edit Existing Hero Banner' : 'Upload New Hero Banner'}
                </h2>
                <p className="text-[11px] text-[#111111]/75">
                  Shared directly across Homepage Hero &amp; Live Results Hero
                </p>
              </div>
            </div>

            {form.id && (
              <button
                type="button"
                onClick={handleResetForm}
                className="admin-cmd-btn admin-cmd-btn-surface px-3 py-1.5 text-xs font-bold"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* 1. Image Uploader & Preset Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                Banner Background Image (Recommended 16:9 Landscape)
              </label>
              {imageMetaInfo && (
                <span className="text-[11px] font-mono font-bold text-[#C2510A]">
                  {imageMetaInfo}
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="rounded-xl border-2 border-dashed border-[#F36B14]/35 bg-[#FFF1E6]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-24 h-14 rounded-lg overflow-hidden bg-[#111111] border border-[#F36B14]/25 shrink-0 flex items-center justify-center">
                  {form.imageUrl ? (
                    <img
                      src={form.imageUrl}
                      alt="Selected banner"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-[#FFF1E6]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#111111] truncate">
                    {form.imageUrl ? 'Image ready for preview' : 'No banner image selected'}
                  </p>
                  <p className="text-[11px] text-[#111111]/75">
                    JPEG, PNG, or WebP · Automatically optimized for web delivery
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="admin-cmd-btn admin-cmd-btn-orange px-4 py-2 text-xs font-bold text-white gap-2 shrink-0"
              >
                {isUploadingImage ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isUploadingImage
                    ? 'Optimizing...'
                    : form.imageUrl
                    ? 'Replace Image'
                    : 'Upload Image'}
                </span>
              </button>
            </div>

            {/* Quick Institutional Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] font-bold text-[#111111]/70">Or select built-in:</span>
              {PRESET_BACKGROUNDS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      imageUrl: preset.url,
                      imageMimeType: preset.mime,
                      imageSizeBytes: 0,
                    }));
                    setImageMetaInfo('Official 16:9 G-VOX Photography');
                  }}
                  className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    form.imageUrl === preset.url
                      ? 'admin-cmd-btn-primary text-white'
                      : 'admin-cmd-btn-surface text-[#111111]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Optional Headline & Description */}
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#111111] flex items-center justify-between">
                <span>Banner Headline Title (Optional)</span>
                <span className="text-[10px] font-normal text-[#111111]/65">
                  Leave blank for visual-only slide
                </span>
              </label>
              <input
                type="text"
                maxLength={140}
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. Your Vote. Your Voice. Your Future."
                className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#111111]">
                Short Promotional Description (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={320}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Short campaign or election integrity message displayed cleanly in the hero..."
                className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3.5 py-2 text-xs text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>
          </div>

          {/* 3. Optional Button Label & Destination */}
          <div className="rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 p-4 space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A]">
              Optional Call-To-Action Button
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#111111]">Button Label (Optional)</label>
                <input
                  type="text"
                  maxLength={48}
                  value={form.buttonLabel}
                  onChange={(e) => setForm((prev) => ({ ...prev, buttonLabel: e.target.value }))}
                  placeholder="e.g. VIEW GUIDELINES"
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-semibold text-[#111111] focus:outline-none focus:border-[#F36B14]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[#111111]">Destination Action / Link</label>
                <select
                  value={form.destinationPreset}
                  onChange={(e) => {
                    const preset = e.target.value as BannerFormState['destinationPreset'];
                    setForm((prev) => ({
                      ...prev,
                      destinationPreset: preset,
                      buttonDestination:
                        preset === 'none'
                          ? ''
                          : preset === 'custom'
                          ? prev.buttonDestination.startsWith('http')
                            ? prev.buttonDestination
                            : 'https://'
                          : preset,
                    }));
                  }}
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-semibold text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer"
                >
                  <option value="none">None (No CTA Button)</option>
                  <option value="cast-vote">Cast Your Vote Modal</option>
                  <option value="how-it-works">How It Works Modal</option>
                  <option value="results">Live Results Page</option>
                  <option value="dashboard">Homepage Hero</option>
                  <option value="custom">Custom HTTPS Link...</option>
                </select>
              </div>
            </div>

            {form.destinationPreset === 'custom' && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#111111]">Custom Destination URL</label>
                <input
                  type="url"
                  value={form.buttonDestination}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, buttonDestination: e.target.value }))
                  }
                  placeholder="https://election.example.org/guidelines"
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-mono text-[#111111] focus:outline-none focus:border-[#F36B14]"
                />
              </div>
            )}
          </div>

          {/* 4. Timing, Order, Overlay & Activation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#111111]">Duration (Seconds)</label>
              <input
                type="number"
                min={3}
                max={60}
                value={form.displayDurationSeconds}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    displayDurationSeconds: Math.min(60, Math.max(3, Number(e.target.value) || 6)),
                  }))
                }
                className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#111111]">Display Order (#)</label>
              <input
                type="number"
                min={1}
                value={form.displayOrder + 1}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    displayOrder: Math.max(0, (Number(e.target.value) || 1) - 1),
                  }))
                }
                className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#111111] focus:outline-none focus:border-[#F36B14]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#111111]">Contrast Scrim</label>
              <select
                value={form.overlayStrength}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    overlayStrength: e.target.value as 'soft' | 'medium' | 'rich',
                  }))
                }
                className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#111111] focus:outline-none focus:border-[#F36B14] cursor-pointer"
              >
                <option value="soft">Soft Tint</option>
                <option value="medium">Balanced (Default)</option>
                <option value="rich">Rich High-Contrast</option>
              </select>
            </div>
          </div>

          {/* 5. WAT Banner Scheduling */}
          <div className="rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/15 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2510A] inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#F36B14]" />
                <span>Optional Visibility Schedule · WAT (UTC+1)</span>
              </span>
              {(form.startAtWat || form.expiresAtWat) && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, startAtWat: '', expiresAtWat: '' }))
                  }
                  className="admin-cmd-btn admin-cmd-btn-soft !rounded-lg px-2.5 py-1 text-[11px] font-bold"
                >
                  Clear Schedule
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#111111]">Start Date &amp; Time (WAT)</label>
                <input
                  type="datetime-local"
                  value={form.startAtWat}
                  onChange={(e) => setForm((prev) => ({ ...prev, startAtWat: e.target.value }))}
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs text-[#111111] focus:outline-none focus:border-[#F36B14]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[#111111]">
                  Expiration Date &amp; Time (WAT)
                </label>
                <input
                  type="datetime-local"
                  value={form.expiresAtWat}
                  onChange={(e) => setForm((prev) => ({ ...prev, expiresAtWat: e.target.value }))}
                  className="w-full bg-white border border-[#F36B14]/25 rounded-xl px-3 py-2 text-xs text-[#111111] focus:outline-none focus:border-[#F36B14]"
                />
              </div>
            </div>
          </div>

          {/* Activation Toggle & Save Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-[#F36B14]/15">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="w-4 h-4 accent-[#F36B14] rounded cursor-pointer"
              />
              <span className="text-xs font-extrabold text-[#111111]">
                {form.isActive ? 'Banner Active (Visible on Heroes)' : 'Saved as Inactive Draft'}
              </span>
            </label>

            <button
              type="submit"
              disabled={isSaving || isUploadingImage}
              className="admin-cmd-btn admin-cmd-btn-orange px-6 py-3 text-xs font-extrabold text-white gap-2"
            >
              {isSaving ? (
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Save className="w-4 h-4 shrink-0" />
              )}
              <span>{form.id ? 'SAVE CHANGES' : 'PUBLISH BANNER'}</span>
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN: Live Dual-Hero Preview Canvas */}
        <div className="xl:col-span-6 bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_6px_24px_-8px_rgba(243,107,20,0.12)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-3.5">
            <div>
              <h2 className="text-base font-extrabold text-[#111111] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F36B14]" />
                <span>Live Dual-Hero Preview</span>
              </h2>
              <p className="text-[11px] text-[#111111]/75">
                Inspect framing, contrast scrim, typography, and CTA before publishing
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Target Page Toggle */}
              <div className="inline-flex rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/65 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewTarget('home')}
                  className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    previewTarget === 'home'
                      ? 'admin-cmd-btn-primary text-white'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  Homepage Hero
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTarget('results')}
                  className={`admin-cmd-btn !rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    previewTarget === 'results'
                      ? 'admin-cmd-btn-primary text-white'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  Live Results Hero
                </button>
              </div>

              {/* Viewport Toggle */}
              <div className="inline-flex rounded-xl border border-[#F36B14]/25 bg-[#FFF1E6]/65 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  title="Desktop 16:9 preview"
                  className={`admin-cmd-btn !rounded-lg p-1.5 ${
                    previewViewport === 'desktop'
                      ? 'admin-cmd-btn-primary text-white'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  title="Mobile viewport preview"
                  className={`admin-cmd-btn !rounded-lg p-1.5 ${
                    previewViewport === 'mobile'
                      ? 'admin-cmd-btn-primary text-white'
                      : 'admin-cmd-btn-ghost text-[#111111]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Preview Frame */}
          <div className="rounded-xl bg-[#FFF1E6]/50 border border-[#F36B14]/20 p-3 flex justify-center">
            <div
              className={`rounded-xl overflow-hidden border border-[#111111]/15 shadow-md transition-all duration-300 w-full ${
                previewViewport === 'mobile' ? 'max-w-[360px]' : 'max-w-full'
              }`}
            >
              <HeroBannerStage
                banners={previewBannerList}
                variant={previewTarget}
                compactPreview
                forcedBannerId={previewDraftBanner ? previewDraftBanner.id : previewBannerOverrideId}
              >
                {({ currentBanner }) => {
                  const titleText =
                    currentBanner?.title?.trim() ||
                    election?.title ||
                    'Your Vote. Your Voice. Your Future.';
                  const descText =
                    currentBanner?.description?.trim() ||
                    'G-VOX institutional digital election platform.';

                  return (
                    <div className="p-5 sm:p-6 space-y-3">
                      <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider">
                        <span className="px-2 py-0.5 rounded bg-white text-[#F36B14]">
                          {previewTarget === 'home' ? 'VOTING OPEN' : 'LIVE RESULTS'}
                        </span>
                        <span className="text-[#FFF1E6] truncate">
                          {election?.organization || 'G-VOX ELECTORAL COMMISSION'}
                        </span>
                      </div>

                      <h3
                        className={`font-extrabold text-white leading-tight drop-shadow-xs ${
                          previewViewport === 'mobile' ? 'text-lg' : 'text-xl sm:text-2xl'
                        }`}
                      >
                        {titleText}
                      </h3>

                      <p className="text-xs text-white/95 line-clamp-2 max-w-lg">{descText}</p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {previewTarget === 'home' && (
                          <span className="px-3 py-1.5 rounded-lg bg-white text-[#111111] text-[11px] font-extrabold">
                            HOW IT WORKS
                          </span>
                        )}
                        <span className="px-3 py-1.5 rounded-lg bg-[#FFF1E6] text-[#111111] text-[11px] font-extrabold">
                          CAST YOUR VOTE
                        </span>
                        {currentBanner?.buttonLabel && currentBanner?.buttonDestination && (
                          <BannerCtaButton
                            label={currentBanner.buttonLabel}
                            destination={currentBanner.buttonDestination}
                            className="px-3 py-1.5 rounded-lg bg-[#F36B14] text-white border border-white/60 text-[11px] font-extrabold inline-flex items-center gap-1"
                          />
                        )}
                      </div>
                    </div>
                  );
                }}
              </HeroBannerStage>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-[#111111]/80 bg-[#FFF1E6]/45 rounded-xl px-3.5 py-2.5 border border-[#F36B14]/15">
            <span>
              Currently previewing:{' '}
              <strong className="text-[#111111]">
                {previewDraftBanner
                  ? form.id
                    ? 'Edited Banner Draft'
                    : 'New Banner Draft'
                  : 'Active Live Feed'}
              </strong>
            </span>
            <span className="font-mono font-bold text-[#C2510A]">
              {liveCount} Live Banner{liveCount === 1 ? '' : 's'} Published
            </span>
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: Managed Hero Banner Collection */}
      <div className="bg-white border border-[#F36B14]/20 rounded-2xl p-5 sm:p-6 shadow-[0_6px_24px_-8px_rgba(243,107,20,0.12)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F36B14]/15 pb-3.5">
          <div>
            <h2 className="text-base font-extrabold text-[#111111]">
              Shared Hero Banner Collection ({sortedBanners.length})
            </h2>
            <p className="text-xs text-[#111111]/75">
              Reorder rotation priority, toggle live visibility, inspect WAT schedules, or update existing slides.
            </p>
          </div>
          <button
            type="button"
            onClick={() => refreshHeroBanners(true)}
            className="admin-cmd-btn admin-cmd-btn-surface px-3.5 py-2 text-xs font-bold gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
            <span>Sync Collection</span>
          </button>
        </div>

        {sortedBanners.length === 0 ? (
          <div className="rounded-xl bg-[#FFF1E6]/45 border border-[#F36B14]/20 p-8 text-center space-y-2">
            <ImageIcon className="w-8 h-8 text-[#F36B14] mx-auto" />
            <p className="text-sm font-extrabold text-[#111111]">No Hero Banners Configured</p>
            <p className="text-xs text-[#111111]/75 max-w-md mx-auto">
              Both the Homepage Hero and Live Results Hero display the clean G-VOX orange architectural backdrop until you publish a banner above.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sortedBanners.map((banner, idx) => {
              const scheduleState = getBannerScheduleState(banner);
              const badgeLabel =
                scheduleState === 'live'
                  ? 'LIVE ON HEROES'
                  : scheduleState === 'scheduled'
                  ? 'SCHEDULED (WAT)'
                  : scheduleState === 'expired'
                  ? 'EXPIRED (WAT)'
                  : 'INACTIVE';

              return (
                <div
                  key={banner.id}
                  className={`rounded-xl border p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    form.id === banner.id
                      ? 'bg-[#FFF1E6]/65 border-[#F36B14]'
                      : 'bg-white border-[#F36B14]/20 hover:bg-[#FFF1E6]/25'
                  }`}
                >
                  {/* Thumbnail + Metadata */}
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-28 h-16 sm:w-32 sm:h-[72px] rounded-lg overflow-hidden bg-[#111111] border border-[#F36B14]/25 shrink-0">
                      <img
                        src={banner.imageUrl}
                        alt={banner.title || `Banner ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#FFF1E6] text-[#C2510A] font-mono text-[10px] font-extrabold tabular-nums">
                          #{idx + 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
                            scheduleState === 'live'
                              ? 'bg-[#F36B14] text-white'
                              : scheduleState === 'inactive'
                              ? 'bg-[#111111] text-white'
                              : 'bg-[#FFF1E6] text-[#C2510A] border border-[#F36B14]/35'
                          }`}
                        >
                          {badgeLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#111111]/75">
                          <Clock className="w-3 h-3 text-[#F36B14]" />
                          {banner.displayDurationSeconds || 6}s
                        </span>
                        {banner.buttonLabel && (
                          <span className="px-2 py-0.5 rounded bg-white border border-[#F36B14]/25 text-[10px] font-bold text-[#111111]">
                            CTA: {banner.buttonLabel}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-extrabold text-[#111111] truncate">
                        {banner.title?.trim() || 'Visual-Only Hero Banner'}
                      </p>

                      {banner.description && (
                        <p className="text-xs text-[#111111]/75 line-clamp-1">
                          {banner.description}
                        </p>
                      )}

                      {(banner.startAt || banner.expiresAt) && (
                        <p className="text-[11px] font-mono text-[#C2510A]">
                          WAT Window: {formatWatDateTime(banner.startAt)} →{' '}
                          {banner.expiresAt ? formatWatDateTime(banner.expiresAt) : 'No Expiry'}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Reorder Up / Down */}
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || isReordering}
                        onClick={() => handleMoveOrder(idx, -1)}
                        title="Move up in rotation"
                        className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sortedBanners.length - 1 || isReordering}
                        onClick={() => handleMoveOrder(idx, 1)}
                        title="Move down in rotation"
                        className="admin-cmd-btn admin-cmd-btn-icon text-[#111111]"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Activate / Deactivate */}
                    <button
                      type="button"
                      onClick={() => toggleHeroBannerStatus(banner.id, !banner.isActive)}
                      className={`admin-cmd-btn px-3 py-2 text-xs font-bold gap-1.5 ${
                        banner.isActive
                          ? 'admin-cmd-btn-surface text-[#111111]'
                          : 'admin-cmd-btn-orange text-white'
                      }`}
                    >
                      {banner.isActive ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                          <span>Deactivate</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Activate</span>
                        </>
                      )}
                    </button>

                    {/* Edit */}
                    <button
                      type="button"
                      onClick={() => handleSelectEditBanner(banner)}
                      className="admin-cmd-btn admin-cmd-btn-surface px-3 py-2 text-xs font-bold text-[#111111] gap-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#F36B14] shrink-0" />
                      <span>Edit</span>
                    </button>

                    {/* Delete */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(banner)}
                      className="admin-cmd-btn admin-cmd-btn-soft px-3 py-2 text-xs font-bold gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <AdminModalFrame
          onClose={() => !isDeleting && setDeleteTarget(null)}
          closeDisabled={isDeleting}
          ariaLabelledBy="delete-banner-modal-title"
          title="Delete Hero Banner?"
          subtitle={deleteTarget.title || deleteTarget.id}
          icon={<Trash2 className="w-5 h-5" />}
          headerTone="executive-dark"
          defaultSize="md"
          bodyClassName="p-4 sm:p-6 space-y-3 text-xs"
          footer={
            <>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="admin-cmd-btn admin-cmd-btn-surface px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="admin-cmd-btn admin-cmd-btn-primary px-4 py-2 text-xs font-extrabold text-white"
              >
                {isDeleting ? 'Deleting...' : 'Delete Banner'}
              </button>
            </>
          }
        >
          <p id="delete-banner-modal-title" className="text-xs sm:text-sm text-[#111111]/85 leading-relaxed">
            Are you sure you want to remove{' '}
            <strong className="text-[#111111]">
              {deleteTarget.title || deleteTarget.id}
            </strong>
            ? It will be removed from both the Homepage and Live Results hero sections immediately.
          </p>
        </AdminModalFrame>
      )}
    </div>
  );
};
