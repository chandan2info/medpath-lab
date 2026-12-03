import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { KpiCard } from '../../../shared/models/lis.models';
import { BillingApiService, InvoiceDto } from '../../billing/data-access/billing-api.service';
import { SpecimenApiService, SpecimenDto } from '../../specimens/data-access/specimen-api.service';
import { ReportsApiService, ReportDto } from '../../reports/data-access/reports-api.service';
import { VisitApiService, VisitDto } from '../../patient-registration/data-access/visit-api.service';

export interface DashboardAlert {
  id: string;
  level: 'red' | 'amber' | 'teal';
  text: string;
  time: string;
  actionLabel?: string;
  actionRoute?: string;
}

/** Legacy dashboard metrics now read from the Excel-backed REST APIs. */
@Injectable({ providedIn: 'root' })
export class DashboardFacade {
  private readonly billingApi = inject(BillingApiService);
  private readonly specimenApi = inject(SpecimenApiService);
  private readonly reportsApi = inject(ReportsApiService);
  private readonly visitsApi = inject(VisitApiService);

  private readonly _invoices = signal<InvoiceDto[]>([]);
  private readonly _samples = signal<SpecimenDto[]>([]);
  private readonly _reports = signal<ReportDto[]>([]);
  private readonly _visits = signal<VisitDto[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() { this.refresh(); }

  readonly worklist = this._samples.asReadonly();
  readonly kpis = computed<KpiCard[]>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const visitsToday = this._visits().filter(visit => visit.createdAt.slice(0, 10) === today).length;
    const queue = this._samples().filter(sample => !['validated', 'rejected', 'cancelled'].includes(sample.status)).length;
    const reportsReady = this._reports().filter(report => report.status === 'generated').length;
    const duesPaise = this._invoices().reduce((sum, invoice) => sum + invoice.balancePaise, 0);
    const dueCount = this._invoices().filter(invoice => invoice.balancePaise > 0).length;
    return [
      { id:'patients', label:'Patients today', value:visitsToday, delta:'From recorded visits', icon:'users', barPct:Math.min(100, visitsToday * 12), barColor:'teal' },
      { id:'queue', label:'Samples in queue', value:queue, delta:'From active specimen records', icon:'test-pipe', barPct:Math.min(100, queue * 18), barColor:'amber' },
      { id:'reports', label:'Reports ready', value:reportsReady, delta:'Awaiting finalization / dispatch', icon:'file-text', barPct:Math.min(100, reportsReady * 20), barColor:'teal' },
      { id:'dues', label:'Pending payments', value:`₹${(duesPaise / 100).toLocaleString('en-IN')}`, delta:`${dueCount} invoices due`, icon:'currency-rupee', barPct:Math.min(100, duesPaise / 10000), barColor:'red' },
    ];
  });

  readonly alerts = computed<DashboardAlert[]>(() => {
    const pendingReports = this._reports().filter(report => report.status === 'generated').length;
    const unpaid = this._invoices().filter(invoice => invoice.balancePaise > 0);
    const alerts: DashboardAlert[] = [];
    if (pendingReports) alerts.push({ id:'reports-pending-dispatch', level:'amber', text:`${pendingReports} report${pendingReports === 1 ? '' : 's'} awaiting finalization or dispatch.`, time:'Updated from local records', actionLabel:'Review reports', actionRoute:'/dashboard/reports' });
    if (unpaid.length) alerts.push({ id:'unpaid-invoices', level:'amber', text:`${unpaid.length} invoice${unpaid.length === 1 ? '' : 's'} have a balance due.`, time:'Updated from local records', actionLabel:'Review billing', actionRoute:'/dashboard/billing' });
    return alerts;
  });

  readonly stats = computed(() => ({
    revenue:`₹${(this._invoices().reduce((sum, invoice) => sum + invoice.paidPaise, 0) / 100).toLocaleString('en-IN')}`,
    samples:this._samples().length,
    reportsDone:this._reports().filter(report => report.status === 'finalized').length,
  }));

  refresh(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      invoices: this.billingApi.invoices(undefined, 100),
      samples: this.specimenApi.queue({ limit: 100 }),
      reports: this.reportsApi.list({ limit: 100 }),
      visits: this.visitsApi.all(),
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: data => {
        this._invoices.set(data.invoices.data.items);
        this._samples.set(data.samples.data.items);
        this._reports.set(data.reports.data.items);
        this._visits.set(data.visits.data.items);
      },
      error: error => this.error.set(error instanceof Error ? error.message : 'Unable to refresh dashboard data from the local Excel APIs.'),
    });
  }
}
