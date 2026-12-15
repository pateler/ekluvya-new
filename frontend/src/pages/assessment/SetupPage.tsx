import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { EXAMS, isExam, startAssessment, type ExamId } from '@/api/assessment';
import { legacyToken } from '@/api/http';
import { getMyUser, sendMobileOtp, verifyMobileOtp } from '@/api/me';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { FIELD, Field, OtpInput, Panel } from '@/components/ui/Kit';
import { Skeleton } from '@/components/ui/Toast';
import { Alert, errText, useL } from '@/pages/account/ui';

const NAME = /^[a-zA-Z\s\-']{2,50}$/;
const EMAIL = /^[a-zA-Z0-9][a-zA-Z0-9._]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE = /^[6-9]\d{9}$/;

/** Old /setup: class and contact details (guests verify their mobile by OTP), then start the test. */
export const SetupPage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [exam, setExam] = useState<ExamId | null>(null);
  const [userClass, setUserClass] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem('exam');
    if (isExam(saved)) {
      const classes: readonly string[] = EXAMS[saved].classes;
      const cls = window.localStorage.getItem('userClass') ?? '';
      setExam(saved);
      setUserClass(classes.includes(cls) ? cls : classes[0]);
    }
    setSignedIn(!!legacyToken());
    setReady(true);
  }, []);
  const me = useQuery({ queryKey: ['my-user'], queryFn: getMyUser, enabled: signedIn, retry: false });
  const user = me.data;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState('');
  const [invalid, setInvalid] = useState('');

  const send = useMutation({
    mutationFn: async () => {
      const r = await sendMobileOtp(`+91${phone}`);
      if (r.success === false) throw new Error(r.message || l('Failed to send OTP', 'OTP नहीं भेजा जा सका'));
    },
  });
  const verify = useMutation({
    mutationFn: async () => {
      const r = await verifyMobileOtp(`+91${phone}`, otp);
      if (!r.success) throw new Error(r.message || l('Invalid OTP. Please try again.', 'गलत OTP। दोबारा कोशिश करें।'));
    },
    onSuccess: () => setVerified(phone),
    onError: () => setOtp(''),
  });

  const accountName = [user?.first_name, user?.last_name].filter(Boolean).join(' ');
  const start = useMutation({
    mutationFn: () =>
      startAssessment({
        exam: exam!,
        userClass,
        userName: accountName || name.trim(),
        email: user?.email || email.trim(),
        phone: user?.phone || user?.mobile || phone,
        userId: user?._id ?? null,
        userUsername: user?.username ?? null,
      }),
    onSuccess: (launchUrl) => navigate('/practice', { state: { launchUrl } }),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    window.localStorage.setItem('userClass', userClass);
    if (!signedIn) {
      if (!NAME.test(name.trim())) return setInvalid(l('Enter your name (letters only, at least 2).', 'अपना नाम लिखें (केवल अक्षर, कम से कम 2)।'));
      if (!EMAIL.test(email.trim())) return setInvalid(l('Enter a valid email address.', 'सही ईमेल पता डालें।'));
      if (!PHONE.test(phone)) return setInvalid(l('Enter a valid 10-digit Indian mobile number.', 'सही 10 अंकों का मोबाइल नंबर डालें।'));
      if (verified !== phone) return setInvalid(l('Please verify your mobile number first.', 'पहले अपना मोबाइल नंबर सत्यापित करें।'));
    }
    setInvalid('');
    start.mutate();
  };

  const waiting = signedIn && me.isLoading;
  return (
    <RolePage isPublic title={l('Test setup', 'टेस्ट सेटअप')}>
      {ready && !exam && (
        <Panel className="max-w-xl space-y-3">
          <p className="text-sm text-ink">{l('Choose an exam first.', 'पहले परीक्षा चुनें।')}</p>
          <ButtonLink to="/landing">{l('Choose exam', 'परीक्षा चुनें')}</ButtonLink>
        </Panel>
      )}
      {exam && waiting && <Skeleton className="h-48 max-w-xl" />}
      {exam && !waiting && (
        <Panel className="max-w-xl">
          <h2 className="text-lg font-semibold text-ink">{EXAMS[exam].title}</h2>
          <p className="text-sm text-muted">{EXAMS[exam].subjects}</p>
          <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
            <Field id="as-class" label={l('Class', 'कक्षा')}>
              <select className={FIELD} value={userClass} onChange={(e) => setUserClass(e.target.value)}>
                {EXAMS[exam].classes.map((c) => (
                  <option key={c} value={c}>{`${l('Class', 'कक्षा')} ${c}`}</option>
                ))}
              </select>
            </Field>
            {signedIn ? (
              <p className="text-sm text-muted">
                {l('Taking the test as', 'टेस्ट देने वाले:')} <span className="font-medium text-ink">{accountName || l('your account', 'आपका खाता')}</span>
              </p>
            ) : (
              <>
                <Field id="as-name" label={l('Name', 'नाम')}>
                  <input className={FIELD} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field id="as-email" label={l('Email', 'ईमेल')}>
                  <input type="email" className={FIELD} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <Field id="as-phone" label={l('Mobile number', 'मोबाइल नंबर')}>
                  <input
                    className={`${FIELD} tabular`}
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value.replace(/\D/g, ''));
                      send.reset();
                      setOtp('');
                    }}
                  />
                </Field>
                {verified && verified === phone ? (
                  <p role="status" className="flex items-center gap-2 text-sm text-ink">
                    <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                    {l('Mobile number verified', 'मोबाइल नंबर सत्यापित')}
                  </p>
                ) : send.isSuccess ? (
                  <div className="space-y-3">
                    <Field id="as-otp" label={l('One-time code', 'वन-टाइम कोड')}>
                      <OtpInput id="as-otp" value={otp} onChange={setOtp} />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" disabled={otp.length !== 6} isLoading={verify.isPending} onClick={() => verify.mutate()}>{l('Verify', 'सत्यापित करें')}</Button>
                      <Button type="button" size="sm" variant="ghost" isLoading={send.isPending} onClick={() => send.mutate()}>{l('Resend code', 'कोड फिर भेजें')}</Button>
                    </div>
                  </div>
                ) : (
                  <Button type="button" variant="outline" size="sm" disabled={!PHONE.test(phone)} isLoading={send.isPending} onClick={() => send.mutate()}>
                    {l('Send verification code', 'सत्यापन कोड भेजें')}
                  </Button>
                )}
                {(send.error || verify.error) && <Alert>{errText(verify.error ?? send.error, l('Something went wrong.', 'कुछ गड़बड़ हुई।'))}</Alert>}
              </>
            )}
            {invalid && <Alert>{invalid}</Alert>}
            {start.isError && <Alert>{errText(start.error, l('Failed to start. Please try again.', 'शुरू नहीं हो सका। दोबारा कोशिश करें।'))}</Alert>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" isLoading={start.isPending}>{l('Start test', 'टेस्ट शुरू करें')}</Button>
              <ButtonLink to="/landing" variant="ghost">{l('Change exam', 'परीक्षा बदलें')}</ButtonLink>
            </div>
          </form>
        </Panel>
      )}
    </RolePage>
  );
};
