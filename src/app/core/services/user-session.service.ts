import { Injectable, signal } from '@angular/core';

export interface Operator {
  name: string;
  initials: string;
  role: string;
  labName: string;
}

/** Demo-only session state. Replace with a server-managed, secure cookie session when auth APIs are connected. */
const SESSION_KEY = 'medpath.lis.session';
const ACTIVE_FLOW_KEY = 'medpath.active-patient-flow.v2';
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

interface PersistedSession {
  operator: Operator;
  lastActivityAt: number;
}

const ACCESS_TOKEN_KEY = 'medpath.lis.accessToken';

@Injectable({ providedIn: 'root' })
export class UserSessionService {
  private readonly _operator = signal<Operator | null>(null);
  private readonly _loggedIn = signal(false);
  private readonly _accessToken = signal<string | null>(null);
  private lastActivityAt = 0;
  private lastPersistedAt = 0;

  readonly operator = this._operator.asReadonly();
  readonly isLoggedIn = this._loggedIn.asReadonly();
  readonly accessToken = this._accessToken.asReadonly();

  constructor() {
    this.restoreSession();
    if (typeof window !== 'undefined') {
      for (const eventName of ['pointerdown', 'keydown', 'touchstart']) {
        window.addEventListener(eventName, () => this.recordActivity(), { passive: true });
      }
      window.setInterval(() => this.expireIfIdle(), 30_000);
    }
  }

  /** Establish a local API session after the backend verifies the operator credentials. */
  setAuthenticatedSession(accessToken: string, operator: Operator): void {
    this._accessToken.set(accessToken);
    sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    this._operator.set(operator);
    this._loggedIn.set(true);
    this.persistSession(Date.now());
  }

  logout(): void {
    this._operator.set(null);
    this._loggedIn.set(false);
    this._accessToken.set(null);
    this.lastActivityAt = 0;
    this.lastPersistedAt = 0;
    localStorage.removeItem(SESSION_KEY);
    try { sessionStorage.removeItem(ACCESS_TOKEN_KEY); sessionStorage.removeItem(ACTIVE_FLOW_KEY); } catch { /* Ignore unavailable tab storage. */ }
  }

  private restoreSession(): void {
    const saved = localStorage.getItem(SESSION_KEY);
    const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!saved || !accessToken) { localStorage.removeItem(SESSION_KEY); return; }
    try {
      const parsed = JSON.parse(saved) as PersistedSession | Operator;
      const isLegacySession = 'name' in parsed && !('operator' in parsed);
      const session: PersistedSession = isLegacySession
        ? { operator: parsed as Operator, lastActivityAt: Date.now() }
        : parsed as PersistedSession;
      if (!session.operator?.name || !session.lastActivityAt || Date.now() - session.lastActivityAt >= IDLE_TIMEOUT_MS) {
        this.logout();
        return;
      }
      this._operator.set(session.operator);
      this._accessToken.set(accessToken);
      this._loggedIn.set(true);
      this.lastActivityAt = session.lastActivityAt;
      this.persistSession(session.lastActivityAt);
    } catch {
      this.logout();
    }
  }

  private recordActivity(): void {
    if (!this._loggedIn()) return;
    const now = Date.now();
    if (now - this.lastActivityAt >= IDLE_TIMEOUT_MS) { this.logout(); return; }
    // Avoid writing on every pointer/key event while preserving a fresh in-memory idle timeout.
    if (now - this.lastPersistedAt >= 60_000) this.persistSession(now);
    this.lastActivityAt = now;
  }

  private expireIfIdle(): void {
    if (!this._loggedIn()) return;
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return;
    try {
      if (Date.now() - this.lastActivityAt >= IDLE_TIMEOUT_MS) this.logout();
    } catch {
      this.logout();
    }
  }

  private persistSession(lastActivityAt: number): void {
    const operator = this._operator();
    if (operator) {
      this.lastActivityAt = lastActivityAt;
      this.lastPersistedAt = lastActivityAt;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ operator, lastActivityAt } satisfies PersistedSession));
    }
  }
}
