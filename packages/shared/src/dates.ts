/**
 * Calendar-day helpers for service-due dates.
 *
 * A due date is a CALENDAR DAY ("2027-06-18"), not an instant, so none of
 * this touches time zones: the strings are parsed as plain y/m/d numbers.
 */
import { DUE_SOON_DAYS } from './policy.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** Today in the device's local calendar as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isISODate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
}

/**
 * Adds whole months, clamping to the end of a shorter month:
 * 31 Aug + 6 months = 28 Feb (not 3 March).
 */
export function addMonthsISO(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, lastDay))}`;
}

/** Whole days from a to b (positive when b is later). */
export function daysBetweenISO(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export type DueKind = 'overdue' | 'soon' | 'later';

/**
 * overdue: the date has passed. soon: today up to DUE_SOON_DAYS ahead
 * (these get the amber badge). later: further away. `days` is positive for
 * days remaining and negative for days overdue.
 */
export function dueState(dueISO: string, today: string = todayISO()): { kind: DueKind; days: number } {
  const days = daysBetweenISO(today, dueISO);
  if (days < 0) return { kind: 'overdue', days };
  return { kind: days <= DUE_SOON_DAYS ? 'soon' : 'later', days };
}
