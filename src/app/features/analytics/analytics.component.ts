import { Component, inject, computed, ChangeDetectionStrategy } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  NgApexchartsModule,
  ApexAxisChartSeries,
  ApexChart,
  ApexYAxis,
  ApexStroke,
  ApexFill,
  ApexGrid,
  ApexTooltip,
  ApexDataLabels,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexPlotOptions,
} from 'ng-apexcharts';
import { AnalyticsFacade } from './data-access/analytics.facade';
import { DateRange, TopTest, ReferringDoctor } from './models/analytics.models';
import { TableSort } from '../../shared/utils/table-sort';

/** "₹4,750" → 4750, for numeric sorting of currency-string columns. */
const toAmount = (revenue: string): number => Number(revenue.replace(/[^\d.-]/g, '')) || 0;

interface RangeOption {
  id: DateRange;
  label: string;
}

const RANGE_OPTIONS: RangeOption[] = [
  { id: 'today',   label: 'Today' },
  { id: '7d',      label: '7 Days' },
  { id: '30d',     label: '30 Days' },
  { id: 'quarter', label: 'Quarter' },
];

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [NgClass, RouterLink, NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './analytics.component.html',
  styleUrl: './analytics.component.css',
})
export class AnalyticsComponent {
  protected readonly data = inject(AnalyticsFacade);
  protected readonly rangeOptions = RANGE_OPTIONS;
  protected readonly Math = Math;

  // ── Table sorting (Top tests / Top referring doctors) ───────
  protected readonly testsSort = new TableSort<TopTest>('orders', 'desc', {
    revenue: row => toAmount(row.revenue),
  });
  protected readonly sortedTopTests = computed(() => this.testsSort.apply(this.data.topTests()));

  protected readonly doctorsSort = new TableSort<ReferringDoctor>('referrals', 'desc', {
    revenue: row => toAmount(row.revenue),
  });
  protected readonly sortedTopDoctors = computed(() => this.doctorsSort.apply(this.data.topDoctors()));

  activeRange(id: DateRange): boolean {
    return this.data.range() === id;
  }

  selectRange(id: DateRange): void {
    this.data.setRange(id);
  }

  selectDepartment(id: string | 'all'): void {
    this.data.setDepartmentFilter(id);
  }

  exportReport(): void {
    const rows = [
      ['Metric', 'Value'],
      ...this.data.kpis().map(item => [item.label, item.value]),
      ['Date range', this.data.range()],
      ['Department', this.data.departmentFilter()],
    ];
    const csv = rows.map(row => row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(',')).join('\\r\\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'medpath-analytics.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  testBarWidth(value: number): number {
    const maximum = Math.max(1, ...this.data.topTests().map(test => test.orders));
    return Math.max(5, Math.round((value / maximum) * 100));
  }

  tatFlag(avg: number, target: number): 'over' | 'at' {
    return avg > target ? 'over' : 'at';
  }

  tatPct(avg: number, target: number): number {
    return Math.min(100, Math.round((avg / (target * 1.4)) * 100));
  }

  // ── Sample volume and turnaround trend ─────────────────────
  protected readonly trendSeries = computed<ApexAxisChartSeries>(() => {
    const t = this.data.trend();
    return [
      { name: 'Samples collected', type: 'column', data: t.map(p => p.volume) },
      ...(t.some(p => p.averageTatHours !== null && p.averageTatHours !== undefined)
        ? [{ name: 'Average TAT (h)', type: 'line', data: t.map(p => p.averageTatHours ?? null) }]
        : []),
    ] as ApexAxisChartSeries;
  });

  protected readonly trendCategories = computed<string[]>(() =>
    this.data.trend().map(p => p.label)
  );

  protected readonly trendChart: ApexChart = {
    type: 'line',
    height: 280,
    fontFamily: 'DM Sans, system-ui, sans-serif',
    toolbar: { show: false },
    zoom: { enabled: false },
    animations: { speed: 350 },
  };
  protected readonly trendStroke: ApexStroke = { curve: 'smooth', width: [0, 3] };
  protected readonly trendFill: ApexFill = {
    type: 'gradient',
    gradient: { shadeIntensity: 1, opacityFrom: 0.24, opacityTo: 0.03, stops: [0, 90, 100] },
  };
  protected readonly trendGrid: ApexGrid = {
    borderColor: 'var(--border-color)',
    strokeDashArray: 3,
    yaxis: { lines: { show: true } },
  };
  protected readonly trendDataLabels: ApexDataLabels = { enabled: false };
  protected readonly trendTooltip: ApexTooltip = { theme: 'dark', shared: true };
  protected readonly trendColors = ['#9270D8', '#19C6A5'];
  protected readonly trendLegend: ApexLegend = {
    position: 'top',
    horizontalAlign: 'right',
    fontSize: '12px',
    markers: { width: 8, height: 8 },
  };
  protected readonly trendYaxis: ApexYAxis[] = [
    { title: { text: undefined }, labels: { style: { fontSize: '11px' } } },
    { opposite: true, title: { text: 'TAT (h)' }, labels: { style: { fontSize: '10px' } } },
  ];
  protected readonly trendPlotOptions: ApexPlotOptions = {
    bar: { columnWidth: '42%', borderRadius: 4 },
  };

  // ── Status breakdown (donut) ─────────────────────────────────
  protected readonly statusSeries = computed<ApexNonAxisChartSeries>(() =>
    this.data.statusBreakdown().map(s => s.count)
  );
  protected readonly statusLabels = computed<string[]>(() =>
    this.data.statusBreakdown().map(s => s.label)
  );
  protected readonly statusColors = computed<string[]>(() =>
    this.data.statusBreakdown().map(s => s.color)
  );
  protected readonly statusChart: ApexChart = {
    type: 'donut',
    height: 220,
    fontFamily: 'DM Sans, system-ui, sans-serif',
    animations: { speed: 350 },
  };
  protected readonly statusLegend: ApexLegend = { show: false };
  protected readonly statusDataLabels: ApexDataLabels = { enabled: false };
  protected readonly statusPlotOptions: ApexPlotOptions = {
    pie: {
      donut: {
        size: '72%',
        labels: {
          show: true,
          total: { show: true, label: 'Samples', fontSize: '11px' },
          value: { fontSize: '18px', fontWeight: 500 },
        },
      },
    },
  };
}
