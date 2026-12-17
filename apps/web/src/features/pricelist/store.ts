/**
 * Price list reads and writes. Every write goes through db/repo.ts so the
 * row is flagged for sync and gets a fresh updatedAt.
 */
import { uuidv7, type Lang, type PriceItem, type Trade } from '@qg/shared';
import { db } from '../../db/schema';
import { saveLocal, patchLocal, deleteLocal } from '../../db/repo';
import { refreshPending } from '../../sync/engine';
import { templatesForTrade, UNIT_LABEL } from './templates';

/** Live (not soft-deleted) items for one technician, in display order. */
export async function loadItems(technicianId: string): Promise<PriceItem[]> {
  const rows = await db.priceItems.where('technicianId').equals(technicianId).toArray();
  return rows
    .filter((r) => r.deletedAt == null)
    .sort((a, b) => a.sortIndex - b.sortIndex || a.name.localeCompare(b.name));
}

async function nextSortIndex(technicianId: string): Promise<number> {
  const rows = await db.priceItems.where('technicianId').equals(technicianId).toArray();
  return rows.reduce((max, r) => Math.max(max, r.sortIndex), -1) + 1;
}

export interface ItemInput {
  name: string;
  category: PriceItem['category'];
  trade: Trade;
  unit: string;
  priceCents: number;
}

export async function addItem(technicianId: string, input: ItemInput): Promise<void> {
  const item: PriceItem = {
    id: uuidv7(),
    technicianId,
    ...input,
    active: true,
    templateKey: null,
    sortIndex: await nextSortIndex(technicianId),
    updatedAt: Date.now(),
    deletedAt: null,
  };
  await saveLocal('priceItems', item);
}

export function updateItem(id: string, input: ItemInput): Promise<void> {
  return patchLocal('priceItems', id, { ...input });
}

/** "Hide" keeps the item but removes it from the quote builder's picker. */
export function setItemActive(id: string, active: boolean): Promise<void> {
  return patchLocal('priceItems', id, { active });
}

export function removeItem(id: string): Promise<void> {
  return deleteLocal('priceItems', id);
}

/**
 * Copies template items into the technician's list, in the given language.
 * Skips any template whose key already has a live item, so tapping the
 * button twice never duplicates anything. Returns how many were added.
 */
export async function seedTemplates(
  technicianId: string,
  trade: Trade,
  lang: Lang,
): Promise<number> {
  const existing = await loadItems(technicianId);
  const have = new Set(existing.map((i) => i.templateKey).filter(Boolean));
  let sort = await nextSortIndex(technicianId);
  const now = Date.now();
  const rows = templatesForTrade(trade)
    .filter((tpl) => !have.has(tpl.key))
    .map((tpl) => ({
      id: uuidv7(),
      technicianId,
      name: tpl.name[lang],
      category: tpl.category,
      trade: tpl.trade,
      unit: UNIT_LABEL[tpl.unit][lang],
      priceCents: Math.round(tpl.priceRs * 100),
      active: true,
      templateKey: tpl.key,
      sortIndex: sort++,
      updatedAt: now,
      deletedAt: null,
      _dirty: 1 as const,
      _rejected: null,
    }));

  // One transaction: the list appears all at once rather than flickering in
  // row by row, and a crash cannot leave half the templates behind.
  await db.priceItems.bulkPut(rows);
  await refreshPending();
  const added = rows.length;
  return added;
}
