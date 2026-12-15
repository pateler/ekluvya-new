/**
 * Old-site "Suggestion Box" (old components/Header/Header.tsx SuggestionModalComponent), restored in the account menu.
 * Same request as the old header: multipart POST /api/suggestions (protect) with `title`, `description` and an optional
 * `image`; the image is shrunk to at most 1200 px and re-encoded as JPEG 0.7 first, as before. Lazy chunk: strings are
 * inline [en, hi] pairs so they stay out of the entry bundle.
 */
// MIGRATION-NOTE (audit 2026-12-14): regressed old feature restored (the backend route was mounted, the UI was missing).
import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/api/http';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useAppStore } from '@/stores/useAppStore';

const MAX_SIDE = 1200;
const MAX_BYTES = 5 * 1024 * 1024; // backend uploadSuggestion limit

function compressImage(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(
                new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
                  type: 'image/jpeg',
                }),
              )
            : reject(new Error('compress')),
        'image/jpeg',
        0.7,
      );
    };
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('load')));
    img.src = url;
  });
}

export const SuggestionDialog: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const lang = useAppStore((s) => s.language);
  const L = useCallback((en: string, hi: string) => (lang === 'hi' ? hi : en), [lang]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ title?: string; description?: string; image?: string }>(
    {},
  );
  const [state, setState] = useState<'idle' | 'compressing' | 'sending' | 'sent'>('idle');
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setImage(null);
    setErrors({});
    setFailure(null);
    setState('idle');
  }, [open]);
  useEffect(() => {
    if (state !== 'sent') return;
    const id = window.setTimeout(onClose, 2000);
    return () => window.clearTimeout(id);
  }, [state, onClose]);

  const pick = async (file: File | undefined) => {
    setErrors((e) => ({ ...e, image: undefined }));
    if (!file) return setImage(null);
    if (!file.type.startsWith('image/'))
      return setErrors((e) => ({ ...e, image: L('Choose an image file.', 'कोई इमेज फ़ाइल चुनें।') }));
    setState('compressing');
    try {
      const small = await compressImage(file);
      if (small.size > MAX_BYTES)
        setErrors((e) => ({
          ...e,
          image: L('The image must be under 5 MB.', 'इमेज 5 MB से छोटी होनी चाहिए।'),
        }));
      else setImage(small);
    } catch {
      setErrors((e) => ({
        ...e,
        image: L('This image could not be read.', 'यह इमेज पढ़ी नहीं जा सकी।'),
      }));
    } finally {
      setState('idle');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = {
      title: title.trim() ? undefined : L('Title is required', 'शीर्षक ज़रूरी है'),
      description: description.trim() ? undefined : L('Description is required', 'विवरण ज़रूरी है'),
    };
    setErrors((x) => ({ ...x, ...next }));
    if (next.title || next.description) return;
    const form = new FormData();
    form.append('title', title.trim());
    form.append('description', description.trim());
    if (image) form.append('image', image);
    setState('sending');
    setFailure(null);
    try {
      await api<{ message?: string }>('/api/suggestions', {
        method: 'POST',
        body: form,
        raw: true,
      });
      setState('sent');
    } catch (err) {
      setState('idle');
      setFailure(
        err instanceof ApiError && err.message
          ? err.message
          : L('Failed to send suggestion', 'सुझाव नहीं भेजा जा सका'),
      );
    }
  };

  const field =
    'mt-1 w-full rounded-2xl border border-line bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-muted';
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={L('Suggestion box', 'सुझाव पेटी')}
      description={L(
        'Tell us how we can make Ekluvya better.',
        'बताइए हम Ekluvya को और बेहतर कैसे बनाएँ।',
      )}
    >
      {state === 'sent' ? (
        <p
          role="status"
          className="rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          {L('Thank you! Your suggestion has been sent.', 'धन्यवाद! आपका सुझाव भेज दिया गया है।')}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <label className="block text-sm font-medium text-ink">
            {L('Suggestion title', 'सुझाव का शीर्षक')}{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              required
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'sg-title-err' : undefined}
              placeholder={L('e.g. Add dark mode for quizzes', 'जैसे: क्विज़ के लिए डार्क मोड')}
              className={`${field} min-h-tap`}
            />
          </label>
          {errors.title && (
            <p id="sg-title-err" className="-mt-3 text-xs text-danger">
              {errors.title}
            </p>
          )}
          <label className="block text-sm font-medium text-ink">
            {L('Description', 'विवरण')}{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              required
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'sg-desc-err' : undefined}
              placeholder={L('Describe your suggestion in detail...', 'अपना सुझाव विस्तार से लिखें...')}
              className={field}
            />
          </label>
          {errors.description && (
            <p id="sg-desc-err" className="-mt-3 text-xs text-danger">
              {errors.description}
            </p>
          )}
          <label className="block text-sm font-medium text-ink">
            {L('Attach image (optional)', 'इमेज जोड़ें (वैकल्पिक)')}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void pick(e.target.files?.[0])}
              className="mt-1 block w-full text-sm text-muted file:mr-3 file:min-h-tap file:rounded-pill file:border-0 file:bg-surface-2 file:px-4 file:text-sm file:font-medium file:text-ink"
            />
          </label>
          {state === 'compressing' && (
            <p className="text-xs text-muted">
              {L('Compressing image...', 'इमेज छोटी की जा रही है...')}
            </p>
          )}
          {image && <p className="text-xs text-muted">📎 {image.name}</p>}
          {errors.image && <p className="text-xs text-danger">{errors.image}</p>}
          {failure && (
            <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2 text-sm text-danger">
              {failure}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {L('Cancel', 'रद्द करें')}
            </Button>
            <Button
              type="submit"
              isLoading={state === 'sending'}
              disabled={state === 'compressing'}
            >
              {state === 'sending'
                ? L('Sending...', 'भेजा जा रहा है...')
                : L('Send suggestion', 'सुझाव भेजें')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
