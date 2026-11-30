import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

type MobileTab = 'home' | 'patients' | 'lab' | 'reports' | 'more';

@Component({
  selector: 'app-mobile-tab-bar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './mobile-tab-bar.component.html',
  styleUrl: './mobile-tab-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileTabBarComponent {
  private readonly router = inject(Router);
  readonly moreOpen = signal(false);

  readonly moreItems = [
    { label: 'Test Order', icon: 'ti-test-pipe', route: '/dashboard/test-order', group: 'Patient workflow' },
    { label: 'Review Order', icon: 'ti-clipboard-check', route: '/dashboard/review-order', group: 'Patient workflow' },
    { label: 'Billing', icon: 'ti-receipt', route: '/dashboard/billing', group: 'Patient workflow' },
    { label: 'Sample Tracking', icon: 'ti-timeline', route: '/dashboard/tracking', group: 'Lab workflow' },
    { label: 'Result Validation', icon: 'ti-shield-check', route: '/dashboard/validation', group: 'Lab workflow' },
    { label: 'Patient History', icon: 'ti-history', route: '/dashboard/history', group: 'Records' },
    { label: 'Analytics', icon: 'ti-chart-bar', route: '/dashboard/analytics', group: 'Records' },
    { label: 'Settings', icon: 'ti-settings', route: '/dashboard/settings', group: 'Records' },
  ];

  isActiveTab(tab: MobileTab): boolean {
    const url = this.router.url.split('?')[0].split('#')[0];
    switch (tab) {
      case 'home':
        return url === '/dashboard/home' || url === '/dashboard';
      case 'patients':
        return ['/dashboard/registration', '/dashboard/test-order', '/dashboard/review-order', '/dashboard/billing']
          .some(route => url === route || url.startsWith(route + '/'));
      case 'lab':
        return ['/dashboard/collection', '/dashboard/tracking', '/dashboard/results', '/dashboard/validation']
          .some(route => url === route || url.startsWith(route + '/'));
      case 'reports':
        return url === '/dashboard/reports' || url.startsWith('/dashboard/report-preview');
      case 'more':
        return ['/dashboard/history', '/dashboard/analytics', '/dashboard/settings']
          .some(route => url === route || url.startsWith(route + '/'));
    }
  }

  openMore(): void { this.moreOpen.set(true); }
  closeMore(): void { this.moreOpen.set(false); }

  @HostListener('document:keydown.escape')
  onEscape(): void { this.closeMore(); }
}
