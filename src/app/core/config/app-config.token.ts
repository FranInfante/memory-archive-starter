import { InjectionToken } from '@angular/core';

export interface AppConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  allowedEmails: string[];
}

declare global {
  interface Window {
    __MEMORY_ARCHIVE_CONFIG__?: AppConfig;
  }
}

const isPlaceholderValue = (value: string | null | undefined): boolean => {
  const normalized = value?.trim().toLowerCase() ?? '';

  return (
    !normalized ||
    normalized.includes('example.supabase.co') ||
    normalized === 'test-key' ||
    normalized === 'your_supabase_anon_key' ||
    normalized === 'owner@example.com' ||
    normalized === 'editor@example.com' ||
    normalized === 'one@example.com' ||
    normalized === 'two@example.com'
  );
};

const normalizeAllowedEmails = (emails: string[] | null | undefined): string[] =>
  [...new Set((emails ?? []).map((email) => email.trim().toLowerCase()))].filter(
    (email) => email && !isPlaceholderValue(email),
  );

const resolveRuntimeConfig = (): AppConfig => {
  const config = window.__MEMORY_ARCHIVE_CONFIG__;

  if (!config?.supabaseUrl || !config?.supabaseAnonKey) {
    throw new Error(
      'Runtime config is missing. Run the app through npm scripts so app-config.js is generated.',
    );
  }

  if (
    isPlaceholderValue(config.supabaseUrl) ||
    isPlaceholderValue(config.supabaseAnonKey) ||
    normalizeAllowedEmails(config.allowedEmails).length === 0
  ) {
    throw new Error(
      'Runtime config contains placeholder values. Configura una URL real de Supabase, una Publishable Key real y al menos un email permitido, y arranca la app con npm start.',
    );
  }

  return {
    supabaseUrl: config.supabaseUrl,
    supabaseAnonKey: config.supabaseAnonKey,
    allowedEmails: normalizeAllowedEmails(config.allowedEmails),
  };
};

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: resolveRuntimeConfig,
});
