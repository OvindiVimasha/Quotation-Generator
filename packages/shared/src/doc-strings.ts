/**
 * Text used on the customer-facing PDF and the public approval page.
 * These are rendered on the SERVER, so they live here rather than in the
 * app's translation files. Placeholders look like {date} and are filled
 * with fillDoc().
 */
import type { Lang } from './types.js';

export interface DocStrings {
  quote: string; number: string; date: string; customer: string; preparedBy: string;
  item: string; qty: string; rate: string; amount: string;
  subtotal: string; discount: string; total: string; note: string; validUntil: string;
  call: string; approve: string; decline: string; yourName: string;
  approvedTitle: string; approvedBody: string; declinedTitle: string; declinedBody: string;
  approvedOn: string; declinedOn: string;
  expiredTitle: string; expiredBody: string; notFoundTitle: string; notFoundBody: string;
  downloadPdf: string; language: string; tooMany: string; failed: string;
  confirmDecline: string; pleaseWait: string; reviewPrompt: string;
  /** WhatsApp message to the customer. {customer} {number} {who} {total} {link} */
  waQuote: string;
  /** "You can change your answer until {date}." */
  /** Service reminder. {customer} {who} {service} {date} */
  waReminder: string; svcAc: string; svcAcDeep: string; svcPlumbing: string; svcOther: string;
  changeHint: string; approveInstead: string; declineInstead: string; lockedHint: string;
}

