import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const rootDir = process.cwd();
const envFilePath = path.join(rootDir, '.env.local');
const outputDir = path.join(rootDir, 'public');
const outputPath = path.join(outputDir, 'app-config.js');

const parseEnvFile = async (filePath) => {
  try {
    const raw = await readFile(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .reduce((env, line) => {
        const separatorIndex = line.indexOf('=');

        if (separatorIndex === -1) {
          return env;
        }

        const key = line.slice(0, separatorIndex).trim();
        const value = line.slice(separatorIndex + 1).trim();
        env[key] = value;
        return env;
      }, {});
  } catch {
    return {};
  }
};

const envFromFile = await parseEnvFile(envFilePath);
const resolvedEnv = { ...envFromFile, ...process.env };
const getValue = (name) => resolvedEnv[name] ?? '';

const collectAllowedEmails = () => {
  const csvEmails = getValue('ALLOWED_EMAILS');

  if (csvEmails) {
    return csvEmails
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
  }

  return Object.keys(resolvedEnv)
    .filter((key) => /^ALLOWED_EMAIL_\d+$/.test(key))
    .sort((left, right) => {
      const leftIndex = Number.parseInt(left.split('_').at(-1) ?? '0', 10);
      const rightIndex = Number.parseInt(right.split('_').at(-1) ?? '0', 10);
      return leftIndex - rightIndex;
    })
    .map((key) => getValue(key))
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
};

const config = {
  supabaseUrl: getValue('SUPABASE_URL'),
  supabaseAnonKey: getValue('SUPABASE_ANON_KEY'),
  allowedEmails: collectAllowedEmails(),
};

const missingKeys = [
  !config.supabaseUrl ? 'SUPABASE_URL' : null,
  !config.supabaseAnonKey ? 'SUPABASE_ANON_KEY' : null,
  !config.allowedEmails.length ? 'ALLOWED_EMAILS or ALLOWED_EMAIL_1' : null,
].filter(Boolean);

if (missingKeys.length) {
  throw new Error(
    `Missing runtime config keys: ${missingKeys.join(', ')}. ` +
      'Create .env.local or define the same variables in your shell/Vercel.',
  );
}

const fileContents = `window.__MEMORY_ARCHIVE_CONFIG__ = Object.freeze(${JSON.stringify(
  config,
  null,
  2,
)});\n`;

await mkdir(outputDir, { recursive: true });
await writeFile(outputPath, fileContents, 'utf8');

console.log(`Wrote runtime config to ${path.relative(rootDir, outputPath)}`);
