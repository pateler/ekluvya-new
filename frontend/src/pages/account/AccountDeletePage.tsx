import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { deleteMyAccount } from '@/api/me';
import { RolePage } from '@/components/shell/RolePage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { Alert, errText, useL } from './ui';

export const AccountDeletePage: React.FC = () => {
  const l = useL();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setUser = useAppStore((s) => s.setUser);
  const [confirm, setConfirm] = useState(false);
  const [sure, setSure] = useState(false);
  const del = useMutation({
    mutationFn: deleteMyAccount,
    onSuccess: () => {
      window.localStorage.removeItem('token');
      window.localStorage.removeItem('user');
      window.sessionStorage.clear();
      setUser(null);
      qc.clear();
      navigate('/login?accountDeleted=1', { replace: true });
    },
  });
  const effects = [
    l('Permanently remove your profile and personal information.', 'आपकी प्रोफ़ाइल और निजी जानकारी स्थायी रूप से हटाई जाएगी।'),
    l('Delete all learner profiles linked to your account.', 'आपके खाते से जुड़ी सभी लर्नर प्रोफ़ाइल हटेंगी।'),
    l('End all active sessions across every device.', 'हर डिवाइस से लॉग आउट हो जाएगा।'),
    l('Remove access to any active subscription benefits.', 'चालू सब्सक्रिप्शन के लाभ बंद हो जाएँगे।'),
    l('Anonymise your email and mobile so they can no longer be used to sign in to this account.', 'आपका ईमेल और मोबाइल गुमनाम कर दिया जाएगा, इस खाते में लॉग इन नहीं हो सकेगा।'),
  ];
  return (
    <RolePage title={l('Delete account', 'खाता हटाएँ')}>
      <Panel className="max-w-2xl space-y-4">
        <p className="flex items-center gap-2 font-semibold text-danger">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          {l('This action is permanent', 'यह कार्रवाई स्थायी है')}
        </p>
        <p className="text-sm text-ink">{l('When you delete your account, we will:', 'खाता हटाने पर:')}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          {effects.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          {l('If you have any channel or studio access, contact support first.', 'यदि आपके पास चैनल या स्टूडियो एक्सेस है, तो पहले सपोर्ट से संपर्क करें।')}
        </p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="/settings" variant="outline">{l('Keep my account', 'खाता रहने दें')}</ButtonLink>
          <Button variant="danger" onClick={() => setConfirm(true)}>{l('Delete my account', 'मेरा खाता हटाएँ')}</Button>
        </div>
      </Panel>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={l('Delete your account?', 'खाता हटाएँ?')}>
        <div className="space-y-4">
          <label className="flex min-h-tap items-start gap-3 text-sm text-ink">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-5 w-5 accent-(--ek-accent)" />
            {l('I understand this cannot be undone.', 'मैं समझता/समझती हूँ कि इसे वापस नहीं किया जा सकता।')}
          </label>
          {del.isError && <Alert>{errText(del.error, l('Failed to delete account. Please try again.', 'खाता नहीं हट सका। दोबारा कोशिश करें।'))}</Alert>}
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setConfirm(false)}>{l('Cancel', 'रद्द करें')}</Button>
            <Button variant="danger" disabled={!sure} isLoading={del.isPending} onClick={() => del.mutate()}>
              {l('Delete permanently', 'स्थायी रूप से हटाएँ')}
            </Button>
          </div>
        </div>
      </Modal>
    </RolePage>
  );
};
