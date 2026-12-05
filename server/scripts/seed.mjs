// Resets data/db.json to the starting test data.
// Restart the server after running this.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildSeed } from '../src/seedData.js';
import { config } from '../src/config.js';

await mkdir(path.dirname(config.dbPath), { recursive: true });
await writeFile(config.dbPath, JSON.stringify(buildSeed(), null, 2));
console.log(`Seeded ${config.dbPath}. Restart the server if it is running.`);
