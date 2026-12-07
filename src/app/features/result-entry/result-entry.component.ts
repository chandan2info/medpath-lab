import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, NgClass, TitleCasePipe } from '@angular/common';
import { map, switchMap } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { SampleTrackingFacade } from '../specimens/data-access/sample-tracking.facade';
import { ResultFlag, Sample } from '../../shared/models/lis.models';
import { PatientCardComponent } from '../../shared/components/patient-card/patient-card.component';
import { ResultEntryFacade, OrderedTestDraft, ResultParameterDraft, NoteDraft, NotificationDraft, TestFilter, TestStatus, flagFromValue } from '../results/data-access/result-entry.facade';

const EMPTY_ORDERED_TEST: OrderedTestDraft = {
  id: '', code: '', name: 'Loading results', shortName: 'Loading results…',
  status: 'PENDING', parameters: [],
};
type ResultQueueState = 'READY' | 'DRAFT' | 'VALIDATION' | 'RETURNED' | 'VALIDATED' | 'REPORT_READY' | 'DISPATCHED' | 'NOT_READY';
type ResultQueueFilter = 'ALL' | 'READY_GROUP' | 'DRAFT_GROUP' | 'RETURNED_GROUP' | 'REVIEW_GROUP' | 'COMPLETED_GROUP' | 'NOT_READY_GROUP' | ResultQueueState;

