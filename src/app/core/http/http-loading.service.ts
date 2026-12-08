import { Injectable, computed, signal } from '@angular/core';

export type LoadingPalette = 'mint' | 'coral' | 'violet' | 'sea-glass';

@Injectable({ providedIn: 'root' })
export class HttpLoadingService {
  private readonly pending = signal(0);
  readonly palette = signal<LoadingPalette>('mint');
  readonly message = signal('Processing your request…');
  readonly actionMessage = signal<string | null>(null);
  private actionCount = 0;

  beginAction(message: string): void {
    if (this.actionCount === 0) this.actionMessage.set(message);
    this.actionCount += 1;
    this.message.set(this.actionMessage() ?? message);
  }

  updateAction(message: string): void {
    if (this.actionCount > 0) {
      this.actionMessage.set(message);
      this.message.set(this.actionMessage() ?? message);
    }
  }

  endAction(): void {
    this.actionCount = Math.max(0, this.actionCount - 1);
    if (this.actionCount === 0) this.actionMessage.set(null);
  }
  private readonly palettes: readonly LoadingPalette[] = ['mint', 'coral', 'violet', 'sea-glass'];
  readonly loading = computed(() => this.pending() > 0);

  begin(message: string): void {
    if (this.pending() === 0) {
      const alternatives = this.palettes.filter(palette => palette !== this.palette());
      this.palette.set(alternatives[Math.floor(Math.random() * alternatives.length)]);
      this.message.set(this.actionMessage() ?? message);
    }
    this.pending.update(count => count + 1);
  }

  end(): void {
    this.pending.update(count => Math.max(0, count - 1));
  }
}
