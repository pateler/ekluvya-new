/**
 * MIGRATION-NOTE (audit phase 4): admin console "Teacher and parent accounts" (/admin/dashboard/staff).
 * Creates teacher/parent username logins (teacher: one class; parent: linked students), resets a password and
 * disables or enables an account. A generated password is shown once, in a dialog, and is never stored here.
 * Accounts that asked for a reset from the login page are flagged. Strings [en, hi].
 */
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Plus, UserPlus } from 'lucide-react';
import { createStaffAccount, listStaffAccounts, resetStaffPassword, setStaffDisabled, type NewStaffAccount, type StaffAccount } from '@/api/roles';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { FIELD, Field } from '@/components/ui/Kit';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { Alert, errText, useL } from '@/pages/account/ui';

const KEY = ['staff-accounts'];
const USERNAME_RE = /^[a-z0-9._]{4,32}$/;

/** "Shown once" dialog for a generated password. */
const PasswordOnce: React.FC<{ shown: { username: string; password: string } | null; onClose: () => void }> = ({ shown, onClose }) => {
  const l = useL();
  const copy = async () => {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.password);
      toast(l('Password copied', 'पासवर्ड कॉपी हुआ'), 'success');
    } catch {
      toast(l('Copy failed: select the password and copy it', 'कॉपी नहीं हुआ: पासवर्ड चुनकर कॉपी करें'), 'error');
    }
  };
  return (
    <Modal
      open={!!shown}
      onClose={onClose}
      title={l('Temporary password', 'अस्थायी पासवर्ड')}
      description={l(
        'Share it with the account holder privately. It is shown only now; they must change it at first sign-in.',
        'इसे खाताधारक को निजी तौर पर दें। यह सिर्फ़ अभी दिखेगा; पहली बार लॉग इन पर इसे बदलना होगा।',
      )}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => void copy()}>
            <Copy className="h-4 w-4" aria-hidden="true" /> {l('Copy password', 'पासवर्ड कॉपी करें')}
          </Button>
          <Button onClick={onClose}>{l('Done', 'हो गया')}</Button>
        </div>
      }
    >
      {shown && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">{l('Username', 'यूज़रनेम')}</dt>
          <dd className="font-semibold text-ink">{shown.username}</dd>
          <dt className="text-muted">{l('Password', 'पासवर्ड')}</dt>
          <dd>
            <code className="select-all rounded-lg bg-surface-2 px-2 py-1 font-mono text-base text-ink">{shown.password}</code>
          </dd>
        </dl>
      )}
    </Modal>
  );
};

