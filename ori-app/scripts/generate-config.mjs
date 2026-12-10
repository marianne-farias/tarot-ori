import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(directory, '..', 'public', 'config.js');
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
const billingApiUrl = process.env.BILLING_API_URL?.trim() || '';

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required to deploy the web app.');
}

const config = `window.__TAROT_ORI_CONFIG__ = ${JSON.stringify({
  supabaseUrl,
  supabasePublishableKey,
  billingApiUrl
}, null, 2)};\n`;

await writeFile(output, config, 'utf8');
console.log('Supabase browser config generated.');
