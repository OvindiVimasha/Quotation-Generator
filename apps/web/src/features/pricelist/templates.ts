/**
 * Starting price lists for AC and plumbing work.
 *
 * IMPORTANT: the prices are rough starting points, NOT market rates. Every
 * technician charges differently, and the first thing they should do is
 * edit them. They exist so the list is never empty on day one.
 *
 * Names are written out in all three languages and COPIED into the item at
 * the moment of seeding, in the language the app is showing. After that the
 * item is ordinary free text owned by the technician, so switching the app
 * language later does not rename their items.
 *
 * Prices are integer cents (see @qg/shared money.ts): 3500.00 -> 350000.
 */
import type { ItemCategory, Lang, Trade } from '@qg/shared';

export interface TemplateItem {
  /** Stable key, stored on the item so we never seed the same one twice. */
  key: string;
  trade: Exclude<Trade, 'both'>;
  category: ItemCategory;
  unit: 'job' | 'pc' | 'm';
  priceRs: number;
  name: Record<Lang, string>;
}

/** Unit labels, also copied into the item as plain text. */
export const UNIT_LABEL: Record<TemplateItem['unit'], Record<Lang, string>> = {
  job: { en: 'job', si: 'වැඩය', ta: 'வேலை' },
  pc: { en: 'pc', si: 'ඒකකය', ta: 'எண்' },
  m: { en: 'm', si: 'මී.', ta: 'மீ.' },
};

