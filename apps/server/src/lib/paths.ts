/**
 * Finds the repo root, so that relative paths mean the same thing wherever
 * a command is run from.
 *
 * This matters: npm workspace scripts run with the cwd set to the workspace
 * (apps/server), while scripts/backup.mjs runs from the repo root. Without
 * this, DB_PATH=data/app.db would point at two different files and the
 * backup would quietly snapshot an empty database.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function looksLikeRoot(dir: string): boolean {
  const pkg = path.join(dir, 'package.json');
  if (!existsSync(pkg)) return false;
  try {
    // The root package.json is the one that declares the workspaces.
    return Array.isArray(JSON.parse(readFileSync(pkg, 'utf8')).workspaces);
  } catch {
    return false;
  }
}

function findRepoRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 10; i++) {
    if (looksLikeRoot(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // Fall back to the cwd rather than throwing - a misplaced data dir is
  // recoverable, a server that will not boot is not.
  return process.cwd();
}

export const REPO_ROOT = findRepoRoot();

/** Resolves a configured path against the repo root, not the cwd. */
export function fromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}
