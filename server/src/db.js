// Tiny JSON "database".
// readDb() returns a fresh copy of the data; writeDb() saves the whole copy back.
// The file on disk is updated after every write so data survives a restart.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { newReferralCode } from './auth.js';

let state = null;
let saving = Promise.resolve();

async function load() {
  if (state) return;
  if (!existsSync(config.dbPath)) {
    throw new Error(`Database not found at ${config.dbPath}. Run "npm run seed" first.`);
  }
  state = JSON.parse(await readFile(config.dbPath, 'utf8'));
  const used = new Set(state.users.map((u) => u.referralCode).filter(Boolean));
  let changed = false;
  for (const u of state.users) {
    if (!u.referralCode) {
      u.referralCode = newReferralCode(used);
      changed = true;
    }
  }
  if (changed) {
    await writeFile(config.dbPath, JSON.stringify(state, null, 2));
  }
}

export async function readDb() {
  await load();
  return structuredClone(state);
}

export async function writeDb(db) {
  state = structuredClone(db);
  const snapshot = JSON.stringify(state, null, 2);
  saving = saving.then(async () => {
    await mkdir(path.dirname(config.dbPath), { recursive: true });
    await writeFile(config.dbPath, snapshot);
  });
  await saving;
}

export function resetDbCache() {
  state = null;
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}
