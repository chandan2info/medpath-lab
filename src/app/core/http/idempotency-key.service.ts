import { Injectable } from '@angular/core';

/** Creates stable-format command keys so screens do not hand-roll retry metadata. */
@Injectable({ providedIn: 'root' })
export class IdempotencyKeyService {
  create(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `mp-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
  }
}
