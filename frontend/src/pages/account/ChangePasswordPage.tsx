import React, { useEffect, useState } from 'react';
import { RolePage } from '@/components/shell/RolePage';
import { Panel } from '@/components/ui/Kit';
import { ButtonLink } from '@/components/ui/Button';
import { PasswordForm } from './PasswordForm';
import { StaffPasswordForm } from './StaffPasswordForm';
import { isStaffLogin, needsPasswordChange } from '@/auth/staffSession';
import { Skeleton } from '@/components/ui/Toast';
import { Alert, useL } from './ui';

/** Old /change-password: set a new password after first sign-in; falls back to current + new if one is already set. */
export const ChangePasswordPage: React.FC = () => {
  const l = useL();
  const [needCurrent, setNeedCurrent] = useState(false);
  const [done, setDone] = useState(false);
  // MIGRATION-NOTE (audit phase 4): a teacher/parent username session uses the staff endpoint (read after mount:
  // the flags live in localStorage, the server render shows the skeleton).
  const [staff, setStaff] = useState<null | { forced: boolean }>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    setStaff(isStaffLogin() ? { forced: needsPasswordChange() } : null);
    setChecked(true);
  }, []);
  return (
    <RolePage title={l('Change password', 'पासवर्ड बदलें')}>
      <Panel className="max-w-xl space-y-4">
        {!checked ? (
          <Skeleton className="h-56" />
        ) : staff ? (
          <StaffPasswordForm forced={staff.forced} />
        ) : done ? (
          <>
            <Alert tone="success">{l('Password changed. Use it the next time you sign in.', 'पासवर्ड बदल गया। अगली बार इसी से लॉग इन करें।')}</Alert>
            <ButtonLink to="/home/courses">{l('Continue to courses', 'कोर्स पर जाएँ')}</ButtonLink>
          </>
        ) : (
          <>
            {needCurrent && (
              <Alert tone="info">{l('Your account already has a password. Enter it along with the new one.', 'आपके खाते में पासवर्ड पहले से है। नए के साथ मौजूदा भी डालें।')}</Alert>
            )}
            <PasswordForm key={String(needCurrent)} firstTime={!needCurrent} onNeedCurrent={() => setNeedCurrent(true)} onDone={() => setDone(true)} />
          </>
        )}
      </Panel>
    </RolePage>
  );
};
