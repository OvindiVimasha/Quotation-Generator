import { uuidv7, normalizePhone, type Customer } from '@qg/shared';
import { db } from '../../db/schema';
import { saveLocal } from '../../db/repo';

export async function loadCustomers(technicianId: string): Promise<Customer[]> {
  const rows = await db.customers.where('technicianId').equals(technicianId).toArray();
  return rows
    .filter((c) => c.deletedAt == null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Edits a customer. Old quotes are NOT touched: each quote froze the name
 * and phone it was saved with, and that is what its PDF and public page show.
 */
export async function updateCustomer(
  id: string,
  input: { name: string; phone: string; address: string; notes: string },
): Promise<NewCustomerResult> {
  if (!input.name.trim()) return { ok: false, error: 'nameRequired' };
  let canonical: string | null = null;
  if (input.phone.trim()) {
    const p = normalizePhone(input.phone);
    if (!p.ok) return { ok: false, error: 'phoneInvalid' };
    canonical = p.phone;
  }
  const current = await db.customers.get(id);
  if (!current) return { ok: false, error: 'nameRequired' };
  const customer = await saveLocal<Customer>('customers', {
    ...current,
    name: input.name.trim(),
    phone: canonical,
    address: input.address.trim() || null,
    notes: input.notes.trim() || null,
  });
  return { ok: true, customer };
}

export type NewCustomerResult =
  | { ok: true; customer: Customer }
  | { ok: false; error: 'nameRequired' | 'phoneInvalid' };

/**
 * Creates a customer. The phone is optional, but if given it is stored in
 * the canonical +94XXXXXXXXX form - that is what the WhatsApp links in
 * milestone 5 need, and it stops "077..." and "+9477..." becoming two people.
 */
export async function addCustomer(
  technicianId: string,
  name: string,
  phone: string,
): Promise<NewCustomerResult> {
  if (!name.trim()) return { ok: false, error: 'nameRequired' };

  let canonical: string | null = null;
  if (phone.trim()) {
    const p = normalizePhone(phone);
    if (!p.ok) return { ok: false, error: 'phoneInvalid' };
    canonical = p.phone;
  }

  const customer = await saveLocal<Customer>('customers', {
    id: uuidv7(),
    technicianId,
    name: name.trim(),
    phone: canonical,
    address: null,
    notes: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deletedAt: null,
  });
  return { ok: true, customer };
}
