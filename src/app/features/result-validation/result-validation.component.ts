import { ChangeDetectionStrategy, Component, computed, inject, signal, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ValidationResultRecord, ValidationSample, ValidationVisit, ValidationOrder } from '../results/data-access/result-validation.models';
import { ResultValidationFacade } from '../results/data-access/result-validation.facade';
import { UserSessionService } from '../../core/services/user-session.service';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';

type ValidationTab = 'pending' | 'validated' | 'returned';
interface ValidationItem {
  result: ValidationResultRecord;
  sample: ValidationSample;
  patient: ValidationVisit | undefined;
  order: ValidationOrder | undefined;
}

@Component({
  selector: 'app-result-validation',
  standalone: true,
  imports: [RouterLink, DatePipe, UpperCasePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './result-validation.component.html',
  styleUrl: './result-validation.component.css'
})
export class ResultValidationComponent implements OnInit {
  private readonly data = inject(ResultValidationFacade);
  private readonly router = inject(Router);
  private readonly session = inject(UserSessionService);
  private readonly patientFlow = inject(PatientFlowFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly canValidate = computed(() => this.session.hasPermission('RESULT_VALIDATE'));
  readonly canGenerateReport = computed(() => this.session.hasPermission('REPORT_GENERATE'));
  readonly currentReviewer = computed(() => this.session.profile()?.displayName || this.session.profile()?.username || '');
  readonly activeTab = signal<ValidationTab>('pending');
  readonly searchTerm = signal('');
  readonly priorityFilter = signal('all');
  readonly selectedSampleId = signal<string | null>(null);
  readonly reviewNote = signal('');
  readonly returnNoteError = signal('');
  readonly notice = signal('');
  readonly noticeType = signal<'success' | 'error'>('success');
  readonly isReviewOpen = signal(false);
  readonly approving = signal(false);
  readonly generatingReport = signal(false);
  readonly reportGenerationFailed = signal<Set<string>>(new Set());
  readonly generatingReportSamples = signal<Set<string>>(new Set());
  readonly generatedReport = signal<{ id: string; reportNumber?: string; patientName: string; testOrder: string; sampleId: string } | null>(null);

  readonly items = computed<ValidationItem[]>(() => {
    const visits = this.data.visits();
    const orders = this.data.orders();
    return this.data.results()
      .filter(result => result.status !== 'draft')
      .map(result => {
        const sample = this.data.samples().find(item => item.id === result.sampleId);
        if (!sample) return null;
        return {
          result,
          sample,
          patient: visits.find(visit => visit.id === sample.visitId),
          order: orders.find(order => order.id === sample.orderId)
        };
      })
      .filter((item): item is ValidationItem => item !== null)
      .sort((a, b) => {
        const priority = (value: string) => value === 'stat' ? 0 : value === 'urgent' ? 1 : 2;
        return priority(a.sample.priority) - priority(b.sample.priority)
          || b.result.updatedAt.localeCompare(a.result.updatedAt);
      });
  });

  readonly pendingItems = computed(() => this.items().filter(item => item.result.status === 'awaiting-validation'));
  readonly validatedItems = computed(() => this.items().filter(item => item.result.status === 'validated'));
  readonly returnedItems = computed(() => this.items().filter(item => item.result.status === 'rejected'));
  readonly pendingCount = computed(() => this.pendingItems().length);
  readonly urgentCount = computed(() => this.pendingItems().filter(item => item.sample.priority !== 'routine').length);
  readonly validatedCount = computed(() => this.validatedItems().length);
  readonly reportsReadyCount = computed(() => this.validatedItems().filter(item => !this.hasReport(item.sample.id)).length);

  readonly visibleItems = computed(() => {
    const source = this.activeTab() === 'pending' ? this.pendingItems()
      : this.activeTab() === 'validated' ? this.validatedItems() : this.returnedItems();
    const term = this.searchTerm().trim().toLowerCase();
    return source.filter(item => {
      const matchesPriority = this.priorityFilter() === 'all' || item.sample.priority === this.priorityFilter();
      const matchesSearch = !term || [
        item.sample.patientName, item.sample.patientCode, item.sample.accessionNumber ?? '', item.sample.orderCode ?? '',
        ...item.sample.testIds, ...Object.values(item.result.parameterLabels ?? {})
      ].join(' ').toLowerCase().includes(term);
      return matchesPriority && matchesSearch;
    });
  });

  readonly selectedItem = computed(() => this.items().find(item => item.sample.id === this.selectedSampleId()) ?? null);
  ngOnInit(): void {
    // The validation facade is shared across routes. Always reload from the API
    // when entering this page so a just-submitted result is not hidden by stale
    // data left from an earlier visit.
    this.data.refresh().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: error => this.showNotice(
        error instanceof Error ? error.message : 'Unable to refresh the validation queue. Please retry.',
        'error',
      ),
    });
  }

  readonly resultRows = computed(() => {
    const result = this.selectedItem()?.result;
    if (!result) return [];
    return Object.entries(result.values).map(([key, value]) => ({
      key,
      label: result.parameterLabels?.[key] || this.formatParameter(key),
      value: value || '—'
    }));
  });

  setTab(tab: ValidationTab): void {
    this.activeTab.set(tab);
    this.selectedSampleId.set(null);
    this.isReviewOpen.set(false);
  }

  openReview(item: ValidationItem): void {
    this.selectedSampleId.set(item.sample.id);
    this.reviewNote.set(item.result.reviewNote ?? '');
    this.returnNoteError.set('');
    this.notice.set('');
    this.isReviewOpen.set(true);
  }

  closeReview(): void {
    if (this.approving() || this.generatingReport()) return;
    this.isReviewOpen.set(false);
    this.selectedSampleId.set(null);
    this.reviewNote.set('');
    this.returnNoteError.set('');
  }

  setReviewNote(value: string): void {
    this.reviewNote.set(value);
    if (value.trim()) this.returnNoteError.set('');
  }

  approve(): void {
    if (!this.canValidate() || this.approving() || this.generatingReport()) {
      if (!this.canValidate()) this.showNotice('You do not have permission to validate results. Ask an authorized Pathologist.', 'error');
      return;
    }
    const item = this.selectedItem();
    if (!item) return;
    this.approving.set(true);
    this.data.approve(item.sample.id, this.currentReviewer() || 'Authorized reviewer', this.reviewNote().trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // Switch states without a render frame in which neither spinner is visible.
          this.generatingReport.set(true);
          this.approving.set(false);
          this.data.generateReport(item.sample.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: report => {
              this.generatingReport.set(false);
              this.reportGenerationFailed.update(ids => { const next = new Set(ids); next.delete(item.sample.id); return next; });
              this.closeReview();
              this.generatedReport.set({ id: report.id, reportNumber: report.reportNumber, patientName: item.sample.patientName, testOrder: this.testNames(item.sample), sampleId: item.sample.accessionNumber || 'Sample ID unavailable' });
              this.showNotice(`Results validated and report ${report.reportNumber || report.id} generated successfully.`, 'success');
            },
            error: error => {
              this.generatingReport.set(false);
              this.reportGenerationFailed.update(ids => new Set(ids).add(item.sample.id));
              this.closeReview();
              this.showNotice(error instanceof Error
                ? `Results were validated, but report generation failed: ${error.message} You can retry from the Validated queue.`
                : 'Results were validated, but report generation failed. You can retry from the Validated queue.', 'error');
            },
          });
        },
        error: error => {
          this.approving.set(false);
          this.showNotice(error instanceof Error ? error.message : 'Unable to approve results.', 'error');
        },
      });
  }

  reject(): void {
    if (!this.canValidate()) { this.showNotice('You do not have permission to return results for correction. Ask an authorized Pathologist.', 'error'); return; }
    const item = this.selectedItem();
    const note = this.reviewNote().trim();
    if (!item) return;
    if (!note) {
      this.returnNoteError.set('Add a correction note to explain what needs to be fixed.');
      document.getElementById('return-note')?.focus();
      return;
    }
    this.data.returnForCorrection(item.sample.id, this.currentReviewer() || 'Authorized reviewer', note)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => { this.showNotice('Results returned to Result Entry for correction.', 'success'); this.closeReview(); },
        error: error => this.showNotice(error instanceof Error ? error.message : 'Unable to return results.', 'error'),
      });
  }

  generateReport(sampleId: string): void {
    if (this.generatingReportSamples().has(sampleId)) return;
    if (!this.canGenerateReport()) { this.showNotice('You do not have permission to generate reports.', 'error'); return; }
    this.generatingReportSamples.update(ids => new Set(ids).add(sampleId));
    this.data.generateReport(sampleId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: report => {
        this.generatingReportSamples.update(ids => { const next = new Set(ids); next.delete(sampleId); return next; });
        this.reportGenerationFailed.update(ids => { const next = new Set(ids); next.delete(sampleId); return next; });
        this.showNotice(`Report ${report.reportNumber || report.id} generated successfully.`, 'success');
      },
      error: error => {
        this.generatingReportSamples.update(ids => { const next = new Set(ids); next.delete(sampleId); return next; });
        this.reportGenerationFailed.update(ids => new Set(ids).add(sampleId));
        this.showNotice(error instanceof Error ? error.message : 'Unable to generate report.', 'error');
      },
    });
  }

  stayOnValidation(): void { this.generatedReport.set(null); }

  goToGeneratedReport(): void {
    const report = this.generatedReport();
    if (!report) return;
    this.generatedReport.set(null);
    void this.router.navigate(['/dashboard/reports'], { state: { reportId: report.id } });
  }

  hasReport(sampleId: string): boolean {
    const result = this.data.results().find(item => item.sampleId === sampleId);
    return this.data.reports().some(report => report.sampleId === sampleId || (!!result && report.resultId === result.id));
  }

  testNames(sample: ValidationSample): string {
    const names = sample.testIds.map(id => this.patientFlow.allTests.find(test => test.id === id)?.name ?? id);
    return names.join(', ') || 'Test details unavailable';
  }

  formatParameter(key: string): string {
    return key.split('.').map(part => part.replace(/[-_]/g, ' ').replace(/\b\w/g, char => char.toUpperCase())).join(' · ');
  }

  private showNotice(message: string, type: 'success' | 'error'): void {
    this.notice.set(message);
    this.noticeType.set(type);
  }
}
