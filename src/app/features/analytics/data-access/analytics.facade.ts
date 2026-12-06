import { Injectable, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { DateRange, AnalyticsKpi, TrendPoint, StatusSlice, DepartmentTat, TopTest, ReferringDoctor } from '../models/analytics.models';
import { AnalyticsApiService, AnalyticsSummaryDto } from './analytics-api.service';

const money = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const STATUS_COLORS: Record<string, string> = {
  pending: '#E9AE45', processing: '#4C91E8', validation: '#A887E8',
  ready: '#23BFA4', completed: '#16866F', critical: '#E56C78',
};
const localIsoDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** Read-only analytics projection supplied by the backend aggregation endpoint. */
@Injectable({ providedIn: 'root' })
export class AnalyticsFacade {
  private readonly api = inject(AnalyticsApiService);
  private readonly _range = signal<DateRange>('7d');
  private readonly _departmentFilter = signal<string | 'all'>('all');
  private readonly _loading = signal(false);
  private readonly _error = signal('');
  private readonly _summary = signal<AnalyticsSummaryDto | null>(null);

  readonly range = this._range.asReadonly();
  readonly departmentFilter = this._departmentFilter.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private readonly snapshot = computed<AnalyticsSummaryDto | null>(() => this._summary());
  readonly kpis = computed<AnalyticsKpi[]>(() => {
    const s = this.snapshot();
    if (!s) return [];
    const tat = s.averageTatMinutes === null ? '—' : this.formatDuration(s.averageTatMinutes);
    return [
      { id: 'orders', label: 'Tests ordered', value: String(s.totalOrders), delta: 'Orders created in selected period', deltaType: 'neutral', icon: 'clipboard-list', variant: 'primary', spark: '' },
      { id: 'samples', label: 'Samples received', value: String(s.collectedSamples), delta: `${s.collectionRatePct}% collection rate`, deltaType: 'neutral', icon: 'test-pipe', variant: 'accent', spark: '' },
      { id: 'reports', label: 'Reports delivered', value: String(s.reportsDelivered), delta: 'Finalized reports in selected period', deltaType: 'neutral', icon: 'file-check', variant: 'accent', spark: '' },
      { id: 'tat', label: 'Average TAT', value: tat, delta: 'Validated specimens with timestamps', deltaType: 'neutral', icon: 'clock-hour-4', variant: 'primary', spark: '' },
      { id: 'received', label: 'Payments received', value: money(s.paymentsReceivedPaise), delta: 'Payments recorded in selected period', deltaType: 'neutral', icon: 'currency-rupee', variant: 'accent', spark: '' },
      { id: 'dues', label: 'Outstanding dues', value: money(s.outstandingDuesPaise), delta: 'Current unpaid invoice balance', deltaType: 'neutral', icon: 'wallet', variant: 'warning', spark: '' },
    ];
  });
  readonly trend = computed<TrendPoint[]>(() => (this.snapshot()?.trend ?? []).map(p => ({ label: p.label, volume: p.samples, averageTatHours: p.averageTatMinutes === null ? null : (p.averageTatMinutes ?? 0) / 60 })));
  readonly statusBreakdown = computed<StatusSlice[]>(() => (this.snapshot()?.statusBreakdown ?? []).map(s => ({
    status: s.status as StatusSlice['status'], label: s.label, count: s.count,
    color: STATUS_COLORS[s.status] ?? '#9A8AAE',
  })));
  readonly collectionRatePct = computed(() => this.snapshot()?.collectionRatePct ?? 0);
  readonly outstandingDues = computed(() => money(this.snapshot()?.outstandingDuesPaise ?? 0));
  readonly allDepartments = computed<DepartmentTat[]>(() => {
    const summary = this.snapshot();
    return (summary?.departments ?? []).map(name => {
      const metric = summary?.departmentTat.find(item => item.department === name);
      return { id: name, department: name, samples: metric?.samples ?? 0,
        avgHours: metric ? Math.round(metric.averageHours * 10) / 10 : 0,
        targetHours: metric ? Math.round(metric.targetHours * 10) / 10 : 0 };
    });
  });
  readonly departmentTat = computed(() => {
    const rows = this.allDepartments();
    const selected = this._departmentFilter();
    return selected === 'all' ? rows : rows.filter(row => row.id === selected);
  });
  readonly topTests = computed<TopTest[]>(() => (this.snapshot()?.topTests ?? []).map(t => ({
    id: t.testId, name: t.name, orders: t.orderCount, revenue: money(t.revenuePaise),
  })));
  readonly topDoctors = computed<ReferringDoctor[]>(() => (this.snapshot()?.referringProviders ?? []).map((d, index) => ({
    id: `provider-${index}`, name: d.name, clinic: '', referrals: d.referralCount, revenue: money(d.revenuePaise),
  })));
  readonly totalSamplesInStatus = computed(() => this.statusBreakdown().reduce((sum, row) => sum + row.count, 0));
  readonly departmentsOverTarget = computed(() => this.departmentTat().filter(row => row.targetHours > 0 && row.avgHours > row.targetHours).length);
  readonly alerts = computed(() => this.snapshot()?.alerts ?? []);
  readonly totalOrders = computed(() => this.snapshot()?.totalOrders ?? 0);
  readonly criticalResultSets = computed(() => this.snapshot()?.criticalResultSets ?? 0);

  constructor() { this.refresh(); }

  refresh(): void {
    const today = new Date();
    const days: Record<DateRange, number> = { today: 0, '7d': 6, '30d': 29, quarter: 89 };
    const from = new Date(today);
    from.setDate(today.getDate() - days[this._range()]);
    const fromText = localIsoDate(from);
    const toText = localIsoDate(today);
    this._loading.set(true);
    this._error.set('');
    this.api.summary(fromText, toText, this._departmentFilter())
      .pipe(finalize(() => this._loading.set(false)))
      .subscribe({
        next: response => this._summary.set(response.data),
        error: error => {
          this._error.set(error?.error?.error?.message ?? error?.message ?? 'Unable to load analytics from the backend.');
        },
      });
  }

  setRange(range: DateRange): void {
    if (this._range() === range) return;
    this._range.set(range);
    this.refresh();
  }

  setDepartmentFilter(id: string | 'all'): void {
    if (this._departmentFilter() === id) return;
    this._departmentFilter.set(id);
    this.refresh();
  }

  private formatDuration(minutes: number): string {
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remaining = minutes % 60;
    return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
  }
}
