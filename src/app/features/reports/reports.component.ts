import { Component, signal, computed, ChangeDetectionStrategy, inject, OnInit, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReportsFacade } from './data-access/reports.facade';
import type { ReportRow } from './data-access/reports.facade';
import type { ReportDto } from './data-access/reports-api.service';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { PdfPreferencesService } from '../../core/services/pdf-preferences.service';

const PAGE_SIZE_OPTIONS = [5, 6, 7, 10] as const;
type ReportStatusFilter = 'all' | 'pending' | 'generated' | 'dispatched';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.css',
})
export class ReportsComponent implements OnInit {
  private readonly reportsData = inject(ReportsFacade);
  private readonly pdfPreferences = inject(PdfPreferencesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly customPdfSettings = this.pdfPreferences.customSettingsEnabled;
  reports = this.reportsData.reports;
  selected = signal<ReportRow | null>(null);
  dispatchChannel = signal<'portal' | 'email' | 'sms' | 'print'>('print');
  dispatchRecipientRef = signal('');
  dispatchError = signal('');
  selectedVersion = signal<number | null>(null);
  versionSnapshot = signal<ReportDto | null>(null);
  versionLoading = signal(false);
  showCorrectionDialog = signal(false);
  correctionReason = signal('');
  mobileView = signal<'list' | 'preview'>('list');
  previewExpanded = signal(false);
  testListExpanded = signal(false);
  showDispatchConfirm = signal(false);
  showPdfPreview = signal(false);
  pdfZoom = signal(100);
  pdfPaperSize = signal<'A4' | 'A3' | 'Letter' | 'Legal'>('A4');
  pdfOrientation = signal<'portrait' | 'landscape'>('portrait');
  pdfMargins = signal<'default' | 'narrow' | 'moderate' | 'wide'>('default');
  query = signal('');
  statusFilter = signal<ReportStatusFilter>('all');
  page = signal(1);
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  ngOnInit(): void {
    this.reportsData.refresh().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.selectFirstVisible();
        const state = window.history.state as { reportId?: string; printAfterOpen?: boolean };
        if (state?.reportId) {
          const target = this.reports().find(report => report.id === state.reportId);
          if (target) {
            this.selectReport(target);
            if (state.printAfterOpen) this.printReport();
          }
          window.history.replaceState({}, document.title);
        }
      },
      error: error => { this.dispatchError.set(error instanceof Error ? error.message : 'Unable to load reports from the local report register.'); },
    });
  }
  pageSize = signal<number>(7);
  reportVersions = computed(() => Array.from({ length: this.selected()?.version ?? 1 }, (_, index) => index + 1));

  selectedDetail = computed(() => {
    const id = this.selected()?.id;
    return id ? this.reportsData.getReportDetail(id, this.versionSnapshot() ?? undefined) : null;
  });
  selectedTestNames = computed(() => this.selectedDetail()?.testNames ?? []);
  hiddenTestCount = computed(() => Math.max(0, this.selectedTestNames().length - 3));

  filteredReports = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    return this.reports().filter(r =>
      (status === 'all' || r.status === status) &&
      (!q || [r.patientName, r.patientCode, r.test, r.id].some(value => value.toLowerCase().includes(q)))
    );
  });

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredReports().length / this.pageSize())));
  totalPagesArray = computed(() => Array.from({ length: this.totalPages() }, (_, i) => i + 1));
  currentPage = computed(() => Math.min(this.page(), this.totalPages()));
  pagedReports = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.filteredReports().slice(start, start + this.pageSize());
  });
  rangeStart = computed(() => this.filteredReports().length === 0 ? 0 : (this.currentPage() - 1) * this.pageSize() + 1);
  rangeEnd = computed(() => Math.min(this.currentPage() * this.pageSize(), this.filteredReports().length));
  listCountLabel = computed(() => {
    const count = this.filteredReports().length;
    const filter = this.statusFilter();
    if (filter === 'pending') return `${count} pending`;
    if (filter === 'generated') return `${count} generated`;
    if (filter === 'dispatched') return `${count} dispatched`;
    return `${count} reports`;
  });

  setQuery(q: string): void {
    this.query.set(q);
    this.page.set(1);
    this.selectFirstVisible();
  }

  setStatusFilter(status: ReportStatusFilter): void {
    this.statusFilter.set(status);
    this.page.set(1);
    this.selectFirstVisible();
  }

  setPageSize(size: number): void {
    if (!PAGE_SIZE_OPTIONS.includes(size as typeof PAGE_SIZE_OPTIONS[number])) return;
    this.pageSize.set(size);
    this.page.set(1);
    this.selectFirstVisible();
  }

  togglePreviewExpanded(): void {
    this.previewExpanded.update(expanded => !expanded);
  }

  toggleTestList(): void {
    this.testListExpanded.update(expanded => !expanded);
  }

  selectReport(report: ReportRow): void {
    this.selected.set(report);
    this.selectedVersion.set(report.version);
    this.versionSnapshot.set(null);
    this.previewExpanded.set(false);
    this.testListExpanded.set(false);
    this.mobileView.set('preview');
  }

  showReportList(): void {
    this.mobileView.set('list');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  selectVersion(version: number): void {
    const report = this.selected();
    if (!report || version < 1 || version > report.version) return;
    this.versionLoading.set(true);
    this.reportsData.getVersion(report.id, version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: snapshot => { this.selectedVersion.set(version); this.versionSnapshot.set(snapshot); this.versionLoading.set(false); },
      error: error => { this.versionLoading.set(false); this.dispatchError.set(error instanceof Error ? error.message : 'Unable to load the selected report version.'); },
    });
  }

  openCorrection(): void {
    if (!this.selected() || this.selected()?.status === 'pending') return;
    this.correctionReason.set('');
    this.dispatchError.set('');
    this.showCorrectionDialog.set(true);
  }
  cancelCorrection(): void { this.showCorrectionDialog.set(false); }

  confirmCorrection(): void {
    const report = this.selected();
    const reason = this.correctionReason().trim();
    if (!report || !reason) { this.dispatchError.set('Enter a reason for correcting this report.'); return; }
    this.reportsData.correct(report.id, reason).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: corrected => {
        this.showCorrectionDialog.set(false);
        this.selected.set(this.reports().find(item => item.id === corrected.id) ?? report);
        this.selectedVersion.set(corrected.version);
        this.versionSnapshot.set(corrected);
        this.dispatchError.set('');
      },
      error: error => this.dispatchError.set(error instanceof Error ? error.message : 'Unable to create the corrected report revision.'),
    });
  }
  markAsDispatched(): void {
    const report = this.selected();
    if (!report || report.status === 'dispatched') return;
    this.dispatchError.set('');
    this.dispatchRecipientRef.set('');
    this.dispatchChannel.set('print');
    this.showDispatchConfirm.set(true);
  }

  cancelDispatch(): void {
    this.showDispatchConfirm.set(false);
  }

  confirmDispatch(): void {
    const report = this.selected();
    if (!report || report.status === 'dispatched') {
      this.showDispatchConfirm.set(false);
      return;
    }

    if ((this.dispatchChannel() === 'email' || this.dispatchChannel() === 'sms') && !this.dispatchRecipientRef().trim()) {
      this.dispatchError.set('Enter a recipient reference before recording email or SMS dispatch.');
      return;
    }
    this.reportsData.markAsDispatched(report.id, report.version, this.dispatchChannel(), this.dispatchRecipientRef().trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.showDispatchConfirm.set(false);
          const updated = this.reports().find(item => item.id === report.id) ?? null;
          if (this.statusFilter() === 'pending') this.selectFirstVisible();
          else this.selected.set(updated);
        },
        error: error => this.dispatchError.set(error instanceof Error ? error.message : 'Unable to record report dispatch.'),
      });
  }

  private selectFirstVisible(): void {
    const first = this.pagedReports()[0] ?? null;
    this.selected.set(first);
    this.selectedVersion.set(first?.version ?? null);
    this.versionSnapshot.set(null);
    this.previewExpanded.set(false);
    this.testListExpanded.set(false);
  }

  goToPage(p: number): void {
    this.page.set(Math.min(Math.max(1, p), this.totalPages()));
    const first = this.pagedReports()[0];
    if (first) {
      this.selected.set(first);
      this.selectedVersion.set(first.version);
      this.versionSnapshot.set(null);
      this.testListExpanded.set(false);
    }
  }

  prevPage(): void { this.goToPage(this.currentPage() - 1); }
  nextPage(): void { this.goToPage(this.currentPage() + 1); }

  initials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  }

  downloadPdf(): void {
    const report = this.selected();
    if (!report) return;
    this.reportsData.content(report.id, this.selectedVersion() ?? report.version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${report.id}-v${this.selectedVersion() ?? report.version}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
      error: error => this.dispatchError.set(error instanceof Error ? error.message : 'Unable to download the archived PDF report.'),
    });
  }

  closePdfPreview(): void {
    this.showPdfPreview.set(false);
  }

  changePdfZoom(delta: number): void {
    this.pdfZoom.update(value => Math.min(180, Math.max(60, value + delta)));
  }

  fitPdfPage(): void { this.pdfZoom.set(100); }

  setPdfPaperSize(value: string): void {
    if (['A4', 'A3', 'Letter', 'Legal'].includes(value)) {
      this.pdfPaperSize.set(value as 'A4' | 'A3' | 'Letter' | 'Legal');
    }
  }

  setPdfOrientation(value: string): void {
    if (value === 'portrait' || value === 'landscape') this.pdfOrientation.set(value);
  }

  setPdfMargins(value: string): void {
    if (['default', 'narrow', 'moderate', 'wide'].includes(value)) {
      this.pdfMargins.set(value as 'default' | 'narrow' | 'moderate' | 'wide');
    }
  }

  pdfPageWidth(): string {
    return `${this.pdfPageDimensions()[0]}px`;
  }

  pdfPageHeight(): string {
    return `${this.pdfPageDimensions()[1]}px`;
  }

  pdfPageFrameWidth(): string {
    const [width] = this.pdfPageDimensions();
    return `calc(${width}px * var(--pdf-fit-scale) * var(--pdf-zoom))`;
  }

  pdfPageFitScale(): string {
    const [width, height] = this.pdfPageDimensions();
    return `min(1, calc(100cqh / ${height}px), calc(100cqw / ${width}px))`;
  }

  private pdfPageDimensions(): [number, number] {
    const sizes: Record<string, [number, number]> = {
      A4: [794, 1123], A3: [1123, 1587], Letter: [816, 1056], Legal: [816, 1344],
    };
    const [portraitWidth, portraitHeight] = sizes[this.customPdfSettings() ? this.pdfPaperSize() : 'A4'];
    return this.customPdfSettings() && this.pdfOrientation() === 'landscape'
      ? [portraitHeight, portraitWidth]
      : [portraitWidth, portraitHeight];
  }

  pdfPageAspectRatio(): string {
    const [width, height] = this.pdfPageDimensions();
    return `${width} / ${height}`;
  }

  pdfPagePadding(): string {
    const marginMap = { default: '12mm', narrow: '6mm', moderate: '16mm', wide: '24mm' };
    return this.customPdfSettings() ? marginMap[this.pdfMargins()] : '12mm';
  }

  savePdfFromPreview(): void {
    const report = document.querySelector('.pdf-preview-paper .report-sheet') as HTMLElement | null;
    if (!report) return;

    const pageSize = this.customPdfSettings() ? this.pdfPaperSize() : 'A4';
    const orientation = this.customPdfSettings() ? this.pdfOrientation() : 'portrait';
    const marginMap = { default: '12mm', narrow: '6mm', moderate: '16mm', wide: '24mm' };
    const margin = this.customPdfSettings() ? marginMap[this.pdfMargins()] : '12mm';
    const printWindow = window.open('', '_blank');

    if (!printWindow) {
      window.alert('The PDF print window was blocked. Please allow pop-ups for this site and try again.');
      return;
    }

    const stylesheetLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map(link => link.outerHTML).join('');
    const inlineStyles = Array.from(document.querySelectorAll('style'))
      .map(style => style.outerHTML).join('');
    const rootClass = document.documentElement.className;
    const rootStyle = document.documentElement.getAttribute('style') ?? '';
    const bodyClass = document.body.className;
    const bodyStyle = document.body.getAttribute('style') ?? '';
    const reportMarkup = report.outerHTML;

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html class="${rootClass}" style="${rootStyle.replace(/"/g, '&quot;')}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Report - ${this.selected()?.id ?? 'MedPath'}</title>
  ${stylesheetLinks}
  ${inlineStyles}
  <style>
    @page { size: ${pageSize} ${orientation}; margin: ${margin}; }
    html, body { margin: 0 !important; padding: 0 !important; min-width: 0 !important; background: #fff !important; }
    body { color: #111827 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .report-sheet { width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; }
    .rpt-test-scroll, .rpt-tbl-wrap { height: auto !important; max-height: none !important; overflow: visible !important; }
    .rpt-panel, .rpt-tbl, .rpt-tbl tbody, .rpt-tbl tr { break-inside: auto; page-break-inside: auto; }
    .rpt-tbl tr { break-inside: avoid; page-break-inside: avoid; }
    button { display: none !important; }
    @media screen { body { padding: 16px !important; } }
  </style>
</head>
<body class="${bodyClass}" style="${bodyStyle.replace(/"/g, '&quot;')}">
  ${reportMarkup}
  <script>
    window.addEventListener('load', () => {
      requestAnimationFrame(() => {
        window.focus();
        window.print();
      });
    });
    window.addEventListener('afterprint', () => window.close(), { once: true });
  </script>
</body>
</html>`);
    printWindow.document.close();
  }

  printReport(): void {
    const report = this.selected();
    if (!report) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) { this.dispatchError.set('The PDF window was blocked. Allow pop-ups and try again.'); return; }
    this.reportsData.content(report.id, report.version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        printWindow.location.href = url;
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
      error: error => { printWindow.close(); this.dispatchError.set(error instanceof Error ? error.message : 'Unable to open the archived PDF report.'); },
    });
  }
}
