import { Injectable, signal, effect } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthTokenService } from './auth-token.service';

export interface Operator {
  name: string;
  initials: string;
  role: string;
  labName: string;
}

export interface UserProfile {
  userId: string;
  username: string;
  displayName: string;
  role: string;
  permissions: string[];
}

interface SetupStatusResponse {
  setupRequired: boolean;
}

interface AuthResponse {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
  userId: string;
  username: string;
  displayName: string;
  role: string;
}

const ACTIVE_FLOW_KEY = 'medpath.active-patient-flow.v2';
const DEFAULT_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const IDLE_WARNING_MS = 2 * 60 * 1000;
const IDLE_TIMEOUT_STORAGE_KEY = 'medpath.session-idle-timeout-minutes';
const IDLE_TIMEOUT_ENABLED_STORAGE_KEY = 'medpath.session-idle-timeout-enabled';

@Injectable({ providedIn: 'root' })
export class UserSessionService {
  private readonly _operator = signal<Operator | null>(null);
  private readonly _profile = signal<UserProfile | null>(null);
  private readonly _loggedIn = signal(false);
  private readonly _permissions = signal<ReadonlySet<string>>(new Set());
  private lastActivityAt = Date.now();
  private idleTimeoutMs = this.loadIdleTimeoutMs();
  private idleTimeoutEnabled = this.loadIdleTimeoutEnabled();
  private lastPolicyRefreshAt = 0;
  private policyRefreshPromise: Promise<void> | null = null;
  private restorePromise: Promise<boolean> | null = null;
  private readonly _idleWarningSeconds = signal<number | null>(null);
  readonly idleWarningSeconds = this._idleWarningSeconds.asReadonly();

  readonly operator = this._operator.asReadonly();
  readonly profile = this._profile.asReadonly();
  readonly isLoggedIn = this._loggedIn.asReadonly();
  readonly permissions = this._permissions.asReadonly();

  constructor(private readonly http: HttpClient, private readonly tokenStore: AuthTokenService) {
    effect(() => {
      if (this.tokenStore.invalidated()) {
        this.clearProfile();
        this.lastActivityAt = 0;
      }
    });
    if (typeof window !== 'undefined') {
      for (const eventName of ['pointerdown', 'keydown', 'touchstart']) {
        window.addEventListener(eventName, () => this.recordActivity(), { passive: true });
      }
      window.setInterval(() => this.expireIfIdle(), 1_000);
    }
  }

  async checkInitialSetup(): Promise<boolean> {
    const status = await firstValueFrom(this.http.get<SetupStatusResponse>(
      `${environment.apiUrl}/auth/setup-status`
    ));
    return status.setupRequired === true;
  }

  async setupInitialAdministrator(username: string, displayName: string, password: string): Promise<void> {
    const response = await firstValueFrom(this.http.post<AuthResponse>(
      `${environment.apiUrl}/auth/setup`,
      { username: username.trim(), displayName: displayName.trim(), password }
    ));
    if (!response?.accessToken || response.tokenType?.toLowerCase() !== 'bearer') {
      throw new Error('The authentication server returned an invalid session.');
    }
    this.tokenStore.set(response.accessToken);
    try {
      await this.refreshProfile();
      this.lastActivityAt = Date.now();
    } catch (error) {
      this.tokenStore.clear();
      this.clearProfile();
      throw error;
    }
  }

  async login(username: string, password: string): Promise<void> {
    const response = await firstValueFrom(this.http.post<AuthResponse>(
      `${environment.apiUrl}/auth/login`, { username: username.trim(), password }
    ));
    if (!response?.accessToken || response.tokenType?.toLowerCase() !== 'bearer') {
      throw new Error('The authentication server returned an invalid session.');
    }
    this.tokenStore.set(response.accessToken);
    try {
      await this.refreshProfile();
      this.lastActivityAt = Date.now();
    } catch (error) {
      this.tokenStore.clear();
      this.clearProfile();
      throw error;
    }
  }

  async ensureSession(): Promise<boolean> {
    if (this._loggedIn()) return true;
    if (!this.tokenStore.get()) return false;
    if (!this.restorePromise) {
      this.restorePromise = this.refreshProfile()
        .then(() => { this.lastActivityAt = Date.now(); return true; })
        .catch(() => { this.clearSession(); return false; })
        .finally(() => { this.restorePromise = null; });
    }
    return this.restorePromise;
  }

  async refreshProfile(): Promise<void> {
    const profile = await firstValueFrom(this.http.get<UserProfile>(`${environment.apiUrl}/auth/me`));
    this._profile.set(profile);
    this._permissions.set(new Set(profile.permissions ?? []));
    this._operator.set({
      name: profile.displayName || profile.username,
      initials: this.initials(profile.displayName || profile.username),
      role: this.roleLabel(profile.role),
      labName: 'MedPath Diagnostics',
    });
    this._loggedIn.set(true);
    await this.refreshGlobalSessionPolicy();
  }

