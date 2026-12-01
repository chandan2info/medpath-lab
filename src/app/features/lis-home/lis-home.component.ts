import { Component, inject, ChangeDetectionStrategy, signal, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { KpiCardComponent } from '../../shared/components/kpi-card/kpi-card.component';
import { StatusPillComponent } from '../../shared/components/status-pill/status-pill.component';
import { DashboardFacade } from '../dashboard/data-access/dashboard.facade';
import { UserSessionService } from '../../core/services/user-session.service';

@Component({
  selector: 'app-lis-home',
  standalone: true,
  imports: [RouterLink, DatePipe, KpiCardComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lis-home.component.html',
  styleUrl: './lis-home.component.css',
})
export class LisHomeComponent {
  protected readonly dash = inject(DashboardFacade);
  protected readonly session = inject(UserSessionService);

  protected today = signal(
    new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  );

  /** Derived worklist counts keep the dashboard badges in sync with the actual rows. */
  protected readonly statPendingCount = computed(
    () => this.dash.worklist().filter((sample) => sample.priority === 'stat').length
  );

  protected readonly criticalSampleCount = computed(
    () => this.dash.worklist().filter((sample) => sample.status === 'critical').length
  );

  protected readonly redAlertCount = computed(
    () => this.dash.alerts().filter((alert) => alert.level === 'red').length
  );

  alertDotClass(level: 'red' | 'amber' | 'teal'): string {
    return `alert-dot alert-dot--${level}`;
  }
}
