// PII masking for admin list views (DPDP data minimisation): enough to recognise a record, not to copy it.
export function maskPhone(phone) {
  const d = String(phone || "").replace(/\D/g, "").slice(-10);
  if (d.length < 6) return d ? "•".repeat(d.length) : "";
  return `${d.slice(0, 2)}${"•".repeat(d.length - 5)}${d.slice(-3)}`;
}

export function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!domain) return "";
  return `${user.slice(0, 1)}${"•".repeat(Math.max(user.length - 1, 2))}@${domain}`;
}
