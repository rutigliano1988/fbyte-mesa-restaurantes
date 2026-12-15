import { LANDING } from './content';

export type ContactLink = { kind: 'whatsapp' | 'email'; label: string; href: string };

/** wa.me con el mensaje ya escrito. Un móvil español de 9 cifras sin prefijo lleva el 34. */
export function whatsappHref(phone: string, text: string): string | null {
  const digits = phone.replace(/\D/g, '');
  const full = digits.length === 9 ? `34${digits}` : digits;
  if (full.length < 10) return null;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function mailtoHref(email: string, subject: string): string | null {
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return `mailto:${clean}?subject=${encodeURIComponent(subject)}`;
}

/** Los botones de contacto que salen: sin dato, sin botón. */
export function contactLinks(contact: { whatsapp: string; email: string }): ContactLink[] {
  const c = LANDING.contact;
  const out: ContactLink[] = [];
  const wa = whatsappHref(contact.whatsapp, c.whatsappMessage);
  if (wa) out.push({ kind: 'whatsapp', label: c.whatsappLabel, href: wa });
  const mail = mailtoHref(contact.email, c.emailSubject);
  if (mail) out.push({ kind: 'email', label: c.emailLabel, href: mail });
  return out;
}
