import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Flame, Pencil, Smartphone } from 'lucide-react';
import { checkMobile, getMyUser, sendMobileOtp, updateMyProfile, verifyMobileOtp, type MyUser } from '@/api/me';
import { getGamification, setDailyGoal } from '@/api/learner';
import { RolePage } from '@/components/shell/RolePage';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FIELD, Field, OtpInput, Panel } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useAppStore } from '@/stores/useAppStore';
import { IMAGE_TYPES, fullName } from './ProfilesSection';
import { Alert, Section, errText, fmtDate, useL } from './ui';

const GENDER: Record<string, string> = { '1': 'male', '2': 'female', '3': 'other', male: 'male', female: 'female', other: 'other' };
const GENDER_API: Record<string, string> = { male: '1', female: '2', other: '3' };

const EditForm: React.FC<{ user: MyUser; onClose: () => void }> = ({ user, onClose }) => {
  const l = useL();
  const qc = useQueryClient();
  const [first, setFirst] = useState(user.first_name ?? '');
  const [last, setLast] = useState(user.last_name ?? '');
  const [gender, setGender] = useState(GENDER[String(user.gender ?? '').toLowerCase()] ?? '');
  const [dob, setDob] = useState((user.dob ?? '').slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [invalid, setInvalid] = useState('');
  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('first_name', first.trim());
      form.append('last_name', last.trim());
      form.append('gender', GENDER_API[gender] ?? '');
      form.append('dob', dob);
      if (file) form.append('profile_picture', file);
      return updateMyProfile(form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-user'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      toast(l('Profile updated', 'प्रोफ़ाइल अपडेट हुई'), 'success');
      onClose();
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!first.trim()) return setInvalid(l('Enter your first name.', 'पहला नाम डालें।'));
    if (file && (file.size > 2 * 1024 * 1024 || !IMAGE_TYPES.includes(file.type)))
      return setInvalid(l('Choose an image under 2MB (JPEG, PNG, WEBP or GIF).', '2MB से छोटा चित्र चुनें (JPEG, PNG, WEBP या GIF)।'));
    setInvalid('');
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field id="me-first" label={l('First name', 'पहला नाम')}>
        <input className={FIELD} value={first} autoComplete="given-name" onChange={(e) => setFirst(e.target.value)} />
      </Field>
      <Field id="me-last" label={l('Last name', 'अंतिम नाम')}>
        <input className={FIELD} value={last} autoComplete="family-name" onChange={(e) => setLast(e.target.value)} />
      </Field>
      <Field id="me-gender" label={l('Gender', 'लिंग')}>
        <select className={FIELD} value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">{l('Select', 'चुनें')}</option>
          <option value="male">{l('Male', 'पुरुष')}</option>
          <option value="female">{l('Female', 'महिला')}</option>
          <option value="other">{l('Other', 'अन्य')}</option>
        </select>
      </Field>
      <Field id="me-dob" label={l('Date of birth', 'जन्म तिथि')}>
        <input type="date" className={FIELD} value={dob} autoComplete="bday" onChange={(e) => setDob(e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <Field id="me-pic" label={l('Profile picture', 'प्रोफ़ाइल फ़ोटो')} hint={l('Under 2MB.', '2MB से कम।')}>
          <input type="file" accept={IMAGE_TYPES.join(',')} className="block w-full text-sm text-muted" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
      </div>
      <div className="space-y-3 sm:col-span-2">
        {invalid && <Alert>{invalid}</Alert>}
        {save.isError && <Alert>{errText(save.error, l('Could not update the profile.', 'प्रोफ़ाइल अपडेट नहीं हो सकी।'))}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onClose}>{l('Cancel', 'रद्द करें')}</Button>
          <Button type="submit" isLoading={save.isPending}>{l('Save changes', 'बदलाव सहेजें')}</Button>
        </div>
      </div>
    </form>
  );
};

/** Old flow: check the number is free → OTP to the new number → save it with the verification token. */
const MobileForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const l = useL();
  const qc = useQueryClient();
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState(false);
  const full = `+91${mobile}`;
  const send = useMutation({
    mutationFn: async () => {
      const check = await checkMobile(mobile);
      if (check.exists) throw new Error(l('This mobile number is already registered with another account.', 'यह नंबर किसी दूसरे खाते में दर्ज है।'));
      const r = await sendMobileOtp(full);
      if (r.success === false) throw new Error(r.message || l('Failed to send OTP', 'OTP नहीं भेजा जा सका'));
    },
    onSuccess: () => setSent(true),
  });
  const verify = useMutation({
    mutationFn: async () => {
      const r = await verifyMobileOtp(full, otp);
      if (!(r.success && r.mobileVerified)) throw new Error(r.message || l('Invalid OTP', 'गलत OTP'));
      const form = new FormData();
      form.append('mobile', full);
      form.append('mobile_verified', 'true');
      if (r.signupToken) form.append('mobile_verification_token', r.signupToken);
      await updateMyProfile(form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-user'] });
      toast(l('Mobile number updated', 'मोबाइल नंबर बदल गया'), 'success');
      onClose();
    },
  });
  const error = verify.error ?? send.error;
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (sent) verify.mutate();
        else send.mutate();
      }}
    >
      <Field id="new-mobile" label={l('New mobile number', 'नया मोबाइल नंबर')} hint={l('10 digits, India (+91).', '10 अंक, भारत (+91)।')}>
        <input className={`${FIELD} tabular`} inputMode="numeric" autoComplete="tel-national" maxLength={10} disabled={sent} value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} />
      </Field>
      {sent && (
        <Field id="mobile-otp" label={l('One-time code', 'वन-टाइम कोड')}>
          <OtpInput id="mobile-otp" value={otp} onChange={setOtp} />
        </Field>
      )}
      {error && <Alert>{errText(error, l('Something went wrong.', 'कुछ गड़बड़ हुई।'))}</Alert>}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" onClick={onClose}>{l('Cancel', 'रद्द करें')}</Button>
        <Button type="submit" disabled={sent ? otp.length < 4 : mobile.length !== 10} isLoading={send.isPending || verify.isPending}>
          {sent ? l('Verify and save', 'सत्यापित कर सहेजें') : l('Send code', 'कोड भेजें')}
        </Button>
      </div>
    </form>
  );
};

