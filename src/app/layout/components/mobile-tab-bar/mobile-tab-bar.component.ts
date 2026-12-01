import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

type WorkflowGroup = 'Workspace' | 'Patient workflow' | 'Lab workflow' | 'Records';

interface MobileNavItem {
  label: string;
  icon: string;
  route: string;
  group: WorkflowGroup;
}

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
  private readonly destroyRef = inject(DestroyRef);

  readonly moreOpen = signal(false);
  private readonly currentUrl = signal(this.router.url);

  readonly navItems: MobileNavItem[] = [
    { label: 'Home', icon: 'ti-home', route: '/dashboard/home', group: 'Workspace' },
    { label: 'Register Patient', icon: 'ti-user-plus', route: '/dashboard/registration', group: 'Patient workflow' },
    { label: 'Test Order', icon: 'ti-test-pipe', route: '/dashboard/test-order', group: 'Patient workflow' },
    { label: 'Review Order', icon: 'ti-clipboard-check', route: '/dashboard/review-order', group: 'Patient workflow' },
    { label: 'Billing', icon: 'ti-receipt', route: '/dashboard/billing', group: 'Patient workflow' },
    { label: 'Sample Collection', icon: 'ti-droplet', route: '/dashboard/collection', group: 'Lab workflow' },
    { label: 'Sample Tracking', icon: 'ti-timeline', route: '/dashboard/tracking', group: 'Lab workflow' },
    { label: 'Result Entry', icon: 'ti-edit', route: '/dashboard/results', group: 'Lab workflow' },
    { label: 'Result Validation', icon: 'ti-shield-check', route: '/dashboard/validation', group: 'Lab workflow' },
    { label: 'Reports', icon: 'ti-file-text', route: '/dashboard/reports', group: 'Lab workflow' },
    { label: 'Report Preview', icon: 'ti-file-description', route: '/dashboard/report-preview', group: 'Lab workflow' },
    { label: 'Patient History', icon: 'ti-history', route: '/dashboard/history', group: 'Records' },
    { label: 'Analytics', icon: 'ti-chart-bar', route: '/dashboard/analytics', group: 'Records' },
    { label: 'Settings', icon: 'ti-settings', route: '/dashboard/settings', group: 'Records' },
  ];

  readonly activeItem = computed(() => {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    return this.navItems.find(item => url === item.route || url.startsWith(item.route + '/'))
      ?? this.navItems[0];
  });

  readonly moreItems = computed(() => this.navItems.filter(item => item !== this.activeItem()));

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(event => {
        this.currentUrl.set(event.urlAfterRedirects);
        this.closeMore();
      });
  }

  openMore(): void { this.moreOpen.set(true); }
  closeMore(): void { this.moreOpen.set(false); }
}
