import React from 'react';

/** Account-step variant of AppFrame (login, OTP, sign-up, profile picker, device limit): centred FormCard. */
export const AuthLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex min-h-[calc(100vh-var(--ek-topbar))] items-center justify-center px-4 py-10">{children}</div>
);
