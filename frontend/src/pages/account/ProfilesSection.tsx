import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { getProfiles, removeProfile, saveProfile, type ManagedProfile } from '@/api/me';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FIELD, Field } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { Alert, Section, errText, useL } from './ui';

export const IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
export const fullName = (p: { first_name?: string; last_name?: string }) => [p.first_name, p.last_name].filter(Boolean).join(' ');

const ProfileForm: React.FC<{ profile?: ManagedProfile; onClose: () => void }> = ({ profile, onClose }) => {
  const l = useL();
  const qc = useQueryClient();
  const [name, setName] = useState(profile?.first_name ?? '');
  const [lock, setLock] = useState(Boolean(profile?.is_pin_lock_enable));
  const [pin, setPin] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [invalid, setInvalid] = useState('');
  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('first_name', name.trim());
      form.append('is_pin_lock_enable', String(lock));
      if (lock && pin) {
        form.append('PIN', pin);
        form.append('is_pin_verified', 'true');
      }
      if (file) form.append('profile_picture', file);
      return saveProfile(form, profile?._id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['managed-profiles'] });
      qc.invalidateQueries({ queryKey: ['profiles'] });
      toast(l('Profile saved', 'प्रोफ़ाइल सहेजी गई'), 'success');
      onClose();
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setInvalid(l('Enter a name.', 'नाम डालें।'));
    if (lock && !profile?.is_pin_lock_enable && !/^\d{4}$/.test(pin)) return setInvalid(l('Enter a 4-digit PIN.', '4 अंकों का PIN डालें।'));
    if (lock && pin && !/^\d{4}$/.test(pin)) return setInvalid(l('The PIN must be 4 digits.', 'PIN 4 अंकों का हो।'));
    if (file && file.size > 2 * 1024 * 1024) return setInvalid(l('Profile picture must be less than 2MB.', 'फ़ोटो 2MB से छोटी हो।'));
    if (file && !IMAGE_TYPES.includes(file.type)) return setInvalid(l('Select a JPEG, PNG, WEBP or GIF image.', 'JPEG, PNG, WEBP या GIF चित्र चुनें।'));
    setInvalid('');
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field id="mp-name" label={l('Name', 'नाम')}>
        <input className={FIELD} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="mp-pic" label={l('Profile picture (optional)', 'प्रोफ़ाइल फ़ोटो (वैकल्पिक)')} hint={l('JPEG, PNG, WEBP or GIF, under 2MB.', 'JPEG, PNG, WEBP या GIF, 2MB से कम।')}>
        <input type="file" accept={IMAGE_TYPES.join(',')} className="block w-full text-sm text-muted" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      <label className="flex min-h-tap items-center justify-between gap-3 text-sm text-ink">
        {l('Lock this profile with a PIN', 'इस प्रोफ़ाइल को PIN से लॉक करें')}
        <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} className="h-5 w-5 accent-(--ek-accent)" />
      </label>
      {lock && (
        <Field id="mp-pin" label={l('4-digit PIN', '4 अंकों का PIN')} hint={profile?.is_pin_lock_enable ? l('Leave blank to keep the current PIN.', 'मौजूदा PIN रखने के लिए खाली छोड़ें।') : undefined}>
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} className={`${FIELD} tabular tracking-[0.5em]`} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
      )}
      {invalid && <Alert>{invalid}</Alert>}
      {save.isError && <Alert>{errText(save.error, l('Could not save the profile.', 'प्रोफ़ाइल सहेजी नहीं जा सकी।'))}</Alert>}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" onClick={onClose}>{l('Cancel', 'रद्द करें')}</Button>
        <Button type="submit" isLoading={save.isPending}>{l('Save profile', 'प्रोफ़ाइल सहेजें')}</Button>
      </div>
    </form>
  );
};

/** Old Settings → Profiles: add, edit, PIN-lock and delete learner profiles (students). */
export const ProfilesSection: React.FC = () => {
  const l = useL();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['managed-profiles'], queryFn: getProfiles, retry: false });
  const [editing, setEditing] = useState<ManagedProfile | 'new' | null>(null);
  const [removing, setRemoving] = useState<ManagedProfile | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => removeProfile(id),
    onSuccess: () => {
      setRemoving(null);
      qc.invalidateQueries({ queryKey: ['managed-profiles'] });
      qc.invalidateQueries({ queryKey: ['profiles'] });
      toast(l('Profile deleted', 'प्रोफ़ाइल हटाई गई'), 'success');
    },
  });
  const profiles = list.data?.profiles ?? [];
  const full = !!list.data?.max && profiles.length >= list.data.max;
  return (
    <Section
      id="set-profiles"
      title={l('Profiles', 'प्रोफ़ाइल')}
      actions={<ButtonLink to="/profiles" variant="ghost" size="sm">{l('Switch profile', 'प्रोफ़ाइल बदलें')}</ButtonLink>}
    >
      {list.isLoading && <Skeleton className="h-20" />}
      {list.isError && <ErrorState onRetry={() => list.refetch()} />}
      {list.data && (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {profiles.map((p) => (
              <li key={p._id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-pill bg-indigo-soft text-lg font-semibold text-indigo">
                  {(p.first_name ?? '?').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{fullName(p)}</span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    {p.is_pin_lock_enable ? <><Lock className="h-3 w-3" aria-hidden="true" />{l('PIN locked', 'PIN लॉक')}</> : Number(p.is_default_profile) === 1 ? l('Main profile', 'मुख्य प्रोफ़ाइल') : l('Learner', 'लर्नर')}
                  </span>
                </span>
                <Button variant="ghost" size="icon" aria-label={`${l('Edit', 'बदलें')} ${fullName(p)}`} onClick={() => setEditing(p)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                {Number(p.is_default_profile) !== 1 && (
                  <Button variant="ghost" size="icon" aria-label={`${l('Delete', 'हटाएँ')} ${fullName(p)}`} onClick={() => setRemoving(p)}>
                    <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={full} onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {l('Add profile', 'प्रोफ़ाइल जोड़ें')}
            </Button>
            {full && <p className="text-xs text-muted">{l(`You can have up to ${list.data.max} profiles.`, `अधिकतम ${list.data.max} प्रोफ़ाइल।`)}</p>}
          </div>
        </>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? l('Add profile', 'प्रोफ़ाइल जोड़ें') : l('Edit profile', 'प्रोफ़ाइल बदलें')}>
        {editing && <ProfileForm profile={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!removing} onClose={() => setRemoving(null)} title={l('Delete this profile?', 'यह प्रोफ़ाइल हटाएँ?')}>
        <div className="space-y-4">
          <p className="text-sm text-ink">{removing && fullName(removing)}</p>
          {del.isError && <Alert>{errText(del.error, l('Could not delete the profile.', 'प्रोफ़ाइल हटाई नहीं जा सकी।'))}</Alert>}
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setRemoving(null)}>{l('Cancel', 'रद्द करें')}</Button>
            <Button variant="danger" isLoading={del.isPending} onClick={() => removing && del.mutate(removing._id)}>{l('Delete', 'हटाएँ')}</Button>
          </div>
        </div>
      </Modal>
    </Section>
  );
};
