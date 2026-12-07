import { Component, ChangeDetectionStrategy, ChangeDetectorRef, computed, signal, inject, HostListener, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ReportsApiService, ReportDto } from '../reports/data-access/reports-api.service';
import { ReportsFacade, ReportDetail } from '../reports/data-access/reports.facade';
import { PatientHistoryFacade, HistoryPatientRecord, HistoryVisitRecord, HistoryInvoiceRecord } from './data-access/patient-history.facade';

type VisitRecord = HistoryVisitRecord;
type PatientRecord = HistoryPatientRecord;
interface PatientRow { patient: PatientRecord; latest: VisitRecord; }

@Component({
  selector: 'app-patient-history', standalone: true, imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patient-history.component.html', styleUrl: './patient-history.component.css',
})
export class PatientHistoryComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly historyService = inject(PatientHistoryFacade);
  private readonly reportsApi = inject(ReportsApiService);
  private readonly reportsFacade = inject(ReportsFacade);
  get allPatients(): PatientRecord[] { return this.historyService.patients(); }
  readonly viewTabs = ['All Patients', 'By Patient', 'By Test', 'Report Comparison', 'Trends & Analytics'];
  readonly detailTabs = ['History', 'Reports', 'Trends'];
  searchQ = signal('');
  selectedPatient = signal<PatientRecord | null>(null);
  patientModalOpen = signal(false);
  activeView = signal('All Patients');
  activeDetailTab = signal('History');
  dateRange = signal('3months');
  testFilter = signal('all');
  resultFilter = signal('all');
  paymentFilter = signal('all');
  genderFilter = signal('all');
  doctorFilter = signal('all');
  fromDate = signal('');
  toDate = signal('');
  menuPatientId = signal<string | null>(null);
  menuPosition = signal({ top: 0, left: 0 });
  notice = signal('');
  layout = signal<'list' | 'grid'>('list');
  selectedCompareOrders = signal<string[]>([]);
  trendParameter = signal('Haemoglobin');
  analyticsPatientId = signal('');
  analyticsPatient = computed(() => this.allPatients.find(p => p.id === this.analyticsPatientId()) ?? this.allPatients[0] ?? { id:'', name:'Select a patient', age:0, sex:'', mobile:'', initials:'', avatarClass:'', visits:[] });
  analyticsResultVisits = computed(() => this.analyticsPatient().visits.filter(visit => visit.results.length > 0).length);
  analyticsResultCount = computed(() => this.analyticsPatient().visits.reduce((count, visit) => count + visit.results.length, 0));
  countPatientTests(patient: PatientRecord): number { return patient.visits.reduce((sum, visit) => sum + visit.tests.length, 0); }
  page = signal(1);
  testPage = signal(1);
  pageSize = signal(10);
  moreFiltersOpen = false;

  availableTests = computed(() => [...new Set(this.allPatients.flatMap(p => p.visits.flatMap(v => v.tests)))].sort());
  availableDoctors = computed(() => [...new Set(this.allPatients.flatMap(p => p.visits.map(v => v.refDoctor)))].sort());
  filteredVisits = computed(() => {
    const now = new Date();
    const q = this.searchQ().trim().toLowerCase();
    const start = new Date(now);
    if (this.dateRange() === 'week') start.setDate(start.getDate() - 7);
    else if (this.dateRange() === 'month') start.setMonth(start.getMonth() - 1);
    else if (this.dateRange() === '3months') start.setMonth(start.getMonth() - 3);
    return this.allPatients.flatMap(patient => patient.visits.filter(visit => {
      const date = new Date(visit.dateValue + 'T00:00:00');
      const inDate = this.dateRange() === 'all' || (this.dateRange() === 'custom'
        ? (!this.fromDate() || visit.dateValue >= this.fromDate()) && (!this.toDate() || visit.dateValue <= this.toDate())
        : date >= start && date <= now);
      const matchesSearch = !q || [patient.name, patient.id, patient.mobile, visit.invoiceId, visit.orderId, ...visit.tests].some(value => value.toLowerCase().includes(q));
      const matchesTest = this.testFilter() === 'all' || visit.tests.includes(this.testFilter());
      const matchesResult = this.resultFilter() === 'all' || visit.resultStatus.toLowerCase() === this.resultFilter();
      const matchesPayment = this.paymentFilter() === 'all' || visit.paymentStatus.toLowerCase() === this.paymentFilter();
      const matchesGender = this.genderFilter() === 'all' || patient.sex.toLowerCase() === this.genderFilter();
      const matchesDoctor = this.doctorFilter() === 'all' || visit.refDoctor === this.doctorFilter();
      return inDate && matchesSearch && matchesTest && matchesResult && matchesPayment && matchesGender && matchesDoctor;
    }).map(visit => ({patient,visit}))).sort((a,b) => b.visit.dateValue.localeCompare(a.visit.dateValue));
  });
  filteredTestRows = computed(() => this.filteredVisits().flatMap(({ patient, visit }) =>
    visit.tests.map(test => ({ patient, visit, test }))
  ));
  filteredPatientRows = computed(() => {
    const map = new Map<string, PatientRow>();
    for (const item of this.filteredVisits()) {
      const current = map.get(item.patient.id);
      if (!current || item.visit.dateValue > current.latest.dateValue) map.set(item.patient.id,{patient:item.patient,latest:item.visit});
    }
    return [...map.values()].sort((a,b) => b.latest.dateValue.localeCompare(a.latest.dateValue));
  });
  pageRows = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filteredPatientRows().slice(start,start + this.pageSize());
  });
  pageCount = computed(() => Math.max(1,Math.ceil(this.filteredPatientRows().length / this.pageSize())));
  pageTestRows = computed(() => {
    const start = (this.testPage() - 1) * this.pageSize();
    return this.filteredTestRows().slice(start,start + this.pageSize());
  });
  testPageCount = computed(() => Math.max(1,Math.ceil(this.filteredTestRows().length / this.pageSize())));
  filteredPatientCount = computed(() => this.filteredPatientRows().length);
  filteredVisitCount = computed(() => this.filteredVisits().length);
  filteredTestCount = computed(() => this.filteredVisits().reduce((sum,item) => sum + item.visit.tests.length,0));
  completedCount = computed(() => this.filteredVisits().filter(item => item.visit.resultStatus === 'Completed').length);
  completionRate = computed(() => this.filteredVisitCount() ? Math.round(this.completedCount() / this.filteredVisitCount() * 100) : 0);
  totalTests = computed(() => this.selectedPatient()?.visits.reduce((sum,visit) => sum + visit.tests.length,0) ?? 0);
  patientReportSearch = signal('');
  patientReportDateFilter = signal('all');
  patientReportStatusFilter = signal('all');
  patientReportSort = signal('latest');
  patientReportRows = computed(() => (this.selectedPatient()?.visits ?? []).flatMap(visit =>
    visit.reports.map((report, index) => ({
      key: report.reportId || visit.invoiceId + '-' + report.name + '-' + index,
      name: report.name,
      reportId: report.reportId || visit.reportId,
      status: report.status,
      visit,
    })),
  ));
  patientGeneratedReportCount = computed(() => this.patientReportRows().filter(row => row.status !== 'Pending').length);
  patientPendingReportCount = computed(() => this.patientReportRows().filter(row => row.status === 'Pending').length);
  filteredPatientReportRows = computed(() => {
    const query = this.patientReportSearch().trim().toLowerCase();
    const status = this.patientReportStatusFilter();
    const dateFilter = this.patientReportDateFilter();
    const cutoff = new Date();
    if (dateFilter === '7days') cutoff.setDate(cutoff.getDate() - 7);
    if (dateFilter === '30days') cutoff.setDate(cutoff.getDate() - 30);
    const rows = this.patientReportRows().filter(row => {
      const matchesQuery = !query || [row.name, row.reportId ?? '', row.visit.orderId, ...row.visit.tests]
        .some(value => value.toLowerCase().includes(query));
      const matchesStatus = status === 'all' || row.status === status;
      const reportDate = new Date(row.visit.dateValue + 'T00:00:00');
      const matchesDate = dateFilter === 'all' || (!Number.isNaN(reportDate.getTime()) && reportDate >= new Date(cutoff.getFullYear(), cutoff.getMonth(), cutoff.getDate()));
      return matchesQuery && matchesStatus && matchesDate;
    });
    return rows.sort((a, b) => this.patientReportSort() === 'latest'
      ? b.visit.dateValue.localeCompare(a.visit.dateValue)
      : a.visit.dateValue.localeCompare(b.visit.dateValue));
  });
  patientHistorySearch = signal('');
  patientHistoryStatus = signal('all');
  patientHistoryCompletedCount = computed(() => this.selectedPatient()?.visits.filter(visit => visit.resultStatus === 'Completed').length ?? 0);
  patientHistoryPendingCount = computed(() => this.selectedPatient()?.visits.filter(visit => visit.resultStatus === 'Pending').length ?? 0);
  patientHistoryTotalSpend = computed(() => this.selectedPatient()?.visits.reduce((sum, visit) => sum + visit.amount, 0) ?? 0);
  patientHistoryGroups = computed(() => {
    const query = this.patientHistorySearch().trim().toLowerCase();
    const status = this.patientHistoryStatus();
    const visits = (this.selectedPatient()?.visits ?? []).filter(visit => {
      const matchesQuery = !query || [visit.date, visit.invoiceId, visit.orderId, ...visit.tests]
        .some(value => value.toLowerCase().includes(query));
      return matchesQuery && (status === 'all' || visit.resultStatus === status);
    });
    const groups = new Map<string, { dateValue: string; date: string; visits: VisitRecord[]; totalAmount: number }>();
    for (const visit of visits) {
      const group = groups.get(visit.dateValue) ?? {
        dateValue: visit.dateValue, date: visit.date, visits: [], totalAmount: 0
      };
      group.visits.push(visit);
      group.totalAmount += visit.amount;
      groups.set(visit.dateValue, group);
    }
    return [...groups.values()].sort((a, b) => b.dateValue.localeCompare(a.dateValue));
  });
  compareEligibleVisits = computed(() => (this.selectedPatient()?.visits ?? []).filter(visit => visit.results.length > 0));
  compareVisits = computed(() => (this.selectedPatient()?.visits ?? [])
    .filter(visit => this.selectedCompareOrders().includes(visit.invoiceId))
    .sort((a,b) => a.dateValue.localeCompare(b.dateValue)));
  compareRows = computed(() => {
    const visits = this.compareVisits();
    const params = [...new Set(visits.flatMap(visit => visit.results.map(result => result.parameter)))];
    return params.map(parameter => ({
      parameter,
      values: visits.map(visit => ({
        visit,
        result: visit.results.find(result => result.parameter === parameter) ?? null
      }))
    }));
  });
  trendDisplayMode = signal<'chart' | 'table'>('chart');
  trendDateRange = signal('all');
  filteredTrendPoints = computed(() => {
    const points = this.trendPoints();
    const range = this.trendDateRange();
    if (range === 'all') return points;
    const days = range === '30days' ? 30 : range === '3months' ? 90 : 183;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    return points.filter(point => {
      const date = new Date(point.date);
      return !Number.isNaN(date.getTime()) && date >= cutoff;
    });
  });
  recentTrendPoints = computed(() => this.filteredTrendPoints().slice(-3).reverse());
  trendAxisTicks = computed(() => {
    const values = this.filteredTrendPoints().map(point => point.value);
    if (!values.length) return [];
    const min = Math.min(...values), max = Math.max(...values);
    const padding = Math.max((max - min) * 0.2, Math.abs(max || 1) * 0.05);
    const low = min - padding, high = max + padding;
    return Array.from({ length: 5 }, (_, index) => {
      const value = high - ((high - low) * index / 4);
      return { label: Number(value.toFixed(2)).toString(), y: 20 + index * 51.25 };
    });
  });
  trendPoints = computed(() => {
    const patient = this.activeView() === 'Trends & Analytics' ? this.analyticsPatient() : this.selectedPatient();
    return (patient?.visits ?? []).slice()
      .sort((a,b) => a.dateValue.localeCompare(b.dateValue))
      .map(visit => visit.results.find(result => result.parameter === this.trendParameter()) ?? null)
      .filter((result): result is NonNullable<typeof result> => !!result);
  });
  trendMin = computed(() => {
    const values = this.trendPoints().map(point => point.value);
    return values.length ? Math.min(...values) : 0;
  });
  trendMax = computed(() => {
    const values = this.trendPoints().map(point => point.value);
    return values.length ? Math.max(...values) : 1;
  });
  trendChartCoordinates = computed(() => {
    const points = this.filteredTrendPoints();
    const min = this.trendMin();
    const max = this.trendMax();
    const range = max === min ? Math.max(Math.abs(max) * 0.1, 1) : max - min;
    const padding = range * 0.2;
    const low = min - padding;
    const high = max + padding;
    const step = points.length > 1 ? 677 / (points.length - 1) : 0;
    return points.map((point, index) => ({
      x: 58 + index * step,
      y: 225 - ((point.value - low) / (high - low)) * 205,
      label: point.date,
      value: point.value,
    }));
  });
  trendPolyline = computed(() => this.trendChartCoordinates().map(point => `${point.x},${point.y}`).join(' '));

  setDateRange(value: string): void { this.dateRange.set(value); this.page.set(1); this.testPage.set(1); }
  setActiveView(value: string): void {
    this.activeView.set(value);
    // Workspace navigation must never open the patient detail modal.
    this.patientModalOpen.set(false);
    if (value !== 'Report Comparison') this.selectedPatient.set(null);
    if (value === 'Trends & Analytics' && !this.analyticsPatientId() && this.allPatients.length) {
      this.analyticsPatientId.set(this.allPatients[0].id);
      this.trendParameter.set(this.availableParametersForAnalytics()[0] ?? '');
    }
  }
  setComparisonPatientById(id: string): void {
    const patient = this.allPatients.find(candidate => candidate.id === id);
    if (patient) this.selectPatient(patient);
  }
  setAnalyticsPatient(id: string): void { this.analyticsPatientId.set(id); this.trendParameter.set(this.availableParametersForAnalytics()[0] ?? ''); }
  availableParametersForAnalytics = computed(() => [...new Set(this.analyticsPatient().visits.flatMap(v => v.results.map(r => r.parameter)))].sort());
  availableParametersForSelectedPatient = computed(() => [...new Set((this.selectedPatient()?.visits ?? []).flatMap(v => v.results.map(r => r.parameter)))].sort());
  selectPatient(patient: PatientRecord): void {
    this.selectedPatient.set(patient);
    this.patientModalOpen.set(false);
    this.activeDetailTab.set('History');
    this.selectedCompareOrders.set([]);
    this.menuPatientId.set(null);
    if (this.activeView() !== 'Trends & Analytics') {
      const parameters = [...new Set(patient.visits.flatMap(visit => visit.results.map(result => result.parameter)))].sort();
      if (!parameters.includes(this.trendParameter())) this.trendParameter.set(parameters[0] ?? '');
    }
  }
  openPatientDetails(patient: PatientRecord): void {
    this.selectPatient(patient);
    this.patientModalOpen.set(true);

    // Render the conditional modal before promoting it to the browser top layer.
    // A requestAnimationFrame can run before Angular has inserted the @if block,
    // which made the first click appear to do nothing and the second click work.
    this.changeDetectorRef.detectChanges();

    const modal = document.querySelector('.ph-patient-modal-backdrop') as (HTMLElement & { showPopover?: () => void }) | null;
    if (modal && !modal.matches(':popover-open')) {
      try {
        modal.showPopover?.();
      } catch {
        // Keep the Angular-rendered modal visible if top-layer promotion is unavailable.
      }
    }
  }
  closePatientDetails(): void {
    const modal = document.querySelector('.ph-patient-modal-backdrop') as (HTMLElement & { hidePopover?: () => void }) | null;
    if (modal?.matches(':popover-open')) modal.hidePopover?.();
    this.patientModalOpen.set(false);
    this.selectedPatient.set(null);
  }
  openPatientReport(patient: PatientRecord, visit: VisitRecord, reprint = false): void { this.selectPatient(patient); this.openReport(visit, reprint); }
  openPatientInvoice(patient: PatientRecord, visit: VisitRecord): void { this.selectPatient(patient); this.showInvoice(visit); }
  toggleActionMenu(patientId: string, event: MouseEvent): void {
    event.stopPropagation();
    if (this.menuPatientId() === patientId) {
      this.closeActionMenu();
      return;
    }

    const trigger = event.currentTarget as HTMLElement;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 240;
    const menuHeight = 236;
    const gap = 8;
    const belowTop = rect.bottom + gap;
    const aboveTop = rect.top - menuHeight - gap;
    const top = belowTop + menuHeight <= window.innerHeight - 12
      ? belowTop
      : Math.max(12, aboveTop);
    const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(12, rect.right - menuWidth));

    this.menuPosition.set({ top, left });
    this.menuPatientId.set(patientId);

    // Promote the menu to the browser top layer so the table's scroll viewport
    // cannot clip it. Force the @if block to render before calling showPopover.
    this.changeDetectorRef.detectChanges();
    const menu = document.querySelector('.ph-action-menu') as (HTMLElement & { showPopover?: () => void }) | null;
    if (menu && !menu.matches(':popover-open')) {
      try {
        menu.showPopover?.();
      } catch {
        // The fixed-position fallback remains usable in browsers without popover support.
      }
    }
  }

  @HostListener('document:click', ['$event'])
  closeActionMenu(event?: MouseEvent): void {
    const target = event?.target;
    if (target instanceof Element && target.closest('.ph-row-actions, .ph-action-menu')) return;
    this.menuPatientId.set(null);
  }
  @HostListener('document:scroll') closeActionMenuOnScroll(): void { this.menuPatientId.set(null); }
  @HostListener('document:keydown.escape') closeActionMenuOnEscape(): void { this.menuPatientId.set(null); this.closeReportViewer(); this.closeInvoice(); this.closePatientDetails(); }
  resetPagination(): void { this.page.set(1); this.testPage.set(1); }
  setSearch(value: string): void { this.searchQ.set(value); this.page.set(1); this.testPage.set(1); }
  setPageSize(value: number): void { this.pageSize.set(value); this.page.set(1); this.testPage.set(1); }
  setTestPage(page: number): void { this.testPage.set(Math.min(Math.max(1,page),this.testPageCount())); }
  resetFilters(): void {
    this.searchQ.set(''); this.dateRange.set('3months'); this.testFilter.set('all'); this.resultFilter.set('all');
    this.paymentFilter.set('all'); this.genderFilter.set('all'); this.doctorFilter.set('all');
    this.fromDate.set(''); this.toDate.set(''); this.page.set(1); this.testPage.set(1);
  }
  toggleCompare(orderId: string, checked: boolean): void {
    this.selectedCompareOrders.update(ids => checked ? (ids.length < 3 ? [...ids,orderId] : ids) : ids.filter(id => id !== orderId));
  }
  selectedReport = signal<ReportDto | null>(null);
  reportViewerOpen = signal(false);
  reportViewerLoading = signal(false);
  reportViewerError = signal('');
  selectedReportVisit = signal<VisitRecord | null>(null);
  reportZoom = signal(100);
  reportDetail = computed<ReportDetail | null>(() => {
    const report = this.selectedReport();
    return report ? this.reportsFacade.getReportDetail(report.id, report) : null;
  });
  reportInterpretationRows = computed(() =>
    (this.reportDetail()?.rows ?? []).filter(row => row.flag !== 'normal' && row.flag !== 'unavailable')
  );
  reportReleaseEligible = computed(() => {
    const report = this.selectedReport();
    return !!report && (report.invoiceTotalPaise ?? 0) > 0 &&
      (report.invoiceBalancePaise ?? 0) <= 0 &&
      (report.invoicePaidPaise ?? 0) >= (report.invoiceTotalPaise ?? 0);
  });
  openReport(visit: VisitRecord, reprint = false): void {
    if (!visit.reportId) { this.notice.set('No report is available for this order.'); return; }
    this.selectedReportVisit.set(visit);
    this.reportViewerOpen.set(true);
    window.setTimeout(() => this.showReportPopover(), 0);
    this.loadReportById(visit.reportId, reprint);
  }
  relatedReportIndex(): number {
    const reportId = this.selectedReport()?.id;
    return this.selectedReportVisit()?.reports.findIndex(item => item.reportId === reportId) ?? -1;
  }
  navigateRelatedReport(direction: -1 | 1): void {
    const reports = this.selectedReportVisit()?.reports ?? [];
    const next = reports[this.relatedReportIndex() + direction];
    if (next?.reportId) this.openRelatedReport(next.reportId);
  }
  openRelatedReport(reportId: string): void { this.loadReportById(reportId); }
  private loadReportById(reportId: string, reprint = false): void {
    this.reportViewerLoading.set(true);
    this.reportViewerError.set('');
    this.selectedReport.set(null);
    this.reportsApi.get(reportId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        this.selectedReport.set(response.data);
        this.reportViewerLoading.set(false);
        if (reprint && this.isReportReleased(response.data)) window.setTimeout(() => this.printReportViewer(), 150);
      },
      error: () => {
        this.reportViewerLoading.set(false);
        this.reportViewerError.set('Unable to load this report. Please try again.');
      },
    });
  }
  changeReportZoom(delta: number): void { this.reportZoom.update(value => Math.min(150, Math.max(60, value + delta))); }
  toggleReportFullscreen(): void {
    const viewer = document.querySelector('.ph-report-viewer') as HTMLElement & { requestFullscreen?: () => Promise<void> };
    if (viewer?.requestFullscreen) void viewer.requestFullscreen().catch(() => this.reportViewerError.set('Fullscreen is not available in this browser.'));
  }
  private showReportPopover(): void {
    const viewer = document.getElementById('ph-report-popover') as HTMLElement & { showPopover?: () => void };
    if (viewer && !viewer.matches(':popover-open')) viewer.showPopover?.();
  }
  closeReportViewer(): void {
    const viewer = document.getElementById('ph-report-popover') as HTMLElement & { hidePopover?: () => void };
    if (viewer?.matches(':popover-open')) viewer.hidePopover?.();
    this.reportViewerOpen.set(false);
    this.selectedReport.set(null);
    this.selectedReportVisit.set(null);
    this.reportViewerError.set('');
    this.reportZoom.set(100);
  }
  private isReportReleased(report: ReportDto): boolean {
    return (report.invoiceTotalPaise ?? 0) > 0 &&
      (report.invoiceBalancePaise ?? 0) <= 0 &&
      (report.invoicePaidPaise ?? 0) >= (report.invoiceTotalPaise ?? 0);
  }
  printReportViewer(): void {
    if (!this.reportReleaseEligible()) {
      this.notice.set('Report printing is locked until the invoice is fully settled.');
      return;
    }
    window.print();
  }
  downloadReport(): void {
    const report = this.selectedReport();
    if (!report || !this.reportReleaseEligible()) {
      this.notice.set('Report download is locked until the invoice is fully settled.');
      return;
    }
    this.reportsApi.content(report.id, report.version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = (report.reportNumber || report.id) + '.pdf';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: () => this.reportViewerError.set('Unable to download the archived report. Please try again.'),
    });
  }
  startNewOrder(patient: PatientRecord): void {
    this.router.navigate(['/dashboard/registration'], { queryParams: { search: patient.id } });
  }
  selectedInvoice = signal<HistoryInvoiceRecord | null>(null);
  selectedInvoiceVisit = signal<VisitRecord | null>(null);
  showInvoice(visit: VisitRecord): void {
    const invoice = visit.invoiceRecord;
    if (!invoice) { this.notice.set('No invoice has been generated for this order yet.'); return; }
    this.selectedInvoice.set(invoice);
    this.selectedInvoiceVisit.set(visit);
    window.setTimeout(() => this.showInvoicePopover(), 0);
  }
  private showInvoicePopover(): void {
    const viewer = document.getElementById('ph-invoice-popover') as HTMLElement & { showPopover?: () => void };
    if (viewer && !viewer.matches(':popover-open')) viewer.showPopover?.();
  }
  closeInvoice(): void {
    const viewer = document.getElementById('ph-invoice-popover') as HTMLElement & { hidePopover?: () => void };
    if (viewer?.matches(':popover-open')) viewer.hidePopover?.();
    this.selectedInvoice.set(null);
    this.selectedInvoiceVisit.set(null);
  }
  printInvoice(): void { if (this.selectedInvoice()) window.print(); }
  setPage(page: number): void { this.page.set(Math.min(Math.max(1,page),this.pageCount())); }
  exportCsv(): void {
    const rows = [['Patient','UHID','Mobile','Gender','Referring doctor','Visit date','Invoice ID','Order ID','Test','Result status','Payment status','Amount'],
      ...this.filteredTestRows().map(({patient,visit,test}) => [
        patient.name, patient.id, patient.mobile, patient.sex, visit.refDoctor, visit.date,
        visit.invoiceId, visit.orderId, test, visit.resultStatus, visit.paymentStatus, String(visit.amount)
      ])];
    const csv = rows.map(row => row.map(value => '"' + String(value ?? '').replace(/"/g,'""') + '"').join(',')).join('\r\n');
    const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'patient-history.csv'; document.body.appendChild(anchor);
    anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