@Component({
  selector: 'app-result-entry',
  standalone: true,
  imports: [RouterLink, NgClass, TitleCasePipe, DatePipe, PatientCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './result-entry.component.html',
  styleUrls: ['./result-entry.component.css', './result-entry-queue-overrides.css'],
})
export class ResultEntryComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly flow = inject(PatientFlowFacade);
  private readonly sampleSvc = inject(SampleTrackingFacade);
  private readonly resultData = inject(ResultEntryFacade);

  readonly isQueueView = computed(() => !this.sampleId());
  readonly queueSearch = signal('');
  readonly queueFilter = signal<ResultQueueFilter>('ALL');
  readonly queuePriority = signal<'ALL' | 'stat' | 'urgent' | 'routine'>('ALL');
  readonly queueTestSearch = signal('');
  readonly queueExactStatus = signal<ResultQueueState | 'ALL'>('ALL');
  readonly showQueueAdvancedFilters = signal(false);
  readonly queueSamples = computed(() => this.sampleSvc.samples());
  readonly queueRows = computed(() => {
    const query = this.queueSearch().trim().toLowerCase();
    const testQuery = this.queueTestSearch().trim().toLowerCase();
    const filter = this.queueFilter();
    const priority = this.queuePriority();
    const exactStatus = this.queueExactStatus();
    return this.queueSamples().map(sample => {
      const saved = this.resultData.getSavedRecord(sample.id);
      const state = this.queueState(sample, saved?.workflowStatus);
      return { sample, state, saved };
    }).filter(row => {
      const matchesGroup = filter === 'ALL'
        || (filter === 'READY_GROUP' && row.state === 'READY')
        || (filter === 'DRAFT_GROUP' && row.state === 'DRAFT')
        || (filter === 'RETURNED_GROUP' && row.state === 'RETURNED')
        || (filter === 'REVIEW_GROUP' && row.state === 'VALIDATION')
        || (filter === 'COMPLETED_GROUP' && (row.state === 'VALIDATED' || row.state === 'REPORT_READY' || row.state === 'DISPATCHED'))
        || (filter === 'NOT_READY_GROUP' && row.state === 'NOT_READY')
        || row.state === filter;
      const searchable = [row.sample.patientName, row.sample.patientId, row.sample.id, ...row.sample.tests].join(' ').toLowerCase();
      const matchesPriority = priority === 'ALL' || row.sample.priority === priority;
      const matchesTest = !testQuery || row.sample.tests.some(test => test.toLowerCase().includes(testQuery));
      const matchesExactStatus = exactStatus === 'ALL' || row.state === exactStatus;
      return matchesGroup && matchesPriority && matchesTest && matchesExactStatus && (!query || searchable.includes(query));
    });
  });
  readonly queueCounts = computed(() => {
    const rows = this.queueSamples().map(sample => {
      const saved = this.resultData.getSavedRecord(sample.id);
      return this.queueState(sample, saved?.workflowStatus);
    });
    return {
      all: rows.length,
      ready: rows.filter(s => s === 'READY').length,
      drafts: rows.filter(s => s === 'DRAFT').length,
      returned: rows.filter(s => s === 'RETURNED').length,
      review: rows.filter(s => s === 'VALIDATION').length,
      completed: rows.filter(s => s === 'VALIDATED' || s === 'REPORT_READY' || s === 'DISPATCHED').length,
      notReady: rows.filter(s => s === 'NOT_READY').length,
      validated: rows.filter(s => s === 'VALIDATED').length,
      reportReady: rows.filter(s => s === 'REPORT_READY').length,
      dispatched: rows.filter(s => s === 'DISPATCHED').length
    };
  });

  private queueState(sample: Sample, workflowStatus?: string): ResultQueueState {
    const saved = this.resultData.getSavedRecord(sample.id);
    if (saved?.resultStatus === 'returned') return 'RETURNED';
    if (saved?.resultStatus === 'submitted' || saved?.workflowStatus === 'SUBMITTED_FOR_VALIDATION') return 'VALIDATION';
    if (saved?.resultStatus === 'approved') return 'VALIDATED';
    if (saved?.resultStatus === 'draft' || workflowStatus === 'DRAFT') return 'DRAFT';
    return sample.status === 'ready' || sample.status === 'critical' ? 'READY' : 'NOT_READY';
  }

  private readonly sampleId = toSignal(
    this.route.paramMap.pipe(map(params => params.get('sampleId'))),
    { initialValue: this.route.snapshot.paramMap.get('sampleId') },
  );
  readonly sample = computed(() => {
    const routeSampleId = this.sampleId();
    return routeSampleId ? this.sampleSvc.getById(routeSampleId) : undefined;
  });
  readonly patient = computed(() => {
    const sample = this.sample();
    const flowPatient = this.flow.patient();
    if (!sample) return null;
    const samePatient = flowPatient?.id === sample.patientId;
    const [firstName, ...lastName] = sample.patientName.split(' ');
    return {
      firstName,
      lastName: lastName.join(' '),
      dob: sample.dob || (samePatient ? flowPatient.dob : ''),
      gender: sample.gender || (samePatient ? flowPatient.gender : ''),
      id: sample.patientId,
      mobile: sample.mobile || (samePatient ? flowPatient.mobile : ''),
      visitType: sample.visitType || (samePatient ? flowPatient.visitType : ''),
      fasting: sample.fastingStatus || (samePatient ? flowPatient.fasting : ''),
      refDoctor: sample.refDoctor || (samePatient ? flowPatient.refDoctor : ''),
    };
  });
  readonly sampleLabel = computed(() => this.sample()?.accessionNumber || this.sample()?.id || 'Active sample');
  readonly correctionNote = computed(() => {
    const sampleId = this.sampleId();
    if (!sampleId) return '';
    return this.resultData.getSavedRecord(sampleId)?.reviewNote ?? '';
  });
  readonly collectedLabel = computed(() => {
    const collectedAt = this.sample()?.collectedAt?.trim();
    if (!collectedAt) return '—';

    // Mock data currently stores a local time only (for example, "9:20 AM").
    if (/^\\d{1,2}:\\d{2}\\s?(AM|PM)$/i.test(collectedAt)) {
      return `Today, ${collectedAt.replace(/\\s+/g, ' ').toUpperCase()}`;
    }

    const collectedDate = new Date(collectedAt);
    if (Number.isNaN(collectedDate.getTime())) return collectedAt;

    const time = new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(collectedDate);
    const isToday = collectedDate.toDateString() === new Date().toDateString();
    if (isToday) return `Today, ${time}`;

    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(collectedDate);
  });
  readonly priorityLabel = computed(() => {
    const priority = this.sample()?.priority;
    if (priority === 'stat') return 'STAT';
    if (priority === 'urgent') return 'URGENT';
    if (priority === 'routine') return 'ROUTINE';
    return '—';
  });
  readonly visitTypeLabel = computed(() => this.patient()?.visitType || '—');
  readonly fastingLabel = computed(() => this.patient()?.fasting || 'Not specified');
  readonly orderedTestsLabel = computed(() => {
    // Use the same 12-test collection that drives the card count, not the
    // sample's raw test-code list (which may contain extra/legacy entries).
    const testCodes = this.tests().map(test => test.code);
    if (!testCodes.length) return '—';
    const visibleCodes = testCodes.slice(0, 5);
    const remainingCount = testCodes.length - visibleCodes.length;
    return remainingCount > 0
      ? `${visibleCodes.join(' · ')} · +${remainingCount}`
      : visibleCodes.join(' · ');
  });
  readonly patientInitials = computed(() => {
    const p = this.patient();
    return p ? (p.firstName[0] + (p.lastName[0] ?? '')).toUpperCase() : '?';
  });
  readonly patientAge = computed(() => {
    const dob = this.patient()?.dob;
    if (!dob) return '—';
    const birthDate = new Date(`${dob}T00:00:00`);
    if (Number.isNaN(birthDate.getTime())) return '—';
    const today = new Date();
    if (birthDate > today) return '—';
    let years = today.getFullYear() - birthDate.getFullYear();
    let months = today.getMonth() - birthDate.getMonth();
    let days = today.getDate() - birthDate.getDate();
    if (days < 0) { months -= 1; days += new Date(today.getFullYear(), today.getMonth(), 0).getDate(); }
    if (months < 0) { years -= 1; months += 12; }
    return `${years}y ${months}m ${days}d`;
  });
  readonly tests = signal<OrderedTestDraft[]>([]);
  readonly selectedTestId = signal('');
  readonly testSearch = signal('');
  readonly filter = signal<TestFilter>('ALL');
  readonly referenceProfiles = ['Adult Male', 'Adult Female', 'Child', 'Senior Adult'] as const;
  readonly selectedReferenceProfile = signal<string>('Adult Male');
  readonly showReferenceProfiles = signal(false);
  readonly showFilterMenu = signal(false);
  readonly leftCollapsed = signal(false);
  readonly workflowCollapsed = signal(false);
  readonly noteDraft = signal<NoteDraft | null>(null);
  readonly moreMenuId = signal<string | null>(null);
  readonly showNotificationDialog = signal(false);
  readonly showSubmissionDialog = signal(false);
  readonly notificationDraft = signal<NotificationDraft | null>(null);
  readonly notificationConfirmed = signal(false);
  readonly showCriticalDetails = signal(false);
  readonly showDemoNotice = signal(false);
  readonly demoNoticeMessage = signal('Result workflow actions are saved to the local result workbook.');
  readonly demoSavedState = signal<'idle' | 'unsaved'>('idle');
  readonly expandedRight = signal(true);

  readonly selectedTestIndex = computed(() => this.tests().findIndex(test => test.id === this.selectedTestId()));
  readonly selectedTestPosition = computed(() => Math.max(0, this.selectedTestIndex()) + 1);
  readonly isFirstTest = computed(() => this.selectedTestIndex() <= 0);
  readonly isLastTest = computed(() => this.selectedTestIndex() < 0 || this.selectedTestIndex() >= this.tests().length - 1);
  readonly selectedTest = computed(() => this.tests().find(test => test.id === this.selectedTestId()) ?? this.tests()[0] ?? EMPTY_ORDERED_TEST);
  readonly assessmentTitle = computed(() => {
    const titles: Record<string, string> = {
      CBC: 'Haematology assessment', ESR: 'Haematology assessment',
      KFT: 'Renal function assessment', LFT: 'Liver function assessment',
      HBA: 'Glycated haemoglobin assessment', GLU: 'Glucose assessment',
      LIP: 'Lipid assessment', TSH: 'Thyroid assessment', FT3: 'Thyroid assessment',
      VTD: 'Vitamin assessment', URI: 'Urinalysis assessment', UCR: 'Urine chemistry assessment',
      CRP: 'Inflammation assessment', FER: 'Iron status assessment', B12: 'Vitamin assessment'
    };
    return titles[this.selectedTest().code] ?? 'Laboratory assessment';
  });
  /**
   * Derive workflow status from entered parameter values instead of relying
   * on the initial demo status. This keeps the chips and list accurate after
   * a result is entered or cleared.
   */
  effectiveTestStatus(test: OrderedTestDraft): TestStatus {
    const entered = test.parameters.filter(parameter => parameter.value.trim() !== '').length;
    if (entered === 0) return 'PENDING';
    if (entered === test.parameters.length) return 'COMPLETED';
    return 'IN_PROGRESS';
  }

  readonly visibleTests = computed(() => {
    const q = this.testSearch().trim().toLowerCase();
    const selectedFilter = this.filter();
    return this.tests().filter(test => {
      const matchesStatus = selectedFilter === 'ALL' || this.effectiveTestStatus(test) === selectedFilter;
      const searchable = [test.name, test.shortName, test.code].join(' ').toLowerCase();
      return matchesStatus && (!q || searchable.includes(q));
    });
  });
  readonly enteredCount = computed(() => this.selectedTest().parameters.filter(p => p.value.trim() !== '').length);
  readonly totalCount = computed(() => this.selectedTest().parameters.length);
  readonly normalCount = computed(() => this.selectedTest().parameters.filter(p => p.value && p.flag === 'normal').length);
  readonly abnormalCount = computed(() => this.selectedTest().parameters.filter(p => p.value && (p.flag === 'high' || p.flag === 'low')).length);
  readonly criticalCount = computed(() => this.selectedTest().parameters.filter(p => p.value && p.flag === 'critical').length);
  readonly criticalParameters = computed(() => this.selectedTest().parameters.filter(p => p.flag === 'critical' && p.value));
  readonly hasCritical = computed(() => this.criticalParameters().length > 0);
  readonly activeParameter = computed(() => this.selectedTest().parameters.find(p => p.id === this.noteDraft()?.parameterId) ?? null);
  readonly testCount = computed(() => this.tests().length);
  readonly completedTests = computed(() => this.tests().filter(test => this.effectiveTestStatus(test) === 'COMPLETED').length);
  readonly pendingTests = computed(() => this.tests().filter(test => this.effectiveTestStatus(test) === 'PENDING').length);
  readonly inProgressTests = computed(() => this.tests().filter(test => this.effectiveTestStatus(test) === 'IN_PROGRESS').length);

  ngOnInit(): void {
    const routeSampleId=this.sampleId();
    // The queue is revisited after validation decisions. Refresh both API-backed
    // projections so returned results and specimen correction status are current.
    if(!routeSampleId) {
      this.resultData.refreshIndex().pipe(
        // Load specimens after the result cache is refreshed. The queue derives
        // its RETURNED state from both projections and must recompute against
        // the updated result status, not a stale pre-refresh cache.
        switchMap(() => this.sampleSvc.loadSamples()),
      ).subscribe({ error: () => undefined });
      return;
    }
    const sample=this.sample();
    if(!sample){this.router.navigate(['/dashboard/tracking']);return;}
    if(sample.status !== 'ready' && sample.status !== 'critical' && sample.status !== 'correction-required'){
      this.router.navigate(['/dashboard/tracking']);
      return;
    }
    this.resultData.loadForSample(sample,this.flow.allTests).subscribe({
      next:record=>{
        if(!record.tests.length){this.router.navigate(['/dashboard/tracking']);return;}
        this.tests.set(record.tests);
        this.selectedTestId.set(record.tests[0]?.id??'');
        const age=this.patientAge();
        const years=Number(age.match(/^[0-9]+/)?.[0]??0);
        const gender=(sample.gender??'male').toLowerCase();
        this.selectedReferenceProfile.set(years<18?'Child':years>=60?'Senior Adult':gender==='female'?'Adult Female':'Adult Male');
      },
      error:()=>this.router.navigate(['/dashboard/tracking']),
    });
  }

  /**
   * Keep Tab navigation inside editable result cells while entering a panel.
   * Calculated/read-only values are skipped. At either end, native Tab is
   * preserved so keyboard users can leave the table normally.
   */
  onResultInputKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const current = event.target;
    if (!(current instanceof HTMLInputElement)) return;
    const table = current.closest('.parameter-table');
    if (!(table instanceof HTMLTableElement)) return;

    const inputs = Array.from(
      table.querySelectorAll<HTMLInputElement>('.result-input:not([readonly]):not([disabled])'),
    );
    const currentIndex = inputs.indexOf(current);
    if (currentIndex < 0) return;

    const nextIndex = currentIndex + (event.shiftKey ? -1 : 1);
    if (nextIndex < 0 || nextIndex >= inputs.length) return;

    event.preventDefault();
    inputs[nextIndex].focus();
    inputs[nextIndex].select();
  }

  private persistResults(submit=false):void {
    const sampleId=this.sample()?.id;
    if(!sampleId)return;
    const existing=this.resultData.getSavedRecord(sampleId);
    const record={
      sampleId,
      resultSetId:existing?.resultSetId,
      revision:existing?.revision,
      version:existing?.version,
      resultStatus:existing?.resultStatus,
      reviewNote:existing?.reviewNote,
      tests:this.tests(),
      workflowStatus:'DRAFT' as const,
      updatedAt:new Date().toISOString(),
    };
    const request=submit?this.resultData.submitForValidation(record):this.resultData.saveDraft(record);
    request.subscribe({
      next:()=>{
        this.demoSavedState.set('idle');
        if(submit){
          this.showDemoNotice.set(false);
          this.showSubmissionDialog.set(true);
        } else {
          this.demoNoticeMessage.set('Result draft saved to the local result workbook.');
          this.showDemoNotice.set(true);
        }
      },
      error:error=>{
        this.demoSavedState.set('unsaved');
        this.demoNoticeMessage.set(error instanceof Error ? error.message : 'Unable to save results to the local result workbook. Please retry.');
        this.showDemoNotice.set(true);
      }
    });
  }
  previousTest(): void {
    const index = this.selectedTestIndex();
    if (index > 0) this.selectTest(this.tests()[index - 1].id);
  }
  nextTest(): void {
    const index = this.selectedTestIndex();
    if (index >= 0 && index < this.tests().length - 1) this.selectTest(this.tests()[index + 1].id);
  }
  selectTest(id: string): void {
    this.selectedTestId.set(id);
    this.moreMenuId.set(null);
    this.noteDraft.set(null);
  }
  setFilter(value: TestFilter): void { this.filter.set(value); this.showFilterMenu.set(false); }
  toggleFilterMenu(): void { this.showFilterMenu.update(open => !open); }
  toggleReferenceProfiles(): void { this.showReferenceProfiles.update(open => !open); }
  selectReferenceProfile(profile: string): void {
    this.selectedReferenceProfile.set(profile);
    this.showReferenceProfiles.set(false);
  }
  toggleLeftPanel(): void { this.leftCollapsed.update(value => !value); }
  toggleWorkflow(): void { this.workflowCollapsed.update(value => !value); }
  updateSearch(value: string): void { this.testSearch.set(value); }
  clearOrderedFilters(): void { this.testSearch.set(''); this.filter.set('ALL'); this.showFilterMenu.set(false); }

  queueInitials(sample: Sample): string {
    const parts = sample.patientName.trim().split(/\\s+/).filter(Boolean);
    return parts.length > 1
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : (parts[0]?.slice(0, 2) ?? '—').toUpperCase();
  }

  setQueueSearch(value: string): void {
    this.queueSearch.set(value);
  }

  setQueueFilter(value: ResultQueueFilter): void {
    this.queueFilter.set(value);
  }

  clearQueueFilters(): void {
    this.queueSearch.set('');
    this.queuePriority.set('ALL');
    this.queueTestSearch.set('');
    this.queueExactStatus.set('ALL');
    this.queueFilter.set('ALL');
    this.showQueueAdvancedFilters.set(false);
  }

  openQueueSample(sample: Sample): void {
    const saved = this.resultData.getSavedRecord(sample.id);
    const returnedForCorrection = saved?.resultStatus === 'returned';
    if (sample.status !== 'ready' && sample.status !== 'critical' && !returnedForCorrection) return;
    if (saved?.resultStatus === 'submitted' || saved?.resultStatus === 'approved') return;
    this.router.navigate(['/dashboard/results', sample.id]);
  }

  updateResult(parameterId: string, value: string): void {
    this.updateParameter(parameterId, { value });
    this.demoSavedState.set('unsaved');
  }
  private updateParameter(parameterId: string, patch: Partial<ResultParameterDraft>): void {
    this.tests.update(tests => tests.map(test => test.id !== this.selectedTestId() ? test : {
      ...test,
      parameters: test.parameters.map(parameter => { if(parameter.id!==parameterId)return parameter; const updated={...parameter,...patch}; if(patch.value!==undefined)updated.flag=flagFromValue(updated.value,updated.range,updated.criticalLow,updated.criticalHigh); return updated; }),
    }));
  }
  resultClass(flag: ResultFlag): string { return flag; }
  statusIcon(flag: ResultFlag): string {
    return ({ normal:'ti-check', high:'ti-alert-triangle', low:'ti-alert-triangle', critical:'ti-x', unavailable:'ti-help-circle' } as const)[flag];
  }
  flagLabel(flag: ResultFlag): string { return ({normal:'Normal',high:'High',low:'Low',critical:'Critical',unavailable:'Unavailable'})[flag]; }
  testEntered(test: OrderedTestDraft): number { return test.parameters.filter(p => p.value.trim() !== '').length; }
  testStatusLabel(status: TestStatus): string { return ({PENDING:'Pending',IN_PROGRESS:'In Progress',COMPLETED:'Completed'})[status]; }
  ageBreakdown(): string { return this.patientAge(); }
  rangePct(parameter: ResultParameterDraft): number {
    const [low, high] = parameter.range.match(/[\d.]+/g)?.map(Number) ?? [];
    const value = Number(parameter.value);
    if (!Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high) || high <= low) return 50;
    return Math.max(4, Math.min(96, ((value - low) / (high - low)) * 100));
  }
  openNotes(parameter: ResultParameterDraft): void {
    this.noteDraft.set({ parameterId: parameter.id, text: parameter.note ?? '' });
    this.moreMenuId.set(null);
  }
  updateNote(value: string): void { this.noteDraft.update(draft => draft ? { ...draft, text: value } : null); }
  saveNote(): void {
    const draft = this.noteDraft();
    if (!draft) return;
    this.updateParameter(draft.parameterId, { note: draft.text.trim() || undefined });
    this.persistResults();
    this.noteDraft.set(null);
  }
  closeNotes(): void { this.noteDraft.set(null); }
  toggleMore(id: string): void { this.moreMenuId.update(current => current === id ? null : id); }
  restorePrevious(parameter: ResultParameterDraft): void {
    if (parameter.previousValue === undefined) return;
    this.updateParameter(parameter.id, { value: parameter.previousValue });
    this.persistResults();
    this.moreMenuId.set(null);
  }
  clearResult(parameter: ResultParameterDraft): void {
    const confirmed = window.confirm(`Clear the result for "${parameter.name}"? This action clears the current unsaved result value.`);
    if (!confirmed) return;
    this.updateParameter(parameter.id, { value: '' });
    this.persistResults();
    this.moreMenuId.set(null);
  }
  viewHistory(parameter: ResultParameterDraft): void {
    if (!parameter.resultValueId) {
      this.demoNoticeMessage.set('No saved value history exists for this parameter yet.');
      this.showDemoNotice.set(true);
      this.moreMenuId.set(null);
      return;
    }
    this.resultData.valueHistory(parameter.resultValueId).subscribe({
      next: response => {
        const history = response.data.items.map(item => `${item.changedAt}: ${item.value.valueNumeric ?? item.value.valueText ?? item.value.valueCode ?? '—'} (${item.changedBy || 'operator'})`);
        window.alert(history.length ? history.join('\\n') : 'No previous values recorded.');
      },
      error: error => {
        this.demoNoticeMessage.set(error instanceof Error ? error.message : 'Unable to load result value history.');
        this.showDemoNotice.set(true);
      },
    });
    this.moreMenuId.set(null);
  }
  openNotification(parameter: ResultParameterDraft): void {
    this.notificationDraft.set({ parameterId: parameter.id, recipient: this.patient()?.refDoctor ?? '', channel: 'Phone' });
    this.notificationConfirmed.set(false);
    this.showNotificationDialog.set(true);
  }
  closeNotification(): void { this.showNotificationDialog.set(false); }
  updateRecipient(value: string): void { this.notificationDraft.update(d => d ? {...d, recipient:value}:null); }
  confirmCriticalNotification(): void {
    const draft = this.notificationDraft();
    const sample = this.sample();
    if (!draft || !sample) return;
    if (!this.notificationConfirmed()) {
      this.demoNoticeMessage.set('Confirm that you have contacted the recipient by phone before saving this record.');
      this.showDemoNotice.set(true);
      return;
    }
    const existing = this.resultData.getSavedRecord(sample.id);
    const record = {
      sampleId: sample.id, resultSetId: existing?.resultSetId, revision: existing?.revision,
      version: existing?.version, resultStatus: existing?.resultStatus, reviewNote: existing?.reviewNote,
      tests: this.tests(), workflowStatus: 'DRAFT' as const, updatedAt: new Date().toISOString(),
    };
    const parameter = this.criticalParameters().find(item => item.id === draft.parameterId);
    if (!parameter) return;
    this.resultData.recordNotification(record, {
      parameterId: parameter.id, parameterName: parameter.name, value: parameter.value,
      unit: parameter.unit, recipient: draft.recipient.trim(), channel: draft.channel.toLowerCase(),
    }).subscribe({
      next: () => {
        this.showNotificationDialog.set(false);
        this.notificationDraft.set(null);
        this.notificationConfirmed.set(false);
        this.demoNoticeMessage.set('Manual phone notification confirmation saved to the local critical-notifications workbook.');
        this.showDemoNotice.set(true);
      },
      error: error => {
        this.demoNoticeMessage.set(error instanceof Error ? error.message : 'Unable to save the critical notification confirmation.');
        this.showDemoNotice.set(true);
      },
    });
  }

  saveDraft(): void { this.persistResults(); }
  validateDemo(): void {
    const incomplete=this.tests().filter(test=>test.parameters.some(parameter=>!parameter.value.trim()));
    if(incomplete.length){this.demoNoticeMessage.set('Complete all required parameters before submitting for validation.');this.showDemoNotice.set(true);return;}
    this.persistResults(true);
  }
  closeSubmissionDialog(): void { this.showSubmissionDialog.set(false); }
  goToValidationQueue(): void {
    this.showSubmissionDialog.set(false);
    this.router.navigate(['/dashboard/validation']);
  }
  toggleCriticalDetails(): void { this.showCriticalDetails.update(v => !v); }
}
