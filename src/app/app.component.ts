import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { HttpLoadingService } from './core/http/http-loading.service';
import { UserSessionService } from './core/services/user-session.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  readonly httpLoading = inject(HttpLoadingService);
  readonly session = inject(UserSessionService);
  private observer?: MutationObserver;
  private routeScrollSubscription?: Subscription;
  private activeDialog: HTMLElement | null = null;
  private returnFocus: HTMLElement | null = null;
  private magneticCard: HTMLElement | null = null;

  // ElementRef.nativeElement is typed as any; keep DOM queries strongly typed.
  private get root(): HTMLElement {
    return this.host.nativeElement as HTMLElement;
  }

  sessionWarningTime(): string {
    const seconds = this.session.idleWarningSeconds() ?? 0;
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  ngAfterViewInit(): void {
    this.observer = new MutationObserver(() => this.syncDialogFocus());
    this.observer.observe(this.root, { childList: true, subtree: true });
    this.syncDialogFocus();
    this.routeScrollSubscription = this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd)
    ).subscribe(() => this.scrollToTopOnSmallScreen());
    this.scrollToTopOnSmallScreen();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.routeScrollSubscription?.unsubscribe();
  }

  private scrollToTopOnSmallScreen(): void {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 1023px)').matches) return;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    requestAnimationFrame(() => {
      const page = document.querySelector<HTMLElement>('.lis-page-content');
      if (page) page.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      else window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    });
  }

  private syncDialogFocus(): void {
    const dialog = this.root.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]');
    if (dialog && dialog !== this.activeDialog) {
      this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.activeDialog = dialog;
      queueMicrotask(() => this.focusFirst(dialog));
    } else if (!dialog && this.activeDialog) {
      this.activeDialog = null;
      const previous = this.returnFocus;
      this.returnFocus = null;
      if (previous?.isConnected) queueMicrotask(() => previous.focus());
    }
  }

  private focusables(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(
      'a[href]:not([aria-disabled="true"]), button:not([disabled]):not([aria-disabled="true"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([aria-disabled="true"])'
    )).filter(element => element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
  }

  private focusFirst(dialog: HTMLElement): void {
    if (!dialog.isConnected) return;
    const first = this.focusables(dialog)[0];
    if (first) first.focus();
    else { if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1'); dialog.focus(); }
  }

  @HostListener('document:pointermove', ['$event'])
  onDocumentPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-effect-magnetic-pointer') === 'off') {
      this.resetMagneticCard();
      return;
    }

    const target = event.target;
    const card = target instanceof Element
      ? target.closest<HTMLElement>(
          '.pc-page-content .card, .pc-page-content .lis-card, .pc-page-content app-stat-card .stat-card, .pc-page-content .settings-card'
        )
      : null;

    if (!card) {
      this.resetMagneticCard();
      return;
    }

    if (this.magneticCard && this.magneticCard !== card) this.resetMagneticCard();
    this.magneticCard = card;

    const bounds = card.getBoundingClientRect();
    const offsetX = (event.clientX - (bounds.left + bounds.width / 2)) / Math.max(bounds.width / 2, 1);
    const offsetY = (event.clientY - (bounds.top + bounds.height / 2)) / Math.max(bounds.height / 2, 1);
    card.style.setProperty('--magnet-x', `${Math.max(-1, Math.min(1, offsetX)) * 2.4}px`);
    card.style.setProperty('--magnet-y', `${Math.max(-1, Math.min(1, offsetY)) * 1.8}px`);
  }

  @HostListener('document:pointerleave')
  onDocumentPointerLeave(): void {
    this.resetMagneticCard();
  }

  private resetMagneticCard(): void {
    this.magneticCard?.style.removeProperty('--magnet-x');
    this.magneticCard?.style.removeProperty('--magnet-y');
    this.magneticCard = null;
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    const dialog = this.root.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]');
    if (dialog) {
      if (event.key === 'Escape') {
        const close = dialog.querySelector<HTMLElement>('[data-dialog-close], button[aria-label*="close" i], button[title*="close" i]');
        const backdrop = dialog.closest<HTMLElement>('.modal-backdrop');
        if (close || backdrop) {
          event.preventDefault(); event.stopPropagation();
          if (close) close.click(); else backdrop?.click();
        }
        return;
      }
      if (event.key === 'Tab') {
        const items = this.focusables(dialog);
        if (!items.length) { event.preventDefault(); dialog.focus(); return; }
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
      return;
    }
    if (event.key === 'Escape') this.dismissOpenPopover();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    const popups = this.root.querySelectorAll<HTMLElement>(
      '.alert-popover, .collection-datetime-popover, .filter-popover, .more-menu, .search-suggestions, .dropdown-menu, .drafts-panel'
    );
    for (const popup of Array.from(popups)) {
      if (!target || popup.contains(target)) continue;
      if (popup.classList.contains('drafts-panel')) {
        const trigger = this.root.querySelector<HTMLElement>('.drafts-toggle');
        if (!trigger?.contains(target)) trigger?.click();
        continue;
      }
      const wrapper = popup.closest<HTMLElement>(
        '.alert-popover-host, .collection-datetime-control, .filter-wrap, .more-wrap, .search-wrap, .dropdown'
      ) ?? popup.parentElement;
      const trigger = wrapper?.querySelector<HTMLElement>('button[aria-expanded="true"]');
      if (trigger?.contains(target)) continue;
      if (trigger) trigger.click();
    }
  }

  private dismissOpenPopover(): void {
    const popup = this.root.querySelector<HTMLElement>(
      '.alert-popover, .collection-datetime-popover, .filter-popover, .more-menu, .search-suggestions, .dropdown-menu, .drafts-panel'
    );
    if (!popup) return;
    const wrapper = popup.closest<HTMLElement>(
      '.alert-popover-host, .collection-datetime-control, .filter-wrap, .more-wrap, .search-wrap, .dropdown'
    ) ?? popup.parentElement;
    const close = popup.querySelector<HTMLElement>('[data-popover-close], button[aria-label*="close" i], button[title*="close" i]');
    const trigger = popup.classList.contains('drafts-panel')
      ? this.root.querySelector<HTMLElement>('.drafts-toggle')
      : wrapper?.querySelector<HTMLElement>('button[aria-expanded="true"]');
    if (close) close.click(); else if (trigger) trigger.click();
    trigger?.focus();
  }
}
