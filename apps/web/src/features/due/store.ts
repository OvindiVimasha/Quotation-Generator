/**
 * Service-due: the follow-up visits that completed jobs generate.
 * Everything works offline; a reminder is just a wa.me link.
 */
import {
  uuidv7, addMonthsISO, todayISO, dueState, isISODate, DOC_STRINGS, fillDoc, formatDateDMY,
  toWaMe, SERVICE_INTERVALS_MONTHS, type Lang, type ServiceDue, type Trade,
} from '@qg/shared';
import { db } from '../../db/schema';
import { saveLocal, patchLocal } from '../../db/repo';
import { trySync } from '../../sync/engine';

export type FollowUpKind = 'ac_service' | 'ac_deep_clean' | 'plumbing_check';
export const FOLLOW_UP_KINDS: FollowUpKind[] = ['ac_service', 'ac_deep_clean', 'plumbing_check'];

export interface FollowUpSuggestion {
  kind: FollowUpKind;
  months: number;
  dueDate: string;
}

/**
 * Picks a sensible default from what the job actually was. A deep clean
 * comes round yearly, other AC work every 6 months, plumbing yearly. With
 * no usable items it falls back to the technician's own trade.
 */
export async function suggestFollowUp(quoteId: string, trade: Trade): Promise<FollowUpSuggestion> {
  const lines = (await db.quoteLines.where('quoteId').equals(quoteId).toArray()).filter((l) => l.deletedAt == null);
  const items = await db.priceItems.bulkGet(lines.map((l) => l.priceItemId ?? ''));
  const present = items.filter((i): i is NonNullable<typeof i> => !!i);

  let kind: FollowUpKind;
  if (present.some((i) => i.templateKey === 'ac_deep_clean')) kind = 'ac_deep_clean';
  else if (present.some((i) => i.trade === 'ac')) kind = 'ac_service';
  else if (present.some((i) => i.trade === 'plumbing')) kind = 'plumbing_check';
  else kind = trade === 'plumbing' ? 'plumbing_check' : 'ac_service';

  const months = SERVICE_INTERVALS_MONTHS[kind] ?? 6;
  return { kind, months, dueDate: addMonthsISO(todayISO(), months) };
}

export function monthsFor(kind: string): number {
  return SERVICE_INTERVALS_MONTHS[kind] ?? 6;
}

/** Creates the reminder row for a completed job. */
export async function createFollowUp(
  technicianId: string, customerId: string, jobId: string, kind: FollowUpKind, dueDate: string,
): Promise<ServiceDue> {
  if (!isISODate(dueDate)) throw new Error('bad_date');
  const row = await saveLocal<ServiceDue>('serviceDues', {
    id: uuidv7(), technicianId, customerId, jobId, dueDate, kind, status: 'pending',
    lastRemindedAt: null, updatedAt: Date.now(), deletedAt: null,
  });
  void trySync();
  return row;
}

/** Everything still to do (not done, not skipped), soonest first. */
export async function loadOpenDue(technicianId: string): Promise<ServiceDue[]> {
  const rows = await db.serviceDues.where('technicianId').equals(technicianId).toArray();
  return rows
    .filter((r) => r.deletedAt == null && (r.status === 'pending' || r.status === 'reminded'))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** How many need attention now: overdue or due within the "soon" window. */
export async function countNeedingAttention(technicianId: string): Promise<number> {
  const today = todayISO();
  return (await loadOpenDue(technicianId)).filter((r) => dueState(r.dueDate, today).kind !== 'later').length;
}

export const markReminded = (id: string) =>
  patchLocal('serviceDues', id, { status: 'reminded', lastRemindedAt: Date.now() }).then(() => void trySync());
export const markDone = (id: string) =>
  patchLocal('serviceDues', id, { status: 'done' }).then(() => void trySync());
export const skipDue = (id: string) =>
  patchLocal('serviceDues', id, { status: 'skipped' }).then(() => void trySync());
/** Undo for done / skipped: back to pending (or reminded if it had been). */
export const reopenDue = (id: string, wasReminded: boolean) =>
  patchLocal('serviceDues', id, { status: wasReminded ? 'reminded' : 'pending' }).then(() => void trySync());
export const rescheduleDue = (id: string, dueDate: string) => {
  if (!isISODate(dueDate)) return Promise.resolve();
  return patchLocal('serviceDues', id, { dueDate }).then(() => void trySync());
};

export function kindLabel(kind: string, lang: Lang): string {
  const s = DOC_STRINGS[lang];
  return kind === 'ac_service' ? s.svcAc : kind === 'ac_deep_clean' ? s.svcAcDeep
    : kind === 'plumbing_check' ? s.svcPlumbing : s.svcOther;
}

/**
 * The reminder as a wa.me link, in the technician's chosen language. With
 * no phone number the link has none and WhatsApp lets them pick a contact.
 */
export function reminderUrl(opts: {
  lang: Lang; phone: string | null; customerName: string; who: string; kind: string; dueDate: string;
}): string {
  const [y, m, d] = opts.dueDate.split('-').map(Number) as [number, number, number];
  const text = fillDoc(DOC_STRINGS[opts.lang].waReminder, {
    customer: opts.customerName,
    who: opts.who,
    service: kindLabel(opts.kind, opts.lang),
    date: formatDateDMY(new Date(y, m - 1, d).getTime()),
  });
  const base = opts.phone ? `https://wa.me/${toWaMe(opts.phone)}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}
