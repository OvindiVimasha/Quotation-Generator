/**
 * Completed jobs. A job is the record that the work for an approved quote
 * was done. (Milestone 7 hangs the follow-up service reminder off it.)
 */
import { uuidv7, type Job } from '@qg/shared';
import { db } from '../../db/schema';
import { saveLocal, deleteLocal } from '../../db/repo';
import { trySync } from '../../sync/engine';

export async function loadJobForQuote(quoteId: string): Promise<Job | undefined> {
  const rows = await db.jobs.where('quoteId').equals(quoteId).toArray();
  return rows.find((j) => j.deletedAt == null);
}

/** One tap: marks the work done now. Does nothing if it is already done. */
export async function completeJob(technicianId: string, quoteId: string, customerId: string | null): Promise<Job> {
  const existing = await loadJobForQuote(quoteId);
  if (existing) return existing;
  const job = await saveLocal<Job>('jobs', {
    id: uuidv7(), technicianId, quoteId, customerId, completedAt: Date.now(), notes: null,
    updatedAt: Date.now(), deletedAt: null,
  });
  void trySync();
  return job;
}

/**
 * For a tap by mistake. The follow-up reminders that job created go with it,
 * so no one is reminded about work that was never done.
 */
export async function undoJob(jobId: string): Promise<void> {
  const dues = await db.serviceDues.filter((d) => d.jobId === jobId && d.deletedAt == null).toArray();
  for (const d of dues) await deleteLocal('serviceDues', d.id);
  await deleteLocal('jobs', jobId);
  void trySync();
}
