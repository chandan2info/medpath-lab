import { Injectable, computed, inject, signal } from '@angular/core';
import { AnalyticsSnapshot, DateRange, AnalyticsKpi, TrendPoint, StatusSlice, DepartmentTat, TopTest, ReferringDoctor } from '../models/analytics.models';
import { LabWorkflowFacade } from '../../workflow/data-access/lab-workflow.facade';
import { PatientFlowFacade } from '../../test-order/data-access/patient-flow.facade';

const MONEY = (value: number) => `₹${Math.round(value).toLocaleString('en-IN')}`;
const STATUS_COLORS: Record<StatusSlice['status'], string> = {
  pending:'#EF9F27', processing:'#5367FE', ready:'#3DC9A8', dispatched:'#0F6E56', critical:'#E24B4A',
};

/** Analytics are calculated from the same local workflow records shown by the LIS screens. */
@Injectable({ providedIn: 'root' })
export class AnalyticsFacade {
  private readonly store = inject(LabWorkflowFacade);
  private readonly flow = inject(PatientFlowFacade);
  private readonly _range = signal<DateRange>('7d');
  private readonly _departmentFilter = signal<string | 'all'>('all');
  private readonly _loading = signal(false);

  readonly range = this._range.asReadonly();
  readonly departmentFilter = this._departmentFilter.asReadonly();
  readonly loading = this._loading.asReadonly();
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

