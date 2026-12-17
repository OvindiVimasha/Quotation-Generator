/**
 * Admin CLI - run on the server, by you.
 *
 * There is no SMS and no e-mail, so a technician who forgets their 6-digit
 * PIN cannot reset it themselves. This is the recovery path.
 *
 *   npm run admin --workspace=apps/server -- list
 *   npm run admin --workspace=apps/server -- reset-pin 0771234567
 *   npm run admin --workspace=apps/server -- reset-pin 0771234567 --pin 482913
 *   npm run admin --workspace=apps/server -- unlock 0771234567
 *   npm run admin --workspace=apps/server -- set-plan 0771234567 pro
 *   npm run admin --workspace=apps/server -- show 0771234567
 *
 * A PIN reset bumps token_version, which logs that technician out of every
 * device immediately. Tell them the new PIN over the phone, and tell them
 * to change it. (Changing it in-app arrives with the settings screen.)
 */
import { randomInt } from 'node:crypto';
import { checkPin, PIN_LENGTH } from '@qg/shared';
import { getDb, closeDb } from './db/index.js';
import { normalizePhone, formatPhoneLocal } from './lib/phone.js';
import { hashPin } from './lib/auth.js';

const [, , command, ...rest] = process.argv;

function flag(name: string): string | undefined {
  const i = rest.indexOf('--' + name);
  return i >= 0 ? rest[i + 1] : undefined;
}

/** Cryptographically random, and never one of the weak PINs we reject. */
function generatePin(): string {
  for (;;) {
    let pin = '';
    for (let i = 0; i < PIN_LENGTH; i++) pin += randomInt(0, 10);
    if (!checkPin(pin)) return pin;
  }
}

function findTech(phoneArg: string | undefined) {
  if (!phoneArg) {
    console.error('error: a phone number is required');
    process.exit(1);
  }
  const phone = normalizePhone(phoneArg);
  if (!phone.ok) {
    console.error(`error: "${phoneArg}" is not a valid Sri Lankan phone number`);
    process.exit(1);
  }
  const tech = getDb()
    .prepare('SELECT id, phone, name, business_name, plan, token_version, created_at FROM technician WHERE phone = ?')
    .get(phone.phone) as
    | { id: string; phone: string; name: string; business_name: string | null;
        plan: string; token_version: number; created_at: number }
    | undefined;

  if (!tech) {
    console.error(`error: no technician with phone ${formatPhoneLocal(phone.phone)}`);
    process.exit(1);
  }
  return tech;
}

function usage(): never {
  console.log(`
Quote Generator - admin

  list                          every technician
  show <phone>                  one technician, with devices and quote count
  reset-pin <phone> [--pin N]   set a new PIN (generated if not given)
  unlock <phone>                clear a login lockout
  set-plan <phone> <free|pro>   change the plan

Phone numbers in any form: 0771234567, +94771234567, 077 123 4567
`);
  process.exit(1);
}

async function main() {
  const db = getDb();

  switch (command) {
    case 'list': {
      const rows = db
        .prepare('SELECT phone, name, plan, created_at FROM technician ORDER BY created_at')
        .all() as { phone: string; name: string; plan: string; created_at: number }[];

      if (!rows.length) {
        console.log('no technicians yet');
        break;
      }
      console.log(`${'PHONE'.padEnd(13)} ${'NAME'.padEnd(22)} ${'PLAN'.padEnd(5)} JOINED`);
      for (const r of rows) {
        console.log(
          `${formatPhoneLocal(r.phone).padEnd(13)} ${r.name.slice(0, 22).padEnd(22)} ` +
          `${r.plan.padEnd(5)} ${new Date(r.created_at).toISOString().slice(0, 10)}`,
        );
      }
      console.log(`\n${rows.length} technician(s)`);
      break;
    }

    case 'show': {
      const tech = findTech(rest[0]);
      const devices = db
        .prepare('SELECT code, last_seen_at FROM device WHERE technician_id = ? ORDER BY last_seen_at DESC')
        .all(tech.id) as { code: string; last_seen_at: number }[];
      const quotes = db
        .prepare('SELECT COUNT(*) c FROM quote WHERE technician_id = ? AND deleted_at IS NULL')
        .get(tech.id) as { c: number };
      const lock = db
        .prepare('SELECT failed_count, locked_until FROM login_attempt WHERE phone = ?')
        .get(tech.phone) as { failed_count: number; locked_until: number | null } | undefined;

      console.log(`name      ${tech.name}`);
      console.log(`business  ${tech.business_name ?? '-'}`);
      console.log(`phone     ${formatPhoneLocal(tech.phone)}`);
      console.log(`plan      ${tech.plan}`);
      console.log(`quotes    ${quotes.c}`);
      console.log(`devices   ${devices.length ? devices.map((d) => d.code).join(', ') : '-'}`);
      if (lock?.locked_until && lock.locked_until > Date.now()) {
        console.log(`LOCKED    until ${new Date(lock.locked_until).toLocaleString()} ` +
                    `(${lock.failed_count} failed attempts)`);
      }
      break;
    }

    case 'reset-pin': {
      const tech = findTech(rest[0]);
      const given = flag('pin');

      if (given) {
        const problem = checkPin(given);
        if (problem) {
          console.error(
            `error: that PIN is rejected (${problem}). ` +
            `It must be ${PIN_LENGTH} digits and not an obvious sequence.`,
          );
          process.exit(1);
        }
      }
      const pin = given ?? generatePin();
      const hash = await hashPin(pin);

      // Bumping token_version revokes every token this technician holds.
      db.prepare(
        'UPDATE technician SET pin_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?',
      ).run(hash, Date.now(), tech.id);
      db.prepare('DELETE FROM login_attempt WHERE phone = ?').run(tech.phone);

      console.log(`PIN reset for ${tech.name} (${formatPhoneLocal(tech.phone)})`);
      console.log(`\n    new PIN:  ${pin}\n`);
      console.log('They are now signed out on every device and must log in again.');
      console.log('Give them this PIN by voice, not in writing, and ask them to change it.');
      break;
    }

    case 'unlock': {
      const tech = findTech(rest[0]);
      const info = db.prepare('DELETE FROM login_attempt WHERE phone = ?').run(tech.phone);
      console.log(
        info.changes
          ? `unlocked ${formatPhoneLocal(tech.phone)}`
          : `${formatPhoneLocal(tech.phone)} was not locked`,
      );
      break;
    }

    case 'set-plan': {
      const tech = findTech(rest[0]);
      const plan = rest[1];
      if (plan !== 'free' && plan !== 'pro') {
        console.error('error: plan must be "free" or "pro"');
        process.exit(1);
      }
      db.prepare('UPDATE technician SET plan = ?, updated_at = ? WHERE id = ?')
        .run(plan, Date.now(), tech.id);
      console.log(`${formatPhoneLocal(tech.phone)} is now on the ${plan} plan`);
      break;
    }

    default:
      usage();
  }

  closeDb();
}

main().catch((e) => {
  console.error('admin failed:', e instanceof Error ? e.message : e);
  closeDb();
  process.exit(1);
});