  hasPermission(permission: string): boolean {
    return this._permissions().has(permission);
  }

  async logout(): Promise<void> {
    try {
      if (this.tokenStore.get()) {
        await firstValueFrom(this.http.post<void>(`${environment.apiUrl}/auth/logout`, {}));
      }
    } catch {
      // Local logout must still complete if the API is offline or the token expired.
    } finally {
      this.clearSession();
    }
  }

  private clearSession(): void {
    this.tokenStore.clear();
    this.clearProfile();
    this.lastActivityAt = 0;
    this._idleWarningSeconds.set(null);
    try { sessionStorage.removeItem(ACTIVE_FLOW_KEY); } catch { /* Ignore unavailable tab storage. */ }
  }

  private clearProfile(): void {
    this._operator.set(null);
    this._profile.set(null);
    this._permissions.set(new Set());
    this._loggedIn.set(false);
  }

  private recordActivity(): void {
    if (!this._loggedIn()) return;
    if (!this.idleTimeoutEnabled) { this.lastActivityAt = Date.now(); return; }
    if (this._idleWarningSeconds() !== null) return;
    if (Date.now() - this.lastActivityAt >= this.idleTimeoutMs) {
      void this.refreshGlobalSessionPolicy().then(() => {
        if (this._loggedIn() && this.idleTimeoutEnabled
            && Date.now() - this.lastActivityAt >= this.idleTimeoutMs) void this.logout();
      });
      return;
    }
    this.lastActivityAt = Date.now();
  }

  private expireIfIdle(): void {
    if (!this._loggedIn()) return;
    if (Date.now() - this.lastPolicyRefreshAt >= 60_000) void this.refreshGlobalSessionPolicy();
    if (!this.idleTimeoutEnabled) { this._idleWarningSeconds.set(null); return; }
    const remainingMs = this.idleTimeoutMs - (Date.now() - this.lastActivityAt);
    if (remainingMs <= 0) {
      void this.refreshGlobalSessionPolicy().then(() => {
        if (this._loggedIn() && this.idleTimeoutEnabled
            && Date.now() - this.lastActivityAt >= this.idleTimeoutMs) void this.logout();
      });
      return;
    }
    if (remainingMs <= IDLE_WARNING_MS) {
      this._idleWarningSeconds.set(Math.max(1, Math.ceil(remainingMs / 1_000)));
    } else {
      this._idleWarningSeconds.set(null);
    }
  }

  continueSession(): void {
    if (!this._loggedIn()) return;
    this.lastActivityAt = Date.now();
    this._idleWarningSeconds.set(null);
  }

  setIdleTimeoutPolicy(enabled: boolean, minutes: number): void {
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 30) return;
    this.idleTimeoutEnabled = enabled;
    this.idleTimeoutMs = minutes * 60_000;
    if (!enabled) this._idleWarningSeconds.set(null);
    try {
      localStorage.setItem(IDLE_TIMEOUT_STORAGE_KEY, String(minutes));
      localStorage.setItem(IDLE_TIMEOUT_ENABLED_STORAGE_KEY, String(enabled));
    } catch { /* Storage may be unavailable. */ }
  }

  private refreshGlobalSessionPolicy(): Promise<void> {
    if (this.policyRefreshPromise) return this.policyRefreshPromise;
    if (!this.tokenStore.get()) return Promise.resolve();
    this.policyRefreshPromise = (async () => {
      try {
        const policy = await firstValueFrom(this.http.get<{ enabled: boolean; idleTimeoutMinutes: number }>(
          `${environment.apiUrl}/system/settings/session-timeout/effective`
        ));
        this.setIdleTimeoutPolicy(policy.enabled, policy.idleTimeoutMinutes);
      } catch {
        // Authentication and API availability must not depend on the optional policy refresh.
      } finally {
        this.lastPolicyRefreshAt = Date.now();
        this.policyRefreshPromise = null;
      }
    })();
    return this.policyRefreshPromise;
  }

  private loadIdleTimeoutEnabled(): boolean {
    try { return localStorage.getItem(IDLE_TIMEOUT_ENABLED_STORAGE_KEY) !== 'false'; }
    catch { return true; }
  }

  private loadIdleTimeoutMs(): number {
    try {
      const minutes = Number(localStorage.getItem(IDLE_TIMEOUT_STORAGE_KEY));
      return Number.isInteger(minutes) && minutes >= 5 && minutes <= 30 ? minutes * 60_000 : DEFAULT_IDLE_TIMEOUT_MS;
    } catch { return DEFAULT_IDLE_TIMEOUT_MS; }
  }

  private initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');
  }

  private roleLabel(role: string): string {
    return (role || '').toLowerCase().split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  }
}
