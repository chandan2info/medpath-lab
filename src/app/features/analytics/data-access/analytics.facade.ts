import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { AnalyticsSnapshot, DateRange, AnalyticsKpi, TrendPoint, StatusSlice, DepartmentTat, TopTest, ReferringDoctor } from '../models/analytics.models';
import { BillingApiService, InvoiceDto } from '../../billing/data-access/billing-api.service';
import { SpecimenApiService, SpecimenDto } from '../../specimens/data-access/specimen-api.service';
import { ResultsApiService, ResultSetDto } from '../../results/data-access/results-api.service';
import { ReportsApiService, ReportDto } from '../../reports/data-access/reports-api.service';
import { OrderApiService, BackendOrderDto } from '../../test-order/data-access/order-api.service';
import { VisitApiService, VisitDto } from '../../patient-registration/data-access/visit-api.service';
import { CatalogueApiService, CatalogueTestDto } from '../../test-order/data-access/catalogue-api.service';

const MONEY = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const STATUS_COLORS: Record<StatusSlice['status'], string> = {
  pending: '#EF9F27', processing: '#5367FE', ready: '#3DC9A8', dispatched: '#0F6E56', critical: '#E24B4A',
};

/** Analytics read directly from the local Excel-backed APIs; no browser demo store is used. */
@Injectable({ providedIn: 'root' })
export class AnalyticsFacade {
  private readonly billingApi = inject(BillingApiService);
  private readonly specimenApi = inject(SpecimenApiService);
  private readonly resultsApi = inject(ResultsApiService);
  private readonly reportsApi = inject(ReportsApiService);
  private readonly orderApi = inject(OrderApiService);
  private readonly visitApi = inject(VisitApiService);
  private readonly catalogueApi = inject(CatalogueApiService);

  private readonly _range = signal<DateRange>('7d');
  private readonly _departmentFilter = signal<string | 'all'>('all');
  private readonly _loading = signal(false);
  private readonly _error = signal('');
  private readonly _invoices = signal<InvoiceDto[]>([]);
  private readonly _orders = signal<BackendOrderDto[]>([]);
  private readonly _visits = signal<VisitDto[]>([]);
  private readonly _samples = signal<SpecimenDto[]>([]);
  private readonly _results = signal<ResultSetDto[]>([]);
  private readonly _reports = signal<ReportDto[]>([]);
  private readonly _catalogue = signal<CatalogueTestDto[]>([]);

  readonly range = this._range.asReadonly();
  readonly departmentFilter = this._departmentFilter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  private readonly _snapshot = computed<AnalyticsSnapshot>(() => this.buildSnapshot());

  readonly kpis = computed<AnalyticsKpi[]>(() => this._snapshot().kpis);
  readonly trend = computed<TrendPoint[]>(() => this._snapshot().trend);
  readonly statusBreakdown = computed<StatusSlice[]>(() => this._snapshot().statusBreakdown);
  readonly collectionRatePct = computed<number>(() => this._snapshot().collectionRatePct);
  readonly outstandingDues = computed<string>(() => this._snapshot().outstandingDues);
  readonly allDepartments = computed<DepartmentTat[]>(() => this._snapshot().departmentTat);
  readonly departmentTat = computed<DepartmentTat[]>(() => {
    const rows = this._snapshot().departmentTat;
    const filter = this._departmentFilter();
    return filter === 'all' ? rows : rows.filter(row => row.id === filter);
  });
  readonly topTests = computed<TopTest[]>(() => this._snapshot().topTests);
  readonly topDoctors = computed<ReferringDoctor[]>(() => this._snapshot().topDoctors);
  readonly totalSamplesInStatus = computed(() => this.statusBreakdown().reduce((sum, row) => sum + row.count, 0));
  readonly departmentsOverTarget = computed(() => this._snapshot().departmentTat.filter(row => row.avgHours > row.targetHours).length);

  constructor() { this.refresh(); }

