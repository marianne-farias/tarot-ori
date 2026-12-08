import { existsSync } from 'node:fs';

// Local development can still use backend/.env. Railway injects the same
// values as runtime environment variables, so no .env file is required there.
if (existsSync('.env') && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile('.env');
}

const { startWorker } = await import('./worker.mjs');
await startWorker();
