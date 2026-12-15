// the shared users collection stores Indian mobiles the old site's way, as 10 digits
// ("9876543210"); the new site validated them as "+919876543210" and looked them up in that form, so an
// old-site user signing in on the new site got a second account. Lookups now try every form and new
// accounts are stored as 10 digits. (OTP challenges keep the +91 form; they are their own collection.)
export function localMobile(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

export function phoneVariants(phone) {
  const local = localMobile(phone);
  return [...new Set([local, `+91${local}`, `91${local}`, String(phone || "").trim()])].filter(Boolean);
}
