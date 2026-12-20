// Fails the web build when the public Supabase vars are missing, instead of shipping a
// bundle that throws "Missing EXPO_PUBLIC_SUPABASE_URL…" on startup. Expo inlines
// EXPO_PUBLIC_* at build time, so they must exist where `expo export` runs (locally via
// .env.local, on Netlify/Vercel via the site's environment variables). Never prints values.
const fs = require('node:fs');

const REQUIRED = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];

// Same files Expo reads, so a local build passes when .env.local is filled in.
const fromFiles = {};
for (const file of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#\r]*)"?/);
    if (m && m[2].trim()) fromFiles[m[1]] = m[2].trim();
  }
}

const value = (name) => (process.env[name] || fromFiles[name] || '').trim();
const missing = REQUIRED.filter((name) => !value(name));
const problems = missing.map((name) => `${name} is not set`);

const url = value('EXPO_PUBLIC_SUPABASE_URL');
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) problems.push('EXPO_PUBLIC_SUPABASE_URL should look like https://<ref>.supabase.co');
const key = value('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
if (/^sb_secret_/.test(key) || /service_role/.test(key)) problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is a SECRET key — use the publishable/anon key');

if (problems.length) {
  console.error('\n✘ Web build stopped:\n  - ' + problems.join('\n  - '));
  console.error('\nSet them in .env.local (local) or in Netlify/Vercel → Environment variables, then rebuild.\n');
  process.exit(1);
}
console.log('✔ EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are set');