  refresh(): void {
    this._loading.set(true);
    this._error.set('');
    forkJoin({
      invoices: this.billingApi.invoices(undefined, 100),
      orders: this.orderApi.placed(),
      visits: this.visitApi.all(),
      samples: this.specimenApi.queue({ limit: 100 }),
      results: this.resultsApi.list(),
      reports: this.reportsApi.list({ limit: 100 }),
      catalogue: this.catalogueApi.tests('', undefined, 200),
    }).pipe(finalize(() => this._loading.set(false))).subscribe({
      next: data => {
        this._invoices.set(data.invoices.data.items);
        this._orders.set(data.orders.data.items);
        this._visits.set(data.visits.data.items);
        this._samples.set(data.samples.data.items);
        this._results.set(data.results.data.items);
        this._reports.set(data.reports.data.items);
        this._catalogue.set(data.catalogue.data.items.filter(item => item.active));
      },
      error: error => this._error.set(error instanceof Error ? error.message : 'Unable to load analytics from the local Excel records.'),
    });
  }

  private buildSnapshot(): AnalyticsSnapshot {
    const range = this._range();
    const days: Record<DateRange, number> = { today: 1, '7d': 7, '30d': 30, quarter: 90 };
    const cutoff = Date.now() - days[range] * 86_400_000;
    const inRange = (value?: string) => !!value && Number.isFinite(Date.parse(value)) && Date.parse(value) >= cutoff;
    const orders = this._orders().filter(order => inRange(order.createdAt));
    const samples = this._samples().filter(sample => inRange(sample.collectedAt));
    const sampleIds = new Set(samples.map(sample => sample.id));
    const results = this._results().filter(result => sampleIds.has(result.specimenId));
    const resultIds = new Set(results.map(result => result.id));
    const reports = this._reports().filter(report => resultIds.has(report.resultSetId));
    const invoices = this._invoices();
    const paidPaise = invoices.reduce((sum, invoice) => sum + invoice.paidPaise, 0);
    const duesPaise = invoices.reduce((sum, invoice) => sum + invoice.balancePaise, 0);
    const critical = results.filter(result => result.values.some(value =>
      value.classification === 'critical_low' || value.classification === 'critical_high')).length;

    const statuses: StatusSlice[] = [
      { status: 'pending', label: 'Pending collection', count: samples.filter(sample => sample.status === 'collected').length, color: STATUS_COLORS.pending },
      { status: 'processing', label: 'Processing', count: samples.filter(sample => ['received', 'processing', 'results_entered'].includes(sample.status)).length, color: STATUS_COLORS.processing },
      { status: 'ready', label: 'Ready / validated', count: samples.filter(sample => ['awaiting_validation', 'validated'].includes(sample.status)).length, color: STATUS_COLORS.ready },
      { status: 'dispatched', label: 'Reports finalized', count: reports.filter(report => report.status === 'finalized').length, color: STATUS_COLORS.dispatched },
      { status: 'critical', label: 'Critical result sets', count: critical, color: STATUS_COLORS.critical },
    ];

    const trend: TrendPoint[] = Array.from({ length: 7 }, (_, offset) => {
      const day = new Date(Date.now() - (6 - offset) * 86_400_000);
      const dayKey = day.toISOString().slice(0, 10);
      return { label: day.toLocaleDateString('en-GB', { weekday: 'short' }),
        volume: samples.filter(sample => sample.collectedAt?.slice(0, 10) === dayKey).length };
    });

    const testMetrics = new Map<string, number>();
    for (const order of orders) for (const id of order.testIds) testMetrics.set(id, (testMetrics.get(id) ?? 0) + 1);
    const testNames = new Map(this._catalogue().map(test => [test.id, test.name]));
    const topTests: TopTest[] = [...testMetrics.entries()]
      .map(([id, count]) => ({ id, name: testNames.get(id) ?? id, orders: count, revenue: 'Not itemized', changePercent: undefined }))
      .sort((a, b) => b.orders - a.orders).slice(0, 5);

    const visitById = new Map(this._visits().map(visit => [visit.id, visit]));
    const doctorMetrics = new Map<string, { referrals: number; revenuePaise: number }>();
    for (const order of orders) {
      const doctor = visitById.get(order.visitId)?.referringDoctor?.trim() || 'Self / Walk-in';
      const current = doctorMetrics.get(doctor) ?? { referrals: 0, revenuePaise: 0 };
      doctorMetrics.set(doctor, { referrals: current.referrals + 1, revenuePaise: current.revenuePaise + order.totalPaise });
    }
    const topDoctors: ReferringDoctor[] = [...doctorMetrics.entries()]
      .map(([name, metric], index) => ({
        id: `referrer-${index + 1}`, name, clinic: '', referrals: metric.referrals,
        revenue: MONEY(metric.revenuePaise), changePercent: undefined,
      }))
      .sort((a, b) => b.referrals - a.referrals).slice(0, 5);

    const testById = new Map(this._catalogue().map(test => [test.id, test]));
    const tat = new Map<string, { department: string; totalHours: number; targetHours: number; samples: number }>();
    for (const sample of samples) {
      if (sample.status !== 'validated' || !sample.statusChangedAt || !sample.collectedAt) continue;
      const elapsed = (Date.parse(sample.statusChangedAt) - Date.parse(sample.collectedAt)) / 3_600_000;
      if (!Number.isFinite(elapsed) || elapsed < 0) continue;
      for (const id of sample.testIds ?? []) {
        const test = testById.get(id);
        const department = test?.category ?? 'Other';
        const key = department.toLowerCase().replace(/[^a-z]+/g, '-');
        const target = test?.tatHours ?? 0;
        const current = tat.get(key) ?? { department, totalHours: 0, targetHours: 0, samples: 0 };
        tat.set(key, { department, totalHours: current.totalHours + elapsed,
          targetHours: current.targetHours + target, samples: current.samples + 1 });
      }
    }
    const departmentTat: DepartmentTat[] = [...tat.entries()].map(([id, value]) => ({
      id, department: value.department,
      avgHours: Math.round(value.totalHours / value.samples * 10) / 10,
      targetHours: Math.round(value.targetHours / value.samples * 10) / 10,
      samples: value.samples,
    }));

    const processedCount = samples.filter(sample => ['results_entered', 'awaiting_validation', 'validated'].includes(sample.status)).length;
    const collectionRate = orders.length ? Math.round(samples.length / orders.length * 100) : 0;
    const avgTat = departmentTat.length
      ? departmentTat.reduce((sum, item) => sum + item.avgHours * item.samples, 0) / departmentTat.reduce((sum, item) => sum + item.samples, 0)
      : null;

    return {
      range, collectionRatePct: collectionRate, outstandingDues: MONEY(duesPaise),
      kpis: [
        { id: 'revenue', label: 'Payments received', value: MONEY(paidPaise), delta: 'All-time invoice ledger', deltaType: 'neutral', icon: 'currency-rupee', variant: 'primary', spark: '0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id: 'samples', label: 'Samples processed', value: String(processedCount), delta: `Within selected ${range} range`, deltaType: 'neutral', icon: 'test-pipe', variant: 'accent', spark: '0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id: 'tat', label: 'Average turnaround', value: avgTat === null ? '—' : `${avgTat.toFixed(1)}h`, delta: 'Validated specimens only', deltaType: 'neutral', icon: 'clock-hour-4', variant: 'accent', spark: '0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id: 'critical', label: 'Critical result sets', value: String(critical), delta: 'Saved result classifications', deltaType: 'neutral', icon: 'alert-triangle', variant: 'danger', spark: '0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id: 'collect', label: 'Collection rate', value: `${collectionRate}%`, delta: 'Collected specimens / placed orders', deltaType: 'neutral', icon: 'wallet', variant: 'warning', spark: '0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
      ],
      trend, statusBreakdown: statuses, departmentTat, topTests, topDoctors,
    };
  }

  setRange(range: DateRange): void { this._range.set(range); }
  setDepartmentFilter(id: string | 'all'): void { this._departmentFilter.set(id); }
}