export const TEMPLATES: readonly TemplateItem[] = [
  // ------------------------------------------------------------------ AC --
  { key: 'ac_callout', trade: 'ac', category: 'service', unit: 'job', priceRs: 1500,
    name: { en: 'Call-out and inspection', si: 'පරීක්ෂා කිරීමේ ගාස්තුව', ta: 'பரிசோதனைக் கட்டணம்' } },
  { key: 'ac_service', trade: 'ac', category: 'service', unit: 'pc', priceRs: 3500,
    name: { en: 'Split AC general service', si: 'වායු සමීකරණ යන්ත්‍ර සේවාව (ස්ප්ලිට්)', ta: 'குளிரூட்டி பொது சேவை (ஸ்ப்ளிட்)' } },
  { key: 'ac_deep_clean', trade: 'ac', category: 'service', unit: 'pc', priceRs: 6500,
    name: { en: 'Split AC deep clean', si: 'වායු සමීකරණ ගැඹුරු පිරිසිදු කිරීම', ta: 'குளிரூட்டி ஆழமான சுத்தம்' } },
  { key: 'ac_gas_refill', trade: 'ac', category: 'service', unit: 'pc', priceRs: 8500,
    name: { en: 'Gas refill', si: 'ගෑස් නැවත පිරවීම', ta: 'வாயு நிரப்புதல்' } },
  { key: 'ac_leak_repair', trade: 'ac', category: 'service', unit: 'job', priceRs: 7500,
    name: { en: 'Gas leak repair', si: 'ගෑස් කාන්දු අලුත්වැඩියාව', ta: 'வாயு கசிவு பழுதுபார்ப்பு' } },
  { key: 'ac_install', trade: 'ac', category: 'service', unit: 'pc', priceRs: 15000,
    name: { en: 'Split AC installation', si: 'වායු සමීකරණ යන්ත්‍ර සවි කිරීම', ta: 'குளிரூட்டி பொருத்துதல்' } },
  { key: 'ac_removal', trade: 'ac', category: 'service', unit: 'pc', priceRs: 5000,
    name: { en: 'AC removal', si: 'වායු සමීකරණ යන්ත්‍ර ගලවා ගැනීම', ta: 'குளிரூட்டி கழற்றுதல்' } },
  { key: 'ac_pcb_repair', trade: 'ac', category: 'service', unit: 'job', priceRs: 12000,
    name: { en: 'Control board repair', si: 'පාලක පුවරු අලුත්වැඩියාව', ta: 'கட்டுப்பாட்டுப் பலகை பழுதுபார்ப்பு' } },
  { key: 'ac_capacitor', trade: 'ac', category: 'part', unit: 'pc', priceRs: 2500,
    name: { en: 'Capacitor', si: 'ධාරිත්‍රකය', ta: 'மின்தேக்கி' } },
  { key: 'ac_remote', trade: 'ac', category: 'part', unit: 'pc', priceRs: 1800,
    name: { en: 'Remote control', si: 'දුරස්ථ පාලකය', ta: 'ரிமோட் கண்ட்ரோல்' } },
  { key: 'ac_copper_pipe', trade: 'ac', category: 'part', unit: 'm', priceRs: 1800,
    name: { en: 'Copper pipe', si: 'තඹ නළය', ta: 'செப்புக் குழாய்' } },
  { key: 'ac_drain_pipe', trade: 'ac', category: 'part', unit: 'm', priceRs: 350,
    name: { en: 'Drain pipe', si: 'ජල බැස යන නළය', ta: 'வடிகால் குழாய்' } },

  // ------------------------------------------------------------ plumbing --
  { key: 'pl_callout', trade: 'plumbing', category: 'service', unit: 'job', priceRs: 1500,
    name: { en: 'Call-out and inspection', si: 'පරීක්ෂා කිරීමේ ගාස්තුව', ta: 'பரிசோதனைக் கட்டணம்' } },
  { key: 'pl_tap_replace', trade: 'plumbing', category: 'service', unit: 'pc', priceRs: 1200,
    name: { en: 'Tap replacement', si: 'කරාම මාරු කිරීම', ta: 'குழாய் (டேப்) மாற்றுதல்' } },
  { key: 'pl_leak_repair', trade: 'plumbing', category: 'service', unit: 'job', priceRs: 2500,
    name: { en: 'Pipe leak repair', si: 'නළ කාන්දු අලුත්වැඩියාව', ta: 'குழாய் கசிவு பழுதுபார்ப்பு' } },
  { key: 'pl_unblock', trade: 'plumbing', category: 'service', unit: 'job', priceRs: 3000,
    name: { en: 'Drain unblocking', si: 'අවහිරතා ඉවත් කිරීම', ta: 'அடைப்பு நீக்குதல்' } },
  { key: 'pl_toilet_repair', trade: 'plumbing', category: 'service', unit: 'job', priceRs: 2500,
    name: { en: 'Toilet repair', si: 'වැසිකිළි අලුත්වැඩියාව', ta: 'கழிப்பறை பழுதுபார்ப்பு' } },
  { key: 'pl_heater_install', trade: 'plumbing', category: 'service', unit: 'pc', priceRs: 4500,
    name: { en: 'Water heater installation', si: 'ජල රත්කරණ සවි කිරීම', ta: 'வெந்நீர் கொதிகலன் பொருத்துதல்' } },
  { key: 'pl_pump_repair', trade: 'plumbing', category: 'service', unit: 'job', priceRs: 5000,
    name: { en: 'Water pump repair', si: 'ජල පොම්ප අලුත්වැඩියාව', ta: 'நீர் பம்ப் பழுதுபார்ப்பு' } },
  { key: 'pl_tank_install', trade: 'plumbing', category: 'service', unit: 'pc', priceRs: 6000,
    name: { en: 'Water tank installation', si: 'ජල ටැංකි සවි කිරීම', ta: 'நீர்த் தொட்டி பொருத்துதல்' } },
  { key: 'pl_tap', trade: 'plumbing', category: 'part', unit: 'pc', priceRs: 1800,
    name: { en: 'Tap', si: 'කරාමය', ta: 'குழாய் (டேப்)' } },
  { key: 'pl_float_valve', trade: 'plumbing', category: 'part', unit: 'pc', priceRs: 1200,
    name: { en: 'Float valve', si: 'පාවෙන කපාටය', ta: 'மிதவை வால்வு' } },
  { key: 'pl_pvc_pipe', trade: 'plumbing', category: 'part', unit: 'm', priceRs: 450,
    name: { en: 'PVC pipe', si: 'PVC නළය', ta: 'PVC குழாய்' } },
  { key: 'pl_fittings', trade: 'plumbing', category: 'part', unit: 'pc', priceRs: 350,
    name: { en: 'Pipe fittings', si: 'නළ සවිකුරු', ta: 'குழாய் இணைப்பிகள்' } },
];

/** Templates relevant to a technician's trade ('both' gets everything). */
export function templatesForTrade(trade: Trade): TemplateItem[] {
  return TEMPLATES.filter((t) => trade === 'both' || t.trade === trade);
}