const LearningCard: React.FC = () => {
  const l = useL();
  const qc = useQueryClient();
  const g = useQuery({ queryKey: ['gamification'], queryFn: getGamification, retry: false });
  const goal = useMutation({
    mutationFn: setDailyGoal,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['gamification'] });
      toast(l('Saved', 'सहेजा गया'), 'success');
    },
  });
  const s = g.data?.stats;
  if (!s) return null;
  return (
    <Section id="goal-title" title={l('Daily goal', 'दैनिक लक्ष्य')}>
      <p className="flex flex-wrap gap-2">
        <Badge tone="accent"><Award className="h-3.5 w-3.5" aria-hidden="true" /> {s.xp} XP</Badge>
        <Badge tone="warning"><Flame className="h-3.5 w-3.5" aria-hidden="true" /> {s.current_streak} {l('day streak', 'दिन की स्ट्रीक')}</Badge>
        <Badge tone="neutral">{s.today.minutes}/{s.daily_goal_minutes} {l('min today', 'मिनट आज')}</Badge>
      </p>
      <div role="radiogroup" aria-labelledby="goal-title" className="mt-3 flex flex-wrap gap-2">
        {[10, 20, 30, 45, 60].map((m) => (
          <button key={m} type="button" role="radio" aria-checked={s.daily_goal_minutes === m} onClick={() => goal.mutate(m)} className={`min-h-tap min-w-tap rounded-pill px-3 text-sm font-medium tabular ${s.daily_goal_minutes === m ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink hover:bg-accent-soft'}`}>
            {m}
          </button>
        ))}
      </div>
    </Section>
  );
};

export const ProfilePage: React.FC = () => {
  const l = useL();
  const role = useAppStore((s) => s.user?.role);
  const me = useQuery({ queryKey: ['my-user'], queryFn: getMyUser, retry: false });
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const u = me.data;
  const gender = GENDER[String(u?.gender ?? '').toLowerCase()];
  const genderLabel = gender === 'male' ? l('Male', 'पुरुष') : gender === 'female' ? l('Female', 'महिला') : gender === 'other' ? l('Other', 'अन्य') : undefined;
  const rows: [string, React.ReactNode][] = u
    ? [
        [l('User name', 'यूज़र नेम'), u.username],
        [l('First name', 'पहला नाम'), u.first_name],
        [l('Last name', 'अंतिम नाम'), u.last_name],
        [l('School code', 'स्कूल कोड'), u.school_code],
        [l('School name', 'स्कूल का नाम'), u.school_name],
        [l('School address', 'स्कूल का पता'), u.school_address],
        [l('Class', 'कक्षा'), u.class],
        [l('Section', 'सेक्शन'), u.section],
        [l('Preparing for', 'तैयारी'), u.preparing_for],
        [l('Date of birth', 'जन्म तिथि'), u.dob ? fmtDate(u.dob) : undefined],
        [l('Gender', 'लिंग'), genderLabel],
        [l('Email', 'ईमेल'), u.email],
        [l('Mobile number', 'मोबाइल नंबर'), u.phone ?? u.mobile],
      ]
    : [];
  const links = [
    ['/settings', l('Settings', 'सेटिंग्स')],
    ['/subscription', l('Subscription', 'सदस्यता')],
    ['/app/reports', l('Reports', 'रिपोर्ट')],
    ['/my-learning/list', l('My List', 'मेरी सूची')],
    ['/my-learning/list?tab=notes', l('Notes', 'नोट्स')],
  ];
  return (
    <RolePage title={l('Profile', 'प्रोफ़ाइल')}>
      <div className="space-y-6">
        {me.isLoading && <Skeleton className="h-56" />}
        {me.isError && <ErrorState onRetry={() => me.refetch()} />}
        {u && (
          <Panel aria-labelledby="me-name">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex h-20 w-20 items-center justify-center rounded-pill bg-indigo-soft text-3xl font-semibold text-indigo">
                {(u.first_name ?? '?').charAt(0).toUpperCase()}
              </span>
              <h2 id="me-name" className="min-w-0 flex-1 truncate text-xl font-semibold text-ink">{fullName(u)}</h2>
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {l('Edit profile', 'प्रोफ़ाइल बदलें')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                {l('Change mobile', 'मोबाइल बदलें')}
              </Button>
            </div>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rows
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">{k}</dt>
                    <dd className="mt-0.5 truncate text-sm text-ink">{v}</dd>
                  </div>
                ))}
            </dl>
          </Panel>
        )}
        {role === 'student' && <LearningCard />}
        <ul className="flex flex-wrap gap-2">
          {links.map(([to, label]) => (
            <li key={to}>
              <ButtonLink to={to} variant="outline" size="sm">{label}</ButtonLink>
            </li>
          ))}
        </ul>
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title={l('Edit profile', 'प्रोफ़ाइल बदलें')}>
        {u && editing && <EditForm user={u} onClose={() => setEditing(false)} />}
      </Modal>
      <Modal open={changing} onClose={() => setChanging(false)} title={l('Change mobile number', 'मोबाइल नंबर बदलें')}>
        {changing && <MobileForm onClose={() => setChanging(false)} />}
      </Modal>
    </RolePage>
  );
};
