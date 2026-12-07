import {
  Component, inject, ChangeDetectionStrategy, OnInit, OnDestroy, HostListener
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgClass, AsyncPipe } from '@angular/common';
import { SidebarService }    from '../../../core/services/sidebar.service';
import { NavigationService } from '../../../core/services/navigation.service';
import { UserChipComponent } from '../../../shared/components/user-chip/user-chip.component';
import { NavBadges } from '../../../shared/models/lis.models';
import { Subscription } from 'rxjs';
import { UserSessionService } from '../../../core/services/user-session.service';
import { environment } from '../../../../environments/environment';

interface NavSection { caption: string; }
interface NavLink {
  label:  string;
  route:  string;
  icon:   string;
  badge?: keyof NavBadges;
}
type NavEntry = NavSection | NavLink;
const isSection = (e: NavEntry): e is NavSection => 'caption' in e;

// ── Navigation map (reflects the focused workflow) ──────────
const NAV: NavEntry[] = [
  { caption: 'Workspace' },
  { label: 'Home',                 route: '/dashboard/home',         icon: 'home'          },

  { caption: 'Patient Workflow' },
  { label: 'Register Patient',     route: '/dashboard/registration', icon: 'user-plus'     },
  { label: 'Test Order',           route: '/dashboard/test-order',   icon: 'test-pipe'     },
  { label: 'Review Order',         route: '/dashboard/review-order', icon: 'clipboard-check' },
  { label: 'Billing',              route: '/dashboard/billing',      icon: 'file-invoice', badge: 'billing' },

  { caption: 'Lab Workflow' },
  { label: 'Sample Collection',    route: '/dashboard/collection', icon: 'droplet'       },
  { label: 'Sample Tracking',      route: '/dashboard/tracking',     icon: 'timeline',     badge: 'tracking' },
  { label: 'Result Entry',         route: '/dashboard/results',     icon: 'writing'       },
  { label: 'Result Validation',    route: '/dashboard/validation',  icon: 'clipboard-check' },
  { label: 'Reports',              route: '/dashboard/reports',     icon: 'file-text',    badge: 'reports'  },

  { caption: 'Administration' },
  { label: 'Staff Management', route: '/dashboard/staff', icon: 'users' },

  { caption: 'Records' },
  { label: 'Patient History',      route: '/dashboard/history',      icon: 'history'       },
  { label: 'Analytics',            route: '/dashboard/analytics',    icon: 'chart-bar'     },
  { label: 'Settings',             route: '/dashboard/settings',     icon: 'settings'      },
  { label: 'Admin Center',         route: '/dashboard/admin',         icon: 'shield-check'  },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgClass, AsyncPipe, UserChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css',
})
export class SidebarComponent implements OnInit, OnDestroy {
  protected readonly sidebar   = inject(SidebarService);
  protected readonly session = inject(UserSessionService);
  protected readonly multiStaffEnabled = environment.features.multiStaff;
  protected readonly nav$      = inject(NavigationService);
  protected get nav(): NavEntry[] {
    return NAV.filter(entry => !('route' in entry) || entry.route !== '/dashboard/analytics'
      || this.session.hasPermission('ANALYTICS_READ'));
  }
  protected readonly isSection = isSection;

  badges: NavBadges = { billing: 0, reports: 0, tracking: 0 };
  private sub!: Subscription;

  ngOnInit(): void {
    this.sub = this.nav$.badges$.subscribe(b => this.badges = b);
  }
  ngOnDestroy(): void { this.sub.unsubscribe(); }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.sidebar.closeMobile();
  }
}
