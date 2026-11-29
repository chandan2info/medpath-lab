import { Injectable, effect, signal } from '@angular/core';

const CARD_LIFT_KEY = 'card-lift-enabled';

/** Persists the dashboard card lift/scale preference on this device. */
@Injectable({ providedIn: 'root' })
export class CardMotionPreferenceService {
  readonly enabled = signal<boolean>(this.getStoredPreference());

  constructor() {
    this.apply(this.enabled());
    effect(() => {
      const enabled = this.enabled();
      this.apply(enabled);
      localStorage.setItem(CARD_LIFT_KEY, String(enabled));
    });
  }

  toggle(): void {
    this.enabled.update(value => !value);
  }

  private apply(enabled: boolean): void {
    if (enabled) {
      document.documentElement.removeAttribute('data-card-lift');
    } else {
      document.documentElement.setAttribute('data-card-lift', 'off');
    }
  }

  private getStoredPreference(): boolean {
    return localStorage.getItem(CARD_LIFT_KEY) !== 'false';
  }
}