const CreateForm: React.FC<{ onCreated: (r: { username: string; password: string }) => void; onCancel: () => void }> = ({ onCreated, onCancel }) => {
  const l = useL();
  const qc = useQueryClient();
  const [f, setF] = useState({ role: 'teacher' as 'teacher' | 'parent', firstName: '', lastName: '', username: '', phone: '', schoolCode: '', classLevel: '', section: '', subjectName: '', students: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: '' })));
  const m = useMutation({
    mutationFn: (body: NewStaffAccount) => createStaffAccount(body),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: KEY });
      onCreated({ username: r.account.username, password: r.password });
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const username = f.username.trim().toLowerCase();
    const errs: Record<string, string> = {};
    if (!f.firstName.trim()) errs.firstName = l('Enter the first name.', 'पहला नाम डालें।');
    if (!USERNAME_RE.test(username)) errs.username = l('4–32 lower-case letters, digits, dots or underscores.', '4–32 छोटे अक्षर, अंक, बिंदु या अंडरस्कोर।');
    if (f.phone && !/^[6-9]\d{9}$/.test(f.phone)) errs.phone = l('Enter a valid 10-digit mobile number.', 'सही 10 अंकों का मोबाइल नंबर डालें।');
    const tokens = f.students.split(/[\s,;]+/).filter(Boolean);
    const studentIds = tokens.filter((x) => /^[a-f0-9]{24}$/i.test(x));
    const studentPhones = tokens.filter((x) => /^[6-9]\d{9}$/.test(x));
    if (f.role === 'teacher' && !f.schoolCode.trim()) errs.schoolCode = l('Enter the school code.', 'स्कूल कोड डालें।');
    if (f.role === 'teacher' && !f.classLevel.trim()) errs.classLevel = l('Enter the class.', 'कक्षा डालें।');
    if (f.role === 'parent' && !studentIds.length && !studentPhones.length)
      errs.students = l('Add at least one student id or mobile number.', 'कम से कम एक विद्यार्थी आईडी या मोबाइल नंबर डालें।');
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    m.mutate({
      role: f.role,
      firstName: f.firstName.trim(),
      lastName: f.lastName.trim() || undefined,
      username,
      phone: f.phone || undefined,
      ...(f.role === 'teacher'
        ? { teacher: { schoolCode: f.schoolCode.trim(), classLevel: f.classLevel.trim(), section: f.section.trim() || undefined, subjectName: f.subjectName.trim() || undefined } }
        : { parent: { studentIds, studentPhones } }),
    });
  };
  const text = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <Field id={`sa-${k}`} label={label} error={errors[k] || undefined} hint={hint}>
      <input className={FIELD} value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} />
    </Field>
  );
  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl border border-line bg-surface p-4 sm:p-6" noValidate aria-labelledby="sa-create-title">
      <h2 id="sa-create-title" className="text-lg font-semibold text-ink">
        {l('New teacher or parent login', 'नया शिक्षक या अभिभावक लॉग इन')}
      </h2>
      <fieldset>
        <legend className="text-xs font-semibold text-ink">{l('Account type', 'खाते का प्रकार')}</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          {(['teacher', 'parent'] as const).map((r) => (
            <label key={r} className="flex min-h-tap items-center gap-2 text-sm text-ink">
              <input type="radio" name="sa-role" value={r} checked={f.role === r} onChange={() => set('role', r)} className="h-4 w-4 accent-(--ek-accent)" />
              {r === 'teacher' ? l('Teacher', 'शिक्षक') : l('Parent', 'अभिभावक')}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {text('firstName', l('First name', 'पहला नाम'), { autoComplete: 'off' })}
        {text('lastName', l('Last name (optional)', 'उपनाम (वैकल्पिक)'), { autoComplete: 'off' })}
        {text('username', l('Username', 'यूज़रनेम'), { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, maxLength: 32 }, l('Lower-case letters, digits, dots, underscores.', 'छोटे अक्षर, अंक, बिंदु, अंडरस्कोर।'))}
        {text('phone', l('Mobile number (optional)', 'मोबाइल नंबर (वैकल्पिक)'), { inputMode: 'numeric', maxLength: 10, autoComplete: 'off' })}
      </div>
      {f.role === 'teacher' ? (
        <div className="grid gap-4 sm:grid-cols-4">
          {text('schoolCode', l('School code', 'स्कूल कोड'))}
          {text('classLevel', l('Class', 'कक्षा'), { maxLength: 20 })}
          {text('section', l('Section (optional)', 'सेक्शन (वैकल्पिक)'), { maxLength: 10 })}
          {text('subjectName', l('Subject (optional)', 'विषय (वैकल्पिक)'), { maxLength: 40 })}
        </div>
      ) : (
        <Field
          id="sa-students"
          label={l('Children (student ids or mobile numbers)', 'बच्चे (विद्यार्थी आईडी या मोबाइल नंबर)')}
          error={errors.students || undefined}
          hint={l('Separate with commas or new lines. Up to 10.', 'कॉमा या नई लाइन से अलग करें। अधिकतम 10।')}
        >
          <textarea className={`${FIELD} min-h-24`} value={f.students} onChange={(e) => set('students', e.target.value)} />
        </Field>
      )}
      {m.isError && <Alert>{errText(m.error, l('Could not create the account.', 'खाता नहीं बन सका।'))}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {l('Cancel', 'रद्द करें')}
        </Button>
        <Button type="submit" isLoading={m.isPending}>
          <UserPlus className="h-4 w-4" aria-hidden="true" /> {l('Create login', 'लॉग इन बनाएँ')}
        </Button>
      </div>
    </form>
  );
};

export const StaffAccountsTab: React.FC = () => {
  const l = useL();
  const qc = useQueryClient();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [shown, setShown] = useState<{ username: string; password: string } | null>(null);
  const list = useQuery({ queryKey: [...KEY, role, q, page], queryFn: () => listStaffAccounts({ role: role || undefined, q: q || undefined, page }) });
  const reset = useMutation({
    mutationFn: (a: StaffAccount) => resetStaffPassword(a.id),
    onSuccess: (r) => (setShown({ username: r.account.username, password: r.password }), qc.invalidateQueries({ queryKey: KEY })),
    onError: (e) => toast(errText(e, l('Could not reset the password.', 'पासवर्ड रीसेट नहीं हुआ।')), 'error'),
  });
  const toggle = useMutation({
    mutationFn: (a: StaffAccount) => setStaffDisabled(a.id, !a.disabled),
    onSuccess: (r) => (toast(r.account.disabled ? l('Account disabled', 'खाता बंद किया गया') : l('Account enabled', 'खाता चालू किया गया'), 'success'), qc.invalidateQueries({ queryKey: KEY })),
    onError: (e) => toast(errText(e, l('Could not update the account.', 'खाता अपडेट नहीं हुआ।')), 'error'),
  });

  const roleText = (r: StaffAccount) => (r.role === 'teacher' ? l('Teacher', 'शिक्षक') : l('Parent', 'अभिभावक'));
  const linksText = (r: StaffAccount) =>
    r.role === 'teacher'
      ? (r.classes ?? []).map((c) => `${c.school} · ${l('Class', 'कक्षा')} ${c.classLevel}${c.section ? `-${c.section}` : ''}${c.subject ? ` · ${c.subject}` : ''}`).join(', ') || '—'
      : l(`${r.children ?? 0} linked`, `${r.children ?? 0} जुड़े`);
  const cols: Column<StaffAccount>[] = [
    { key: 'name', header: l('Name', 'नाम'), value: (r) => r.name, sortable: true },
    { key: 'username', header: l('Username', 'यूज़रनेम'), value: (r) => r.username, sortable: true },
    { key: 'role', header: l('Type', 'प्रकार'), value: roleText, render: roleText, sortable: true },
    { key: 'links', header: l('Class / children', 'कक्षा / बच्चे'), value: linksText, render: linksText }, // DataTable shows render, sorts by value
    {
      key: 'status',
      header: l('Status', 'स्थिति'),
      value: (r) => (r.disabled ? 'disabled' : r.lockedUntil ? 'locked' : 'active'),
      render: (r) => (
        <span className="flex flex-wrap gap-1">
          {r.disabled ? <Badge tone="danger">{l('Disabled', 'बंद')}</Badge> : <Badge tone="success">{l('Active', 'चालू')}</Badge>}
          {r.lockedUntil && <Badge tone="warning">{l('Locked', 'लॉक')}</Badge>}
          {r.mustChangePassword && <Badge>{l('Temporary password', 'अस्थायी पासवर्ड')}</Badge>}
          {r.resetRequested && <Badge tone="warning">{l('Reset requested', 'रीसेट का अनुरोध')}</Badge>}
          {r.isSample && <Badge>{l('Demo', 'डेमो')}</Badge>}
        </span>
      ),
    },
    {
      key: 'actions',
      header: l('Actions', 'कार्य'),
      value: () => '',
      render: (r) => (
        <span className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            isLoading={reset.isPending && reset.variables?.id === r.id}
            onClick={() => window.confirm(l(`Reset the password of ${r.username}? Their sessions end.`, `${r.username} का पासवर्ड रीसेट करें? उनके सभी सेशन बंद होंगे।`)) && reset.mutate(r)}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" /> {l('Reset password', 'पासवर्ड रीसेट')}
          </Button>
          <Button
            size="sm"
            variant={r.disabled ? 'secondary' : 'ghost'}
            isLoading={toggle.isPending && toggle.variables?.id === r.id}
            onClick={() =>
              window.confirm(r.disabled ? l(`Enable ${r.username}?`, `${r.username} चालू करें?`) : l(`Disable ${r.username}? They are signed out.`, `${r.username} बंद करें? वे लॉग आउट हो जाएँगे।`)) &&
              toggle.mutate(r)
            }
          >
            {r.disabled ? l('Enable', 'चालू करें') : l('Disable', 'बंद करें')}
          </Button>
        </span>
      ),
    },
  ];

  const data = list.data;
  return (
    <div className="space-y-6">
      {creating ? (
        <CreateForm onCreated={(r) => (setCreating(false), setShown(r))} onCancel={() => setCreating(false)} />
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-ink">
            {l('Type', 'प्रकार')}
            <select className={`${FIELD} mt-1 w-40`} value={role} onChange={(e) => (setRole(e.target.value), setPage(1))}>
              <option value="">{l('All', 'सभी')}</option>
              <option value="teacher">{l('Teachers', 'शिक्षक')}</option>
              <option value="parent">{l('Parents', 'अभिभावक')}</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink">
            {l('Search', 'खोजें')}
            <input type="search" className={`${FIELD} mt-1 w-56`} value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} placeholder={l('Name or username', 'नाम या यूज़रनेम')} />
          </label>
          <Button className="ml-auto" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> {l('New login', 'नया लॉग इन')}
          </Button>
        </div>
      )}
      {list.isLoading ? (
        <Skeleton className="h-64" />
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !data?.items.length ? (
        <EmptyState title={l('No teacher or parent logins yet', 'अभी कोई शिक्षक या अभिभावक लॉग इन नहीं')} body={l('Create one with "New login".', '"नया लॉग इन" से बनाएँ।')} />
      ) : (
        <>
          <DataTable caption={l('Teacher and parent accounts', 'शिक्षक और अभिभावक खाते')} rows={data.items} columns={cols} rowKey={(r) => r.id} pageSize={50} />
          {data.pagination.pages > 1 && (
            <nav className="flex items-center justify-end gap-2 text-sm" aria-label={l('Pages', 'पेज')}>
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {l('Previous', 'पिछला')}
              </Button>
              <span className="text-muted">
                {page} / {data.pagination.pages}
              </span>
              <Button size="sm" variant="ghost" disabled={page >= data.pagination.pages} onClick={() => setPage((p) => p + 1)}>
                {l('Next', 'अगला')}
              </Button>
            </nav>
          )}
        </>
      )}
      <PasswordOnce shown={shown} onClose={() => setShown(null)} />
    </div>
  );
};
