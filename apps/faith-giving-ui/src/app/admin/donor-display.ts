export function displayPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  return /^1?\d{10}$/.test(digits)
    ? digits.slice(-10).replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')
    : value;
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const last = words.length > 1 ? words[words.length - 1] : '';
  return (
    (Array.from(words[0])[0] || '') + (Array.from(last)[0] || '')
  ).toUpperCase();
}

// Bypass the page's smooth scrolling when switching views or restoring a row.
export function restoreScroll(top: number) {
  window.scrollTo({ top, left: 0, behavior: 'instant' as ScrollBehavior });
}
