import { Injectable, computed, signal } from '@angular/core';

export type LoadingPalette = 'mint' | 'coral' | 'violet' | 'sea-glass';

@Injectable({ providedIn: 'root' })
export class HttpLoadingService {
  private readonly pending = signal(0);
  readonly palette = signal<LoadingPalette>('mint');
  readonly message = signal('Processing your request…');
  private readonly palettes: readonly LoadingPalette[] = ['mint', 'coral', 'violet', 'sea-glass'];
  readonly loading = computed(() => this.pending() > 0);

  begin(message: string): void {
    if (this.pending() === 0) {
      const alternatives = this.palettes.filter(palette => palette !== this.palette());
      this.palette.set(alternatives[Math.floor(Math.random() * alternatives.length)]);
      this.message.set(message);
    }
    this.pending.update(count => count + 1);
  }

  end(): void {
    this.pending.update(count => Math.max(0, count - 1));
  }
}
