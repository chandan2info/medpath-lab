import { Injectable, signal } from '@angular/core';

const ACCESS_TOKEN_KEY = 'medpath.auth.accessToken';

/** Tab-scoped token storage. For a packaged desktop build, prefer an OS credential vault. */
@Injectable({ providedIn: 'root' })
export class AuthTokenService {
  private readonly _invalidated = signal(false);
  readonly invalidated = this._invalidated.asReadonly();

  get(): string | null {
    try { return sessionStorage.getItem(ACCESS_TOKEN_KEY); }
    catch { return null; }
  }

  set(token: string): void {
    try { sessionStorage.setItem(ACCESS_TOKEN_KEY, token); this._invalidated.set(false); }
    catch { /* Storage may be unavailable in restricted browser contexts. */ }
  }

  clear(): void {
    try { sessionStorage.removeItem(ACCESS_TOKEN_KEY); }
    catch { /* Ignore unavailable storage. */ }
  }

  invalidate(): void {
    this.clear();
    this._invalidated.set(true);
  }
}
