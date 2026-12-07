import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UserSessionService } from '../../../core/services/user-session.service';
import { environment } from '../../../../environments/environment';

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
export class MobileTabBarComponent implements AfterViewInit {
  private readonly host = inject(ElementRef<HTMLElement>);
  private resizeObserver?: ResizeObserver;
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(UserSessionService);
  private readonly multiStaffEnabled = environment.features.multiStaff;

  readonly moreOpen = signal(false);
  private readonly currentUrl = signal(this.router.url);

  // Keep the five agreed high-frequency destinations visible on every mobile page.
  readonly primaryItems: MobileNavItem[] = [
    { label: 'Home', icon: 'ti-home', route: '/dashboard/home', group: 'Workspace' },
    { label: 'Register', icon: 'ti-user-plus', route: '/dashboard/registration', group: 'Patient workflow' },
    { label: 'Collect', icon: 'ti-droplet', route: '/dashboard/collection', group: 'Lab workflow' },
    { label: 'Tracking', icon: 'ti-timeline', route: '/dashboard/tracking', group: 'Lab workflow' },
    { label: 'Report', icon: 'ti-file-text', route: '/dashboard/reports', group: 'Lab workflow' },
  ];

  private readonly allMoreItems: MobileNavItem[] = [
    { label: 'Test Order', icon: 'ti-test-pipe', route: '/dashboard/test-order', group: 'Patient workflow' },
    { label: 'Review Order', icon: 'ti-clipboard-check', route: '/dashboard/review-order', group: 'Patient workflow' },
    { label: 'Billing', icon: 'ti-receipt', route: '/dashboard/billing', group: 'Patient workflow' },
    { label: 'Result Entry', icon: 'ti-edit', route: '/dashboard/results', group: 'Lab workflow' },
    { label: 'Result Validation', icon: 'ti-shield-check', route: '/dashboard/validation', group: 'Lab workflow' },
    { label: 'Report Preview', icon: 'ti-file-description', route: '/dashboard/report-preview', group: 'Lab workflow' },
    { label: 'Patient History', icon: 'ti-history', route: '/dashboard/history', group: 'Records' },
    { label: 'Analytics', icon: 'ti-chart-bar', route: '/dashboard/analytics', group: 'Records' },
    { label: 'Analytics', icon: 'ti-chart-bar', route: '/dashboard/analytics', group: 'Records' },
    { label: 'Staff Management', icon: 'ti-users', route: '/dashboard/staff', group: 'Records' },
    { label: 'Admin Center', icon: 'ti-shield-check', route: '/dashboard/admin', group: 'Records' },
    { label: 'Settings', icon: 'ti-settings', route: '/dashboard/settings', group: 'Records' },
  ];

  get moreItems(): MobileNavItem[] {
    return this.allMoreItems.filter(item => {
      if (item.route === '/dashboard/analytics') return this.session.hasPermission('ANALYTICS_READ');
      if (item.route === '/dashboard/staff') return this.multiStaffEnabled && this.session.hasPermission('STAFF_MANAGE');
      if (item.route === '/dashboard/admin') return this.session.hasPermission('SETTINGS_MANAGE');
      return true;
    });
  }

  ngAfterViewInit(): void {
    const hostElement = this.host.nativeElement as HTMLElement;
    const navigation = hostElement.querySelector('.mobile-tab-bar') as HTMLElement | null;
    if (!navigation) return;

    const updateNavigationSize = (): void => {
      const height = navigation.getBoundingClientRect().height;
      document.documentElement.style.setProperty('--mobile-tab-bar-height', `${height}px`);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(updateNavigationSize);
      this.resizeObserver.observe(navigation);
    } else {
      window.addEventListener('resize', updateNavigationSize);
    }
    updateNavigationSize();

    this.destroyRef.onDestroy(() => {
      this.resizeObserver?.disconnect();
      window.removeEventListener('resize', updateNavigationSize);
      document.documentElement.style.removeProperty('--mobile-tab-bar-height');
    });
  }

  isActive(route: string): boolean {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    return url === route || url.startsWith(route + '/');
  }

  isMoreActive(): boolean {
    return this.moreItems.some(item => this.isActive(item.route));
  }

  openMore(): void { this.moreOpen.set(true); }
  closeMore(): void { this.moreOpen.set(false); }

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
}
