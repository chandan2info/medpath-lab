// Test selection page. Each catalogue tab switches the content shown in the list.
import { Component, ChangeDetectionStrategy, signal, computed, effect, inject, OnInit, ElementRef, ViewChild, HostListener, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TitleCasePipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PatientFlowFacade } from './data-access/patient-flow.facade';
import { PatientHistoryApiService } from '../patient-history/data-access/patient-history-api.service';
import { LabTest, TestPackage } from '../../shared/models/lis.models';
import { WorkflowStepperComponent, WorkflowStep } from '../../shared/components/workflow-stepper/workflow-stepper.component';
import { PatientCardComponent } from '../../shared/components/patient-card/patient-card.component';

type CatalogueView = 'catalogue' | 'packages' | 'recent' | 'favorites';

@Component({
  selector: 'app-test-order',
  standalone: true,
  imports: [RouterLink, FormsModule, TitleCasePipe, DatePipe, WorkflowStepperComponent, PatientCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './test-order.component.html',
  styleUrl: './test-order.component.css'
})
export class TestOrderComponent implements OnInit {
  protected readonly flow = inject(PatientFlowFacade);
  private readonly patientHistoryApi = inject(PatientHistoryApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly recentTestIds = signal<string[]>([]);
  readonly recentLoading = signal(false);
  readonly recentError = signal('');
  readonly recentTests = computed(() => this.recentTestIds()
    .map(id => this.flow.allTests.find(test => test.id === id))
    .filter((test): test is LabTest => !!test));
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  @ViewChild('searchInput') searchInputRef?: ElementRef<HTMLInputElement>;

  protected readonly workflowSteps: WorkflowStep[] = [
    { label: 'Register', icon: 'ti-user-plus' },
    { label: 'Test Order', icon: 'ti-test-pipe' },
    { label: 'Review Order', icon: 'ti-clipboard-check' },
    { label: 'Billing', icon: 'ti-receipt' }
  ];
  protected readonly workflowActiveIndex = 1;

  activeView = signal<CatalogueView>('catalogue');
  testQuery = signal('');
  activeCategory = signal('All');
  savingDraft = signal(false);
  draftSaved = signal(false);
  feedbackMessage = signal('');
  feedbackKind = signal<'warning' | 'success' | 'error'>('warning');
  draftsOpen = signal(false);
  autoSaveState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  highlightedIndex = signal(-1);

  constructor() {
    effect(() => this.autoSaveState.set(this.flow.draftSyncState()));
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const search = params.get('search');
      if (search) {
        this.activeView.set('catalogue');
        this.activeCategory.set('All');
        this.testQuery.set(search);
      }
    });
  }

  filteredTests = computed(() => {
    const q = this.testQuery().trim().toLowerCase();
    const category = this.activeCategory();
    return this.flow.allTests.filter(test =>
      (category === 'All' || test.category === category) &&
      this.matchesTest(test, q)
    );
  });

  filteredPackages = computed(() => {
    const q = this.testQuery().trim().toLowerCase();
    return this.flow.testPackages().filter(pkg =>
      !q || pkg.name.toLowerCase().includes(q) ||
      pkg.id.toLowerCase().includes(q) ||
      pkg.testIds.some(id => {
        const test = this.flow.allTests.find(item => item.id === id);
        return id.toLowerCase().includes(q) || !!test?.name.toLowerCase().includes(q);
      })
    );
  });

  visibleTests = computed(() => {
    const view = this.activeView();
    const q = this.testQuery().trim().toLowerCase();
    let source: LabTest[];
    switch (view) {
      case 'recent': return this.recentTests().filter(test => this.matchesTest(test, q));
      case 'favorites': source = this.flow.popularTests(); break;
      case 'catalogue':
      default: return this.filteredTests();
    }
    return source.filter(test => this.matchesTest(test, q));
  });

  get patient() { return this.flow.patient(); }
  get hasTests(): boolean { return this.flow.selectedIds().size > 0; }

  ngOnInit(): void {
    const patient = this.flow.patient();
    if (!patient || !this.flow.activeVisitId()) {
      this.router.navigate(['/dashboard/registration']);
      return;
    }
    if (this.route.snapshot.queryParamMap.get('reason') === 'select-at-least-one-test') {
      this.showFeedback('Select at least one test before opening Review Order.', 'warning');
    }
    this.flow.loadOrderDrafts();
    this.recentLoading.set(true);
    this.patientHistoryApi.get(patient.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        // Patient history can include drafts and cancelled orders. Recent tests
        // must represent only orders that were actually placed.
        const ordered = [...response.data.orders]
          .filter(item => (item.order.status ?? '').toLowerCase() === 'placed')
          .sort((a, b) => b.order.createdAt.localeCompare(a.order.createdAt));
        const seen = new Set<string>();
        const ids = ordered.flatMap(item => item.order.testIds).filter(id => {
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        this.recentTestIds.set(ids);
        this.recentError.set('');
        this.recentLoading.set(false);
      },
      error: error => {
        this.recentTestIds.set([]);
        this.recentError.set(error instanceof Error ? error.message : 'Unable to load this patient’s recent tests.');
        this.recentLoading.set(false);
      },
    });
  }

  setView(view: CatalogueView): void {
    this.activeView.set(view);
    this.testQuery.set('');
    this.activeCategory.set('All');
    this.highlightedIndex.set(-1);
  }

  viewHeading(): string {
    switch (this.activeView()) {
      case 'packages': return 'Available Packages';
      case 'recent': return 'Recently Ordered Tests';
      case 'favorites': return 'Frequently Ordered Tests';
      default: return 'All Tests';
    }
  }

  searchPlaceholder(): string {
    switch (this.activeView()) {
      case 'packages': return 'Search packages by name or included test…';
      case 'recent': return 'Search recently ordered tests…';
      case 'favorites': return 'Search frequently ordered tests…';
      default: return 'Search tests by name, code or keyword (e.g. CBC, KFT, TSH…)';
    }
  }

  private matchesTest(test: LabTest, query: string): boolean {
    return !query ||
      test.name.toLowerCase().includes(query) ||
      test.id.toLowerCase().includes(query) ||
      test.category.toLowerCase().includes(query) ||
      test.sampleType.toLowerCase().includes(query) ||
      test.tubeType.toLowerCase().includes(query);
  }

  isSelected(id: string): boolean { return this.flow.selectedIds().has(id); }
  toggle(test: LabTest): void {
    try { this.flow.toggleTest(test.id); }
    catch (error) { this.autoSaveState.set('error'); this.showFeedback(error instanceof Error ? error.message : 'Autosave failed.', 'error'); }
  }

  private markAutoSaved(): void {
    this.autoSaveState.set('saved');
    window.setTimeout(() => this.autoSaveState.set('idle'), 2200);
  }

  toggleDrafts(): void {
    this.draftsOpen.update(isOpen => !isOpen);
  }

  restoreDraft(id: string): void {
    const draft = this.flow.restoreOrderDraft(id);
    if (!draft) { this.showFeedback('This draft is no longer available.', 'error'); return; }
    this.draftsOpen.set(false);
    this.activeView.set('catalogue');
    this.activeCategory.set('All');
    this.testQuery.set('');
    this.markAutoSaved();
    this.showFeedback('Draft restored. You can continue editing this order.', 'success');
  }

  deleteDraft(id: string): void {
    const draft = this.flow.orderDrafts().find(item => item.id === id);
    if (!draft) return;
    const patientName = `${draft.patient.firstName} ${draft.patient.lastName}`.trim();
    if (!window.confirm(`Delete the saved order draft for ${patientName}? This cannot be undone.`)) return;
    this.flow.deleteOrderDraft(id,
      () => this.showFeedback('Draft deleted from the local Excel workbook.', 'success'),
      error => this.showFeedback(error instanceof Error ? error.message : 'Unable to delete the draft.', 'error'));
  }

  draftUpdatedLabel(value: string): string {
    return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  categoryCount(category: string): number {
    return category === 'All'
      ? this.flow.allTests.length
      : this.flow.allTests.filter(test => test.category === category).length;
  }

  clearSearch(): void {
    this.testQuery.set('');
    this.highlightedIndex.set(-1);
    this.searchInputRef?.nativeElement.focus();
  }

  addPackage(pkg: TestPackage): void {
    // Add only missing package tests; do not toggle already-selected tests off.
    for (const id of pkg.testIds) {
      if (!this.flow.selectedIds().has(id)) this.flow.toggleTest(id);
    }
  }

  isPackageSelected(pkg: TestPackage): boolean {
    return pkg.testIds.every(id => this.flow.selectedIds().has(id));
  }

  packagePrice(pkg: TestPackage): number {
    return pkg.testIds.reduce((sum, id) =>
      sum + (this.flow.allTests.find(test => test.id === id)?.price ?? 0), 0
    );
  }

  packageTestNames(pkg: TestPackage): string {
    return pkg.testIds.map(id => this.flow.allTests.find(test => test.id === id)?.name ?? id).join(' · ');
  }

  testIcon(test: LabTest): string {
    switch (test.category) {
      case 'Haematology': return 'ti-droplet';
      case 'Biochemistry': return 'ti-flask-2';
      case 'Endocrinology': return 'ti-activity';
      case 'Urine': return 'ti-test-pipe';
      default: return 'ti-microscope';
    }
  }

  private showFeedback(message: string, kind: 'warning' | 'success' | 'error'): void {
    this.feedbackKind.set(kind);
    this.feedbackMessage.set(message);
    window.setTimeout(() => {
      if (this.feedbackMessage() === message) this.feedbackMessage.set('');
    }, 3200);
  }

  goToReview(): void {
    if (!this.hasTests) {
      this.showFeedback('Please add at least one test before reviewing the order.', 'warning');
      return;
    }
    this.router.navigate(['/dashboard/review-order']);
  }

  saveDraft(): void {
    if (this.savingDraft()) return;
    if (!this.hasTests) {
      this.showFeedback('No tests added. Add at least one test before saving this order as a draft.', 'warning');
      return;
    }

    this.savingDraft.set(true);
    this.draftSaved.set(false);
    this.flow.saveOrderDraft(
      () => {
        this.savingDraft.set(false);
        this.draftSaved.set(true);
        this.markAutoSaved();
        this.showFeedback('Order draft saved to the local Excel workbook.', 'success');
        window.setTimeout(() => this.draftSaved.set(false), 3200);
      },
      error => {
        this.savingDraft.set(false);
        this.showFeedback(error instanceof Error ? error.message : 'Unable to save the draft. Please try again.', 'error');
      },
    );
  }

  get patientInitials(): string {
    const patient = this.patient;
    return patient ? (patient.firstName[0] + patient.lastName[0]).toUpperCase() : '?';
  }

  patientAgeBreakdown(): string {
    return this.patient ? this.flow.formatAgeBreakdown(this.patient.dob) : '';
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const typing = !!target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    const modifier = event.ctrlKey || event.metaKey;

    if (modifier && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      this.searchInputRef?.nativeElement.focus();
      return;
    }
    if (modifier && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.saveDraft();
      return;
    }
    if (modifier && event.key === 'Enter') {
      event.preventDefault();
      this.goToReview();
      return;
    }
    if (this.activeView() !== 'packages' && (this.activeView() === 'catalogue' || this.activeView() === 'recent' || this.activeView() === 'favorites')) {
      if (event.key === 'ArrowDown' && !typing) {
        event.preventDefault();
        this.highlightedIndex.update(index => Math.min(index + 1, this.visibleTests().length - 1));
        return;
      }
      if (event.key === 'ArrowUp' && !typing) {
        event.preventDefault();
        this.highlightedIndex.update(index => Math.max(index - 1, 0));
        return;
      }
      if (event.key === 'Enter' && !typing) {
        const test = this.visibleTests()[this.highlightedIndex()];
        if (test) {
          event.preventDefault();
          this.toggle(test);
        }
      }
    }
    if (event.key === 'Escape' && typing) this.clearSearch();
  }
}
