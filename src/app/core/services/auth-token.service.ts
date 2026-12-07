import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

const ACCESS_TOKEN_KEY = 'medpath.auth.accessToken';

/** Persistent for browser reloads; use an OS credential vault in a packaged desktop build. */
@Injectable({ providedIn: 'root' })
export class AuthTokenService {
  private readonly _invalidated = signal(false);
  private readonly sessionClearedSubject = new Subject<void>();
  readonly invalidated = this._invalidated.asReadonly();
  readonly sessionCleared$ = this.sessionClearedSubject.asObservable();

  get(): string | null {
    try {
      const persistent = localStorage.getItem(ACCESS_TOKEN_KEY);
      if (persistent) return persistent;
      // Migrate tokens created by the earlier tab-scoped implementation.
      const legacy = sessionStorage.getItem(ACCESS_TOKEN_KEY);
      if (legacy) {
        localStorage.setItem(ACCESS_TOKEN_KEY, legacy);
        sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      }
      return legacy;
    } catch {
      try { return sessionStorage.getItem(ACCESS_TOKEN_KEY); }
      catch { return null; }
    }
  }

  set(token: string): void {
    try {
      localStorage.setItem(ACCESS_TOKEN_KEY, token);
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      this._invalidated.set(false);
    } catch {
      try { sessionStorage.setItem(ACCESS_TOKEN_KEY, token); this._invalidated.set(false); }
      catch { /* Storage may be unavailable in restricted browser contexts. */ }
    }
  }

  clear(): void {
    try { localStorage.removeItem(ACCESS_TOKEN_KEY); } catch { /* Ignore unavailable storage. */ }
    try { sessionStorage.removeItem(ACCESS_TOKEN_KEY); } catch { /* Ignore unavailable storage. */ }
    this.sessionClearedSubject.next();
  }

  invalidate(): void {
    this.clear();
    this._invalidated.set(true);
  }
}
