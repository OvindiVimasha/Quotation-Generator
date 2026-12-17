/**
 * Pure helpers for the "send to customer" step.
 */
import { DOC_STRINGS, fillDoc, formatRs, toWaMe, type Lang } from '@qg/shared';

/** The customer-facing link. `lang` makes the page open in that language. */
export function publicLink(origin: string, token: string, lang: Lang): string {
  return `${origin.replace(/\/$/, '')}/q/${token}?lang=${lang}`;
}

/**
 * wa.me link with the message already typed in. If the customer has no
 * number the link has none either, and WhatsApp lets the technician pick a
 * contact. `phone` is canonical (+94...), which is what the app stores.
 */
export function whatsappUrl(opts: {
  phone: string | null; lang: Lang; customerName: string | null;
  number: string; who: string; totalCents: number; link: string;
}): string {
  const text = fillDoc(DOC_STRINGS[opts.lang].waQuote, {
    customer: opts.customerName ?? '',
    number: opts.number,
    who: opts.who,
    total: formatRs(opts.totalCents),
    link: opts.link,
  }).replace(/\s+,/g, ',').replace(/  +/g, ' ');
  const base = opts.phone ? `https://wa.me/${toWaMe(opts.phone)}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}
