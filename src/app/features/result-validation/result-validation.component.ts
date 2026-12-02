import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MockResultRecord, MockLabSample, MockVisit, MockLabOrder } from '../../features/workflow/data-access/lab-workflow.facade';
import { ResultValidationFacade } from '../results/data-access/result-validation.facade';
import { SampleTrackingFacade } from '../specimens/data-access/sample-tracking.facade';
import { UserSessionService } from '../../core/services/user-session.service';

type ValidationTab = 'pending' | 'validated' | 'returned';
interface ValidationItem {
  result: MockResultRecord;
  sample: MockLabSample;
  patient: MockVisit | undefined;
  order: MockLabOrder | undefined;
}

@Component({
  selector: 'app-result-validation',
  standalone: true,
  imports: [RouterLink, DatePipe, UpperCasePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './result-validation.component.html',
  styleUrl: './result-validation.component.css'
})
export class ResultValidationComponent {
  private readonly data = inject(ResultValidationFacade);
  private readonly sampleTracking = inject(SampleTrackingFacade);
  private readonly session = inject(UserSessionService);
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
  readonly reportsReadyCount = computed(() => this.validatedItems().filter(item => !this.data.reports().some(report => report.sampleId === item.sample.id)).length);

  readonly visibleItems = computed(() => {
    const source = this.activeTab() === 'pending' ? this.pendingItems()
      : this.activeTab() === 'validated' ? this.validatedItems() : this.returnedItems();
    const term = this.searchTerm().trim().toLowerCase();
    return source.filter(item => {
      const matchesPriority = this.priorityFilter() === 'all' || item.sample.priority === this.priorityFilter();
      const matchesSearch = !term || [
        item.sample.patientName, item.sample.patientId, item.sample.id, item.sample.orderId,
        ...item.sample.testIds, ...Object.values(item.result.parameterLabels ?? {})
      ].join(' ').toLowerCase().includes(term);
      return matchesPriority && matchesSearch;
    });
  });

  readonly selectedItem = computed(() => this.items().find(item => item.sample.id === this.selectedSampleId()) ?? null);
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
    if (!this.canValidate()) {
      this.showNotice('You do not have permission to validate results. Ask an authorized Pathologist.', 'error');
      return;
    }
    const item = this.selectedItem();
    if (!item) return;

    // Approval is the clinical decision. Persist it first and never roll it
    // back just because the downstream report-generation step fails.
    try {
      this.data.approve(item.sample.id, this.currentReviewer() || 'Authorized reviewer', this.reviewNote().trim());
      this.sampleTracking.updateStatus(item.sample.id, 'ready');
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : 'Unable to approve results.', 'error');
      return;
    }

    this.closeReview();

    // Generate the report immediately after successful validation. The
    // repository operation is idempotent, so retries cannot create duplicates.
    try {
      const report = this.data.generateReport(item.sample.id);
      this.showNotice(`Results validated and report ${report.id} generated successfully.`, 'success');
    } catch (error) {
      this.showNotice(
        error instanceof Error
          ? `Results were validated, but report generation failed: ${error.message} Use Generate report in the Validated queue to retry.`
          : 'Results were validated, but report generation failed. Use Generate report in the Validated queue to retry.',
        'error'
      );
    }
  }

  reject(): void {
    if (!this.canValidate()) {
      this.showNotice('You do not have permission to return results for correction. Ask an authorized Pathologist.', 'error');
      return;
    }
    const item = this.selectedItem();
    const note = this.reviewNote().trim();
    if (!item) return;
    if (!note) {
      this.returnNoteError.set('Add a correction note to explain what needs to be fixed.');
      document.getElementById('return-note')?.focus();
      return;
    }
    try {
      this.data.returnForCorrection(item.sample.id, this.currentReviewer() || 'Authorized reviewer', note);
      // The sample was already marked ready before result entry. Keep that
      // specimen state intact; changing it through the collection workflow
      // would incorrectly restart or reject the specimen lifecycle.
      this.showNotice('Results returned to Result Entry for correction.', 'success');
      this.closeReview();
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : 'Unable to return results.', 'error');
    }
  }

  generateReport(sampleId: string): void {
    if (!this.canGenerateReport()) {
      this.showNotice('You do not have permission to generate reports.', 'error');
      return;
    }
    try {
      const report = this.data.generateReport(sampleId);
      this.showNotice(`Report ${report.id} generated successfully.`, 'success');
    } catch (error) {
      this.showNotice(error instanceof Error ? error.message : 'Unable to generate report.', 'error');
    }
  }

  hasReport(sampleId: string): boolean {
    return this.data.reports().some(report => report.sampleId === sampleId);
  }

  testNames(sample: MockLabSample): string {
    return sample.testIds.join(', ');
  }

  formatParameter(key: string): string {
    return key.split('.').map(part => part.replace(/[-_]/g, ' ').replace(/\b\w/g, char => char.toUpperCase())).join(' · ');
  }

  private showNotice(message: string, type: 'success' | 'error'): void {
    this.notice.set(message);
    this.noticeType.set(type);
  }
}
