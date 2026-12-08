import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { finalize } from 'rxjs/operators';
import { KpiCard } from '../../../shared/models/lis.models';
import { SampleTrackingFacade } from '../../../features/specimens/data-access/sample-tracking.facade';
import { DashboardApiService, AlertDto, DashboardSummaryDto } from './dashboard-api.service';
import { BillingApiService, InvoiceDto } from '../../billing/data-access/billing-api.service';
import { VisitApiService, VisitDto } from '../../patient-registration/data-access/visit-api.service';
import { HttpLoadingService } from '../../../core/http/http-loading.service';

export interface DashboardAlert {
  id: string;
  level: 'red' | 'amber' | 'teal';
  text: string;
  time: string;
  actionLabel?: string;
  actionRoute?: string;
}

/** Dashboard counters and alerts are read from the local LIS APIs. */
@Injectable({ providedIn: 'root' })
export class DashboardFacade {
  private readonly dashboardApi = inject(DashboardApiService);
  private readonly billingApi = inject(BillingApiService);
  private readonly visitApi = inject(VisitApiService);
  private readonly tracking = inject(SampleTrackingFacade);
  private readonly httpLoading = inject(HttpLoadingService);

  private readonly _summary = signal<DashboardSummaryDto>({
    pendingSpecimens: 0, resultsAwaitingReview: 0, reportsReady: 0,
  });
  private readonly _invoices = signal<InvoiceDto[]>([]);
  private readonly _visits = signal<VisitDto[]>([]);
  private readonly _alerts = signal<DashboardAlert[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal('');

  readonly worklist = this.tracking.samples;
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly alerts = this._alerts.asReadonly();

  readonly kpis = computed<KpiCard[]>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const visitsToday = this._visits().filter(visit => visit.createdAt.slice(0, 10) === today).length;
    const queue = this._summary().pendingSpecimens;
    const reportsReady = this._summary().reportsReady;
    const dues = this._invoices().reduce((sum, invoice) => sum + invoice.balancePaise, 0) / 100;
    const dueCount = this._invoices().filter(invoice => invoice.balancePaise > 0).length;
    return [
      { id: 'patients', label: 'Patients today', value: visitsToday, delta: 'From saved visits', icon: 'users', barPct: Math.min(100, visitsToday * 10), barColor: 'teal' },
      { id: 'queue', label: 'Samples in queue', value: queue, delta: 'Local specimen worklist', icon: 'test-pipe', barPct: Math.min(100, queue * 10), barColor: 'amber' },
      { id: 'reports', label: 'Reports ready', value: reportsReady, delta: 'Awaiting dispatch', icon: 'file-text', barPct: Math.min(100, reportsReady * 10), barColor: 'teal' },
      { id: 'dues', label: 'Pending payments', value: `₹${dues.toLocaleString('en-IN')}`, delta: `${dueCount} invoices due`, icon: 'currency-rupee', barPct: Math.min(100, dues / 1000), barColor: 'red' },
    ];
  });

  readonly stats = computed(() => ({
    revenue: `₹${(this._invoices().reduce((sum, invoice) => sum + invoice.paidPaise, 0) / 100).toLocaleString('en-IN')}`,
    samples: this.worklist().length,
    reportsDone: this._summary().reportsReady,
  }));

  constructor() { this.refresh(true); }

  refresh(initialLoad = false): void {
    this._loading.set(true);
    if (initialLoad) this.httpLoading.beginAction('Loading your latest lab data…');
    this._error.set('');
    const failedSources: string[] = [];
    forkJoin({
      summary: this.dashboardApi.summary().pipe(catchError(() => { failedSources.push('summary'); return of(null); })),
      alerts: this.dashboardApi.alerts(undefined, 50).pipe(catchError(() => { failedSources.push('alerts'); return of(null); })),
      invoices: this.billingApi.invoices(undefined, 100).pipe(catchError(() => { failedSources.push('billing'); return of(null); })),
      visits: this.visitApi.all().pipe(catchError(() => { failedSources.push('visits'); return of(null); })),
    }).pipe(finalize(() => {
      this._loading.set(false);
      if (initialLoad) this.httpLoading.endAction();
    })).subscribe(data => {
      if (data.summary) this._summary.set(data.summary.data);
      if (data.invoices) this._invoices.set(data.invoices.data.items);
      if (data.visits) this._visits.set(data.visits.data.items);
      if (data.alerts) this._alerts.set(data.alerts.data.items.map(alert => this.toAlert(alert)));
      this._error.set(failedSources.length
        ? `Some dashboard information could not be loaded: ${failedSources.join(', ')}. Retry when the local service is available.`
        : '');
    });
  }

  private toAlert(alert: AlertDto): DashboardAlert {
    const critical = alert.severity === 'critical' || alert.severity === 'high';
    return {
      id: alert.id,
      level: critical ? 'red' : alert.severity === 'medium' ? 'amber' : 'teal',
      text: alert.title,
      time: alert.createdAt,
      actionLabel: alert.type === 'critical_result' ? 'Review result' : 'Open worklist',
      actionRoute: alert.type === 'critical_result' ? '/dashboard/validation' : '/dashboard/tracking',
    };
  }
}
