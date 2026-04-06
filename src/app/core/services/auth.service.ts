import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '@supabase/supabase-js';
import { APP_CONFIG } from '../config/app-config.token';
import { SupabaseService } from './supabase.service';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'unauthorized';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly config = inject(APP_CONFIG);
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService).client;
  private readonly initPromise: Promise<void>;

  readonly status = signal<AuthStatus>('loading');
  readonly session = signal<Session | null>(null);
  readonly deniedEmail = signal<string | null>(null);
  readonly allowedEmails = this.config.allowedEmails;

  readonly isReady = computed(() => this.status() !== 'loading');
  readonly isAuthenticated = computed(() => this.status() === 'authenticated');
  readonly currentUser = computed(() => this.session()?.user ?? null);
  readonly currentEmail = computed(
    () => this.session()?.user.email?.toLowerCase().trim() ?? this.deniedEmail(),
  );

  constructor() {
    this.initPromise = this.initialize();
  }

  ensureReady(): Promise<void> {
    return this.initPromise;
  }

  async login(email: string, password: string): Promise<AuthStatus> {
    this.deniedEmail.set(null);
    this.status.set('loading');

    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      this.status.set('unauthenticated');
      throw error;
    }

    await this.resolveSession(data.session);

    if (this.status() === 'unauthorized') {
      await this.router.navigate(['/unauthorized']);
    }

    return this.status();
  }

  async requestPasswordReset(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const redirectTo = new URL('/reset-password', window.location.origin).toString();
    const { error } = await this.supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo,
    });

    if (error) {
      throw error;
    }
  }

  async recoverSessionFromUrl(): Promise<boolean> {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const recoveryType = hashParams.get('type');

    if (accessToken && refreshToken && recoveryType === 'recovery') {
      const { data, error } = await this.supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (error) {
        throw error;
      }

      this.clearRecoveryUrlState();
      await this.resolveSession(data.session);
      return true;
    }

    const queryParams = new URLSearchParams(window.location.search);
    const code = queryParams.get('code');

    if (!code) {
      return false;
    }

    const { data, error } = await this.supabase.auth.exchangeCodeForSession(code);

    if (error) {
      throw error;
    }

    this.clearRecoveryUrlState();
    await this.resolveSession(data.session);
    return true;
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.supabase.auth.updateUser({ password });

    if (error) {
      throw error;
    }

    const { data, error: sessionError } = await this.supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    await this.resolveSession(data.session);
  }

  async logout(): Promise<void> {
    this.deniedEmail.set(null);
    await this.supabase.auth.signOut();
    this.session.set(null);
    this.status.set('unauthenticated');
    await this.router.navigate(['/login']);
  }

  private async initialize(): Promise<void> {
    const { data, error } = await this.supabase.auth.getSession();

    if (error) {
      console.error(error);
      this.status.set('unauthenticated');
    } else {
      await this.resolveSession(data.session);
    }

    this.supabase.auth.onAuthStateChange((_event, session) => {
      void this.resolveSession(session);
    });
  }

  private async resolveSession(session: Session | null): Promise<void> {
    if (!session) {
      this.session.set(null);
      this.status.set(this.deniedEmail() ? 'unauthorized' : 'unauthenticated');
      return;
    }

    const email = session.user.email?.toLowerCase().trim();

    if (!email) {
      this.session.set(null);
      this.status.set('unauthenticated');
      return;
    }

    const isAllowed = await this.isAllowedUser(email);

    if (!isAllowed) {
      this.deniedEmail.set(email);
      await this.supabase.auth.signOut();
      this.session.set(null);
      this.status.set('unauthorized');
      return;
    }

    this.deniedEmail.set(null);
    this.session.set(session);
    this.status.set('authenticated');
  }

  private async isAllowedUser(email: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('allowed_users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return Boolean(data);
  }

  private clearRecoveryUrlState(): void {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }
}