  private buildSnapshot(): AnalyticsSnapshot {
    const range = this._range();
    const days: Record<DateRange, number> = { today:1, '7d':7, '30d':30, quarter:90 };
    const cutoff = Date.now() - days[range] * 86_400_000;
    const visits = this.store.visits().filter(item => Date.parse(item.createdAt) >= cutoff);
    const orders = this.store.orders().filter(item => Date.parse(item.createdAt) >= cutoff);
    const orderIds = new Set(orders.map(item => item.id));
    const invoices = this.store.invoices().filter(item => orderIds.has(item.orderId));
    const samples = this.store.samples().filter(item => orderIds.has(item.orderId));
    const reports = this.store.reports().filter(item => samples.some(sample => sample.id === item.sampleId));
    const revenue = invoices.reduce((sum, invoice) => sum + invoice.amountReceived, 0);
    const dues = invoices.reduce((sum, invoice) => sum + invoice.balanceDue, 0);
    const critical = this.store.results().filter(result => samples.some(sample => sample.id === result.sampleId)
      && Object.values(result.parameterDetails ?? {}).some(detail => detail.flag === 'critical')).length;
    const statuses: StatusSlice[] = [
      { status:'pending', label:'Pending', count:samples.filter(sample => sample.status === 'collected').length, color:STATUS_COLORS.pending },
      { status:'processing', label:'Processing', count:samples.filter(sample => ['received','processing','results-entered'].includes(sample.status)).length, color:STATUS_COLORS.processing },
      { status:'ready', label:'Ready', count:samples.filter(sample => ['awaiting-validation','validated'].includes(sample.status)).length, color:STATUS_COLORS.ready },
      { status:'dispatched', label:'Dispatched', count:reports.filter(report => report.status === 'dispatched').length, color:STATUS_COLORS.dispatched },
      { status:'critical', label:'Critical', count:critical, color:STATUS_COLORS.critical },
    ];
    const trend: TrendPoint[] = Array.from({ length:7 }, (_, offset) => {
      const day = new Date(Date.now() - (6 - offset) * 86_400_000);
      const dayKey = day.toISOString().slice(0,10);
      const dayOrders = orders.filter(order => order.createdAt.slice(0,10) === dayKey);
      const dayIds = new Set(dayOrders.map(order => order.id));
      return { label:day.toLocaleDateString('en-GB', { weekday:'short' }), volume:dayOrders.length,
        revenue:invoices.filter(invoice => dayIds.has(invoice.orderId)).reduce((sum, invoice) => sum + invoice.amountReceived, 0) };
    });
    const tests = new Map<string, { orders:number; revenue:number }>();
    for (const order of orders) for (const id of order.testIds) {
      const test = this.flow.allTests.find(item => item.id === id);
      const prior = tests.get(id) ?? { orders:0, revenue:0 };
      tests.set(id, { orders:prior.orders + 1, revenue:prior.revenue + (test?.price ?? 0) });
    }
    const topTests = [...tests.entries()].map(([id, metric]) => ({
      id, name:this.flow.allTests.find(item => item.id === id)?.name ?? id,
      orders:metric.orders, revenue:MONEY(metric.revenue), changePercent:0,
    })).sort((a,b) => b.orders - a.orders).slice(0,5);
    const doctors = new Map<string, { referrals:number; revenue:number }>();
    for (const order of orders) {
      const visit = visits.find(item => item.id === order.visitId);
      const name = visit?.refDoctor || 'Self / Walk-in';
      const prior = doctors.get(name) ?? { referrals:0, revenue:0 };
      doctors.set(name, { referrals:prior.referrals + 1, revenue:prior.revenue + order.total });
    }
    const topDoctors: ReferringDoctor[] = [...doctors.entries()].map(([name, metric], index) => ({
      id:`doctor-${index + 1}`, name, clinic:'Not recorded', referrals:metric.referrals,
      revenue:MONEY(metric.revenue), changePercent:0,
    })).sort((a,b) => b.referrals - a.referrals).slice(0,5);
    const departments = new Map<string, DepartmentTat>();
    for (const sample of samples) {
      for (const id of sample.testIds) {
        const test = this.flow.allTests.find(item => item.id === id);
        const department = test?.category ?? 'Other';
        const key = department.toLowerCase().replace(/[^a-z]+/g, '-');
        const ageHours = Math.max(0, (Date.now() - Date.parse(sample.collectedAt)) / 3_600_000);
        const prior = departments.get(key);
        departments.set(key, prior
          ? { ...prior, samples:prior.samples + 1, avgHours:(prior.avgHours * prior.samples + ageHours) / (prior.samples + 1) }
          : { id:key, department, avgHours:ageHours, targetHours:4, samples:1 });
      }
    }
    const sampleCount = samples.length;
    const processedCount = samples.filter(sample => sample.status !== 'collected').length;
    return {
      range, collectionRatePct:orders.length ? Math.round(sampleCount / orders.length * 100) : 0,
      outstandingDues:MONEY(dues),
      kpis:[
        { id:'revenue', label:'Revenue', value:MONEY(revenue), delta:'Recorded payments', deltaType:'neutral', icon:'currency-rupee', variant:'primary', spark:'0,20 16,18 32,16 48,14 64,12 80,10 100,8' },
        { id:'samples', label:'Samples processed', value:String(processedCount), delta:'Current workflow records', deltaType:'neutral', icon:'test-pipe', variant:'accent', spark:'0,20 16,18 32,16 48,14 64,12 80,10 100,8' },
        { id:'tat', label:'Avg turnaround', value:'—', delta:'No validated timing history', deltaType:'neutral', icon:'clock-hour-4', variant:'accent', spark:'0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id:'critical', label:'Critical flags', value:String(critical), delta:'From saved result flags', deltaType:'neutral', icon:'alert-triangle', variant:'danger', spark:'0,16 16,16 32,16 48,16 64,16 80,16 100,16' },
        { id:'collect', label:'Collection rate', value:`${Math.round(sampleCount / Math.max(orders.length, 1) * 100)}%`, delta:'Samples / orders', deltaType:'neutral', icon:'wallet', variant:'warning', spark:'0,20 16,18 32,16 48,14 64,12 80,10 100,8' },
      ],
      trend, statusBreakdown:statuses, departmentTat:[...departments.values()], topTests, topDoctors,
    };
  }

  setRange(range: DateRange): void {
    if (range === this._range()) return;
    this._loading.set(true);
    this._range.set(range);
    setTimeout(() => this._loading.set(false), 120);
  }
  setDepartmentFilter(id: string | 'all'): void { this._departmentFilter.set(id); }
  refresh(): void { this._loading.set(true); setTimeout(() => this._loading.set(false), 120); }
}