export const DOC_STRINGS: Record<Lang, DocStrings> = {
  en: {
    quote: 'Quote', number: 'Quote no.', date: 'Date', customer: 'Customer', preparedBy: 'Prepared by',
    item: 'Item', qty: 'Qty', rate: 'Rate', amount: 'Amount',
    subtotal: 'Subtotal', discount: 'Discount', total: 'Total', note: 'Note', validUntil: 'Valid until',
    call: 'Call', approve: 'Approve quote', decline: 'Decline', yourName: 'Your name (optional)',
    approvedTitle: 'Quote approved', approvedBody: 'Thank you. The technician has been told you approved this quote.',
    declinedTitle: 'Quote declined', declinedBody: 'The technician has been told you declined this quote.',
    approvedOn: 'Approved on {date}', declinedOn: 'Declined on {date}',
    expiredTitle: 'This quote has expired', expiredBody: 'Please contact {who} for a new quote.',
    notFoundTitle: 'Quote not found', notFoundBody: 'This link is not valid. Please check the link you were sent.',
    downloadPdf: 'Download PDF', language: 'Language',
    tooMany: 'Too many requests. Please wait a moment and try again.',
    failed: 'Something went wrong. Please try again.',
    confirmDecline: 'Decline this quote?', pleaseWait: 'Please wait…',
    reviewPrompt: 'Please review this quote, then tap Approve or Decline.',
    waReminder: 'Hello {customer}, this is {who}. Your {service} is due around {date}. Reply here and we will book a time that suits you.',
    svcAc: 'AC service', svcAcDeep: 'AC deep clean', svcPlumbing: 'plumbing check', svcOther: 'service',
    changeHint: 'You can change your answer until {date}.', approveInstead: 'Approve instead', declineInstead: 'Decline instead',
    lockedHint: 'The work has been completed, so this answer can no longer be changed.',
    waQuote: 'Hello {customer}, here is your quote {number} from {who}: {total}. You can view it and approve it here: {link}',
  },
  si: {
    quote: 'මිල ගණන', number: 'මිල ගණන් අංකය', date: 'දිනය', customer: 'ගනුදෙනුකරු', preparedBy: 'සකස් කළේ',
    item: 'අයිතමය', qty: 'ප්‍රමාණය', rate: 'ඒකක මිල', amount: 'මුදල',
    subtotal: 'උප එකතුව', discount: 'වට්ටම', total: 'මුළු එකතුව', note: 'සටහන', validUntil: 'වලංගු දිනය',
    call: 'අමතන්න', approve: 'මිල ගණන අනුමත කරන්න', decline: 'ප්‍රතික්ෂේප කරන්න', yourName: 'ඔබේ නම (අත්‍යවශ්‍ය නොවේ)',
    approvedTitle: 'මිල ගණන අනුමතයි', approvedBody: 'ස්තූතියි. ඔබ මෙය අනුමත කළ බව කාර්මිකයාට දන්වා ඇත.',
    declinedTitle: 'මිල ගණන ප්‍රතික්ෂේප කර ඇත', declinedBody: 'ඔබ මෙය ප්‍රතික්ෂේප කළ බව කාර්මිකයාට දන්වා ඇත.',
    approvedOn: '{date} දින අනුමත කරන ලදී', declinedOn: '{date} දින ප්‍රතික්ෂේප කරන ලදී',
    expiredTitle: 'මෙම මිල ගණන කල් ඉකුත් වී ඇත', expiredBody: 'නව මිල ගණනක් සඳහා {who} අමතන්න.',
    notFoundTitle: 'මිල ගණන හමු නොවීය', notFoundBody: 'මෙම සබැඳිය වලංගු නොවේ. ඔබට එවූ සබැඳිය පරීක්ෂා කරන්න.',
    downloadPdf: 'PDF බාගන්න', language: 'භාෂාව',
    tooMany: 'ඉල්ලීම් වැඩියි. මොහොතකින් නැවත උත්සාහ කරන්න.',
    failed: 'යම් දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.',
    confirmDecline: 'මෙම මිල ගණන ප්‍රතික්ෂේප කරන්නද?', pleaseWait: 'කරුණාකර රැඳී සිටින්න…',
    reviewPrompt: 'කරුණාකර මෙම මිල ගණන පරීක්ෂා කර අනුමත කරන්න හෝ ප්‍රතික්ෂේප කරන්න.',
    waReminder: 'ආයුබෝවන් {customer}, මෙය {who}. ඔබේ {service} {date} දිනට පමණ කල් පිරේ. ඔබට ගැලපෙන වේලාවක් වෙන් කිරීමට මෙහිම පිළිතුරු දෙන්න.',
    svcAc: 'වායු සමීකරණ සේවාව', svcAcDeep: 'වායු සමීකරණ ගැඹුරු පිරිසිදු කිරීම', svcPlumbing: 'ජල නල පරීක්ෂාව', svcOther: 'සේවාව',
    changeHint: 'ඔබට {date} දක්වා ඔබේ පිළිතුර වෙනස් කළ හැක.', approveInstead: 'ඒ වෙනුවට අනුමත කරන්න', declineInstead: 'ඒ වෙනුවට ප්‍රතික්ෂේප කරන්න',
    lockedHint: 'වැඩය අවසන් කර ඇති බැවින් මෙම පිළිතුර තවදුරටත් වෙනස් කළ නොහැක.',
    waQuote: 'ආයුබෝවන් {customer}, {who} වෙතින් ඔබේ මිල ගණන {number}: {total}. එය බලා අනුමත කිරීමට: {link}',
  },
  ta: {
    quote: 'மேற்கோள்', number: 'மேற்கோள் எண்', date: 'தேதி', customer: 'வாடிக்கையாளர்', preparedBy: 'தயாரித்தவர்',
    item: 'பொருள்', qty: 'அளவு', rate: 'விலை', amount: 'தொகை',
    subtotal: 'துணை மொத்தம்', discount: 'தள்ளுபடி', total: 'மொத்தம்', note: 'குறிப்பு', validUntil: 'செல்லுபடியாகும் தேதி',
    call: 'அழைக்க', approve: 'மேற்கோளை ஒப்புக்கொள்', decline: 'நிராகரி', yourName: 'உங்கள் பெயர் (விருப்பத்தேர்வு)',
    approvedTitle: 'மேற்கோள் ஒப்புக்கொள்ளப்பட்டது', approvedBody: 'நன்றி. நீங்கள் ஒப்புக்கொண்டதை தொழில்நுட்பவியலாளருக்குத் தெரிவித்துவிட்டோம்.',
    declinedTitle: 'மேற்கோள் நிராகரிக்கப்பட்டது', declinedBody: 'நீங்கள் நிராகரித்ததை தொழில்நுட்பவியலாளருக்குத் தெரிவித்துவிட்டோம்.',
    approvedOn: '{date} அன்று ஒப்புக்கொள்ளப்பட்டது', declinedOn: '{date} அன்று நிராகரிக்கப்பட்டது',
    expiredTitle: 'இந்த மேற்கோள் காலாவதியாகிவிட்டது', expiredBody: 'புதிய மேற்கோளுக்கு {who} ஐத் தொடர்பு கொள்ளவும்.',
    notFoundTitle: 'மேற்கோள் கிடைக்கவில்லை', notFoundBody: 'இந்த இணைப்பு செல்லாது. உங்களுக்கு அனுப்பிய இணைப்பைச் சரிபார்க்கவும்.',
    downloadPdf: 'PDF பதிவிறக்கு', language: 'மொழி',
    tooMany: 'அதிகக் கோரிக்கைகள். சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.',
    failed: 'ஏதோ தவறு நடந்தது. மீண்டும் முயற்சிக்கவும்.',
    confirmDecline: 'இந்த மேற்கோளை நிராகரிக்கவா?', pleaseWait: 'காத்திருக்கவும்…',
    reviewPrompt: 'இந்த மேற்கோளைப் பார்த்து ஒப்புக்கொள்ளவும் அல்லது நிராகரிக்கவும்.',
    waReminder: 'வணக்கம் {customer}, இது {who}. உங்கள் {service} {date} அளவில் செய்யவேண்டிய நேரம். உங்களுக்கு ஏற்ற நேரத்தை ஒதுக்க இங்கே பதிலளிக்கவும்.',
    svcAc: 'குளிரூட்டி சேவை', svcAcDeep: 'குளிரூட்டி ஆழமான சுத்தம்', svcPlumbing: 'குழாய் பரிசோதனை', svcOther: 'சேவை',
    changeHint: '{date} வரை உங்கள் பதிலை மாற்றலாம்.', approveInstead: 'அதற்குப் பதிலாக ஒப்புக்கொள்', declineInstead: 'அதற்குப் பதிலாக நிராகரி',
    lockedHint: 'வேலை முடிந்துவிட்டதால் இந்தப் பதிலை இனி மாற்ற முடியாது.',
    waQuote: 'வணக்கம் {customer}, {who} அனுப்பிய உங்கள் மேற்கோள் {number}: {total}. பார்த்து ஒப்புக்கொள்ள: {link}',
  },
};

/** Fills {placeholders} in a string. Unknown placeholders are left as-is. */
export function fillDoc(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m));
}

/** "31/12/2026". Numeric on purpose - see the app's date formatter. */
export function formatDateDMY(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Quantity stored in thousandths -> "1.5" */
export function formatQtyMilli(milli: number): string {
  return String(milli / 1000);
}

/** Public quote tokens are 22 Crockford base32 characters. */
export const PUBLIC_TOKEN_RE = /^[0-9A-HJKMNP-TV-Z]{22}$/;
