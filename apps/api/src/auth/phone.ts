/**
 * Normalise a phone number to E.164 ("+201001234567"). Egyptian local formats are accepted:
 * "01001234567", "0100 123 4567", "201001234567", "00201001234567". Returns null when invalid.
 */
export const normalizePhone = (input: string | undefined | null, defaultCountryCode = '20'): string | null => {
  if (!input) return null;
  let s = String(input).trim().replace(/[\s\-().]/g, '');
  // Arabic-Indic and Eastern Arabic-Indic digits → ASCII
  s = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (!s.startsWith('+')) {
    if (defaultCountryCode === '20' && /^01[0125]\d{8}$/.test(s)) s = `+20${s.slice(1)}`;
    // typed after the app's "+20" box, without the leading 0
    else if (defaultCountryCode === '20' && /^1[0125]\d{8}$/.test(s)) s = `+20${s}`;
    else if (defaultCountryCode === '20' && /^201[0125]\d{8}$/.test(s)) s = `+${s}`;
    else if (s.startsWith('0')) s = `+${defaultCountryCode}${s.slice(1)}`;
    else s = `+${s}`;
  }
  if (!/^\+[1-9]\d{6,14}$/.test(s)) return null;
  // Egyptian mobiles are exactly +20 1X XXXX XXXX
  if (s.startsWith('+201') && !/^\+201[0125]\d{8}$/.test(s)) return null;
  return s;
};

/** "+201001234567" → "+20 100 ••• 4567" for logs and messages. */
export const maskPhone = (phone: string) => (phone.length > 8 ? `${phone.slice(0, 6)}•••${phone.slice(-4)}` : '•••');
