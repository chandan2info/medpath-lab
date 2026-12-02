// ─────────────────────────────────────────────
//  MedPath LIS — Patient Flow State Service
//  Single source of truth shared across the
//  Registration → Test Order → Billing →
//  Sample Collection workflow.
// ─────────────────────────────────────────────
import { Injectable, signal, computed, inject } from '@angular/core';
import { LabTest, Priority, PaymentMode, TestPackage } from '../../../shared/models/lis.models';
import { CatalogueApiService } from './catalogue-api.service';
import { OrderApiService, BackendOrderDto } from './order-api.service';

export interface RegisteredPatient {
  id: string;           // Backend patient ID
  patientCode?: string;
  version?: number;
  firstName: string;
  lastName: string;
  dob: string;
  ageYears: string;
  gender: string;
  bloodGroup: string;
  mobile: string;
  email: string;
  address: string;
  refDoctor: string;
  visitType: string;
  fasting: string;
  collection: string;
  clinicalNotes: string;
  medications: string;
  collectionAddress?: string;
  collectionDate?: string;
  collectionTime?: string;
  collectionInstructions?: string;
}

export interface OrderedTest {
  test: LabTest;
  priority: Priority;
}

export interface OrderDraft {
  id: string;
  patient: RegisteredPatient;
  patientId: string;
  testIds: string[];
  priority: Priority;
  subtotal: number;
  discountPaise: number;
  createdAt: string;
  updatedAt: string;
  visitId: string;
  version: number;
}

export interface BillingSummary {
  subtotal: number;
  discountPct: number;
  discountAmt: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  invoiceId: string;
}

const LAB_TESTS: LabTest[] = [
  { id:'CBC',  name:'CBC — Complete blood count',   category:'Haematology',   price:200, tatHours:4, tubeType:'EDTA (Purple top)',      sampleType:'Whole blood', prep:'None' },
  { id:'ESR',  name:'ESR',                           category:'Haematology',   price:80,  tatHours:2, tubeType:'EDTA (Purple top)',      sampleType:'Whole blood', prep:'None' },
  { id:'GLU',  name:'Blood glucose (fasting)',        category:'Biochemistry',  price:120, tatHours:2, tubeType:'Fluoride (Grey top)',    sampleType:'Plasma',      prep:'8–10h fasting required' },
  { id:'HBA',  name:'HbA1c',                         category:'Biochemistry',  price:400, tatHours:4, tubeType:'EDTA (Purple top)',      sampleType:'Whole blood', prep:'None' },
  { id:'LFT',  name:'Liver function test',            category:'Biochemistry',  price:550, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'8h fasting recommended' },
  { id:'KFT',  name:'Kidney function test',           category:'Biochemistry',  price:500, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'LIP',  name:'Lipid profile',                  category:'Biochemistry',  price:450, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'10–12h fasting required' },
  { id:'TSH',  name:'TSH',                            category:'Endocrinology', price:350, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'FT3',  name:'Free T3 / T4 / TSH panel',      category:'Endocrinology', price:700, tatHours:8, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'VTD',  name:'Vitamin D (25-OH)',              category:'Endocrinology', price:900, tatHours:8, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'URI',  name:'Urine routine & microscopy',     category:'Urine',         price:100, tatHours:2, tubeType:'Universal container',    sampleType:'Urine (midstream)', prep:'First morning sample preferred' },
  { id:'UCR',  name:'Urine creatinine',               category:'Urine',         price:150, tatHours:2, tubeType:'Universal container',    sampleType:'Urine',       prep:'None' },
  { id:'CRP',  name:'C-Reactive Protein',             category:'Biochemistry',  price:320, tatHours:4, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'FER',  name:'Serum Ferritin',                 category:'Biochemistry',  price:380, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
  { id:'B12',  name:'Vitamin B12',                    category:'Biochemistry',  price:750, tatHours:6, tubeType:'SST (Red/Gold top)',     sampleType:'Serum',       prep:'None' },
];

const POPULAR_IDS = ['CBC','LFT','KFT','HBA','VTD','TSH','LIP'];

/** Mocked recency signal for demo purposes — in production this would come
 *  from the receptionist's actual order history. */
const RECENT_IDS = ['CBC','HBA','KFT','VTD'];

/** "Patients also order" — a lightweight, static cross-sell map. Keyed by a
 *  selected test id, value is the ids commonly ordered alongside it. */
const RELATED_TESTS: Record<string, string[]> = {
  HBA: ['GLU','LIP','TSH'],
  GLU: ['HBA','LIP'],
  LIP: ['HBA','GLU'],
  LFT: ['KFT','CRP'],
  KFT: ['LFT','URI'],
  TSH: ['FT3','VTD'],
  CBC: ['ESR','CRP'],
};

const TEST_PACKAGES: TestPackage[] = [
  { id:'PKG-DIA', name:'Diabetes Package',  testIds:['HBA','GLU','LIP'] },
  { id:'PKG-KID', name:'Kidney Package',    testIds:['KFT','URI','UCR'] },
  { id:'PKG-THY', name:'Thyroid Package',   testIds:['TSH','FT3'] },
  { id:'PKG-WEL', name:'Wellness Package',  testIds:['CBC','LFT','KFT','LIP','TSH'] },
];

const DOCTORS = [
  'Dr. Pradeep Iyer (Cardiology)',
  'Dr. Suresh Menon (Internal Medicine)',
  'Dr. Anita Rao (Endocrinology)',
  'Dr. Meera Pillai (General Practice)',
  'Self / Walk-in',
];

// Normalized patient-master record returned by the local patient API.
export interface KnownPatientRecord {
  id: string;
  patientCode?: string;
  version?: number;
  name: string;
  firstName: string;
  lastName: string;
  mobile: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  email: string;
  address: string;
  registeredLabel: string;
}

const ACTIVE_FLOW_KEY = 'medpath.active-patient-flow.v2';

interface PersistedActiveFlow {
  patient: RegisteredPatient;
  visitId: string | null;
  orderId: string | null;
  selectedTestIds: string[];
  priority: Priority;
  activeDraftId: string | null;
}

@Injectable({ providedIn: 'root' })
export class PatientFlowFacade {
  private readonly catalogueApi = inject(CatalogueApiService);
  private readonly _allTests = signal<LabTest[]>([]);
  readonly catalogueLoading = signal(true);
  readonly catalogueError = signal('');

  constructor() {
    this.loadCatalogue();
    // Discard the unsafe legacy cross-session state, then restore only the
    // tab-scoped workflow created by an explicit registration/selection.
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('medpath.active-patient-flow.v1');
        localStorage.removeItem('medpath.patient-directory.v1');
        localStorage.removeItem('medpath.patient-directory.demo.v2');
      }
    } catch { /* Storage can be unavailable in restricted browser contexts. */ }
    this.restoreActiveWorkflow();
  }

  readonly activeVisitId = signal<string | null>(null);
  readonly activeOrderId = signal<string | null>(null);

  // ── Master test catalogue ─────────────────
  get allTests(): LabTest[] { return this._allTests(); }
  get popularTests(): LabTest[] { return this.allTests.filter(test => POPULAR_IDS.includes(test.id)); }
  readonly testPackages: TestPackage[] = TEST_PACKAGES;
  readonly doctors = DOCTORS;
  get categories(): string[] { return ['All', ...new Set(this.allTests.map(test => test.category))]; }

  private loadCatalogue(): void {
    this.catalogueApi.tests('', undefined, 200).subscribe({
      next: response => {
        this._allTests.set(response.data.items.filter(test => test.active).map(test => ({
          id: test.id, name: test.name, category: test.category, price: test.pricePaise / 100,
          tatHours: test.tatHours, tubeType: test.tubeType, sampleType: test.sampleType, prep: test.preparation,
        })));
        this.catalogueError.set('');
        this.catalogueLoading.set(false);
      },
      error: error => {
        this._allTests.set([]);
        this.catalogueError.set(error instanceof Error ? error.message : 'Unable to load the local test catalogue.');
        this.catalogueLoading.set(false);
      },
    });
  }

  /** Ids commonly ordered alongside a given test id ("patients also order"). */
  relatedTo(testId: string): string[] {
    return RELATED_TESTS[testId] ?? [];
  }

  // ── Registered patient ────────────────────
  private _patient  = signal<RegisteredPatient | null>(null);
  readonly patient  = this._patient.asReadonly();

  // ── Test order ────────────────────────────
  private _selected  = signal<Set<string>>(new Set());
  private _priority  = signal<Priority>('routine');
  readonly priority  = this._priority.asReadonly();

  readonly selectedIds    = this._selected.asReadonly();
  readonly selectedTests  = computed(() =>
    this.allTests.filter(t => this._selected().has(t.id))
  );
  readonly orderTotal     = computed(() =>
    this.selectedTests().reduce((a, t) => a + t.price, 0)
  );
  readonly maxTat         = computed(() =>
    this.selectedTests().reduce((m, t) => Math.max(m, t.tatHours), 0)
  );

  // ── Excel-backed order drafts ──
  readonly orderDrafts = signal<OrderDraft[]>([]);
  readonly draftSyncState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  readonly activeDraftId = signal<string | null>(null);
  private readonly orderApi = inject(OrderApiService);
  private draftSaving = false;
  private draftDirty = false;

  private toDraft(order: BackendOrderDto, patient: RegisteredPatient): OrderDraft {
    return {
      id: order.id, patient: { ...patient }, patientId: order.patientId,
      visitId: order.visitId, testIds: [...order.testIds], priority: order.priority,
      subtotal: order.subtotalPaise / 100, discountPaise: order.discountPaise, createdAt: order.createdAt,
      updatedAt: order.createdAt, version: order.version,
    };
  }

  loadOrderDrafts(): void {
    const patient = this._patient();
    const visitId = this.activeVisitId();
    if (!patient || !visitId) { this.orderDrafts.set([]); return; }
    this.orderApi.byVisit(visitId).subscribe({
      next: response => this.orderDrafts.set(response.data.items
        .filter(order => order.status === 'draft' && order.patientId === patient.id)
        .map(order => this.toDraft(order, patient))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
      error: () => this.orderDrafts.set([]),
    });
  }

  private persistActiveDraft(onSaved?: () => void, onError?: (error: unknown) => void): void {
    const patient = this._patient();
    const visitId = this.activeVisitId();
    if (!patient || !visitId) return;
    if (this.draftSaving) { this.draftDirty = true; return; }
    if (this._selected().size === 0) {
      const draftId = this.activeDraftId();
      if (!draftId) return;
      const draft = this.orderDrafts().find(item => item.id === draftId);
      this.draftSaving = true;
      this.draftSyncState.set('saving');
      const deleteDraft = (version: number) => this.orderApi.deleteDraft(draftId, version).subscribe({
        next: () => {
          this.orderDrafts.update(items => items.filter(item => item.id !== draftId));
          this.activeDraftId.set(null);
          this.persistActiveWorkflow();
          this.draftSaving = false;
          this.draftSyncState.set('saved');
        },
        error: error => { this.draftSaving = false; this.draftSyncState.set('error'); onError?.(error); },
      });
      if (draft) deleteDraft(draft.version);
      else this.orderApi.get(draftId).subscribe({
        next: response => deleteDraft(response.data.version),
        error: error => { this.draftSaving = false; this.draftSyncState.set('error'); onError?.(error); },
      });
      return;
    }
    this.draftSaving = true;
    this.draftSyncState.set('saving');
    this.draftDirty = false;
    const existing = this.orderDrafts().find(draft => draft.id === this.activeDraftId());
    if (this.activeDraftId() && !existing) {
      this.draftSaving = true;
      this.orderApi.get(this.activeDraftId()!).subscribe({
        next: response => {
          this.orderDrafts.update(drafts => [this.toDraft(response.data, patient), ...drafts.filter(draft => draft.id !== response.data.id)]);
          this.draftSaving = false;
          this.persistActiveDraft(onSaved, onError);
        },
        error: error => {
          this.draftSaving = false;
          this.draftSyncState.set('error');
          onError?.(error);
        },
      });
      return;
    }
    const request = {
      visitId, testIds: [...this._selected()], priority: this._priority(),
      discountPaise: Math.round(this.discountAmt() * 100),
    };
    const save$ = existing
      ? this.orderApi.updateDraft(existing.id, request, existing.version)
      : this.orderApi.createDraft(request);
    save$.subscribe({
      next: response => {
        const saved = this.toDraft(response.data, patient);
        this.activeDraftId.set(saved.id);
        this.orderDrafts.update(drafts => [saved, ...drafts.filter(draft => draft.id !== saved.id)]);
        this.persistActiveWorkflow();
        this.draftSaving = false;
        this.draftSyncState.set('saved');
        if (this.draftDirty) this.persistActiveDraft(onSaved, onError);
        else onSaved?.();
      },
      error: error => {
        this.draftSaving = false;
        this.draftSyncState.set('error');
        onError?.(error);
      },
    });
  }

  saveOrderDraft(onSaved: () => void, onError: (error: unknown) => void): void {
    const patient = this._patient();
    if (!patient) { onError(new Error('A patient must be selected before saving a draft.')); return; }
    if (this._selected().size === 0) { onError(new Error('Add at least one test before saving a draft.')); return; }
    this.persistActiveDraft(onSaved, onError);
  }

  restoreOrderDraft(id: string): OrderDraft | null {
    const draft = this.orderDrafts().find(item => item.id === id);
    if (!draft) return null;
    this._patient.set({ ...draft.patient });
    this._selected.set(new Set(draft.testIds.filter(testId => !this.allTests.length || this.allTests.some(test => test.id === testId))));
    this._priority.set(draft.priority);
    this._discountPct.set(draft.subtotal > 0 ? Math.round(draft.discountPaise / (draft.subtotal * 100) * 100) : 0);
    this.activeDraftId.set(draft.id);
    this.persistActiveWorkflow();
    return draft;
  }

  deleteOrderDraft(id: string, onDeleted: () => void, onError: (error: unknown) => void): void {
    const draft = this.orderDrafts().find(item => item.id === id);
    if (!draft) { onError(new Error('Draft not found.')); return; }
    this.orderApi.deleteDraft(id, draft.version).subscribe({
      next: () => {
        this.orderDrafts.update(drafts => drafts.filter(item => item.id !== id));
        if (this.activeDraftId() === id) this.activeDraftId.set(null);
        this.persistActiveWorkflow();
        onDeleted();
      },
      error: onError,
    });
  }

  clearActiveDraft(): void { this.activeDraftId.set(null); this.persistActiveWorkflow(); }

  // ── Billing ───────────────────────────────
  private _discountPct  = signal(0);
  private _payMode      = signal<PaymentMode>('cash');
  readonly discountPct  = this._discountPct.asReadonly();
  readonly payMode      = this._payMode.asReadonly();
  readonly discountAmt  = computed(() =>
    Math.round(this.orderTotal() * this._discountPct() / 100)
  );
  readonly grandTotal   = computed(() =>
    this.orderTotal() - this.discountAmt()
  );

  // ── Actions ───────────────────────────────
  registerPatient(data: Omit<RegisteredPatient, 'id'>, existingPatientId?: string, persistedVisitId?: string): RegisteredPatient {
    const seq = String(Math.floor(Math.random() * 900) + 100);
    const mm  = String(new Date().getMonth() + 1).padStart(2, '0');
    const yy  = String(new Date().getFullYear()).slice(2);
    const pat: RegisteredPatient = { ...data, id: existingPatientId ?? `PAT-${yy}${mm}-0${seq}` };
    this._patient.set(pat);
    if (!persistedVisitId) throw new Error('A backend-confirmed visit ID is required.');
    this.activeVisitId.set(persistedVisitId);
    this.activeOrderId.set(null);
    this._selected.set(new Set());          // reset tests for new patient
    this.activeDraftId.set(null);
    this._discountPct.set(0);
    this._payMode.set('cash');
    this.persistActiveWorkflow();
    return pat;
  }

  toggleTest(id: string): void {
    this._selected.update(s => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
    this.persistActiveDraft(undefined, () => this.draftSyncState.set('error'));
    this.persistActiveWorkflow();
  }

  setPriority(p: Priority): void { this._priority.set(p); this.persistActiveDraft(undefined, () => this.draftSyncState.set('error')); this.persistActiveWorkflow(); }
  setDiscount(pct: number): void { this._discountPct.set(pct); this.persistActiveDraft(undefined, () => this.draftSyncState.set('error')); this.persistActiveWorkflow(); }
  setPayMode(m: PaymentMode): void { this._payMode.set(m); this.persistActiveWorkflow(); }

  /** Clear patient-scoped transient state when the operator signs out. */
  clearActiveWorkflow(): void {
    this._patient.set(null);
    this.activeVisitId.set(null);
    this.activeOrderId.set(null);
    this._selected.set(new Set());
    this._priority.set('routine');
    this._discountPct.set(0);
    this._payMode.set('cash');
    this.activeDraftId.set(null);
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('medpath.active-patient-flow.v1');
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(ACTIVE_FLOW_KEY);
    } catch { /* Storage can be unavailable in restricted browser contexts. */ }
  }

  /** Register the backend-confirmed order in the current UI projection. */
  registerBackendOrder(order: { id: string; visitId: string; patientId: string; testIds: string[]; priority: Priority; subtotalPaise: number; discountPaise: number; totalPaise: number }): void {
    const patient = this._patient();
    if (!patient || patient.id !== order.patientId || this.activeVisitId() !== order.visitId) {
      throw new Error('The returned order does not match the active patient visit.');
    }
    this._selected.set(new Set(order.testIds));
    this._priority.set(order.priority);
    this._discountPct.set(order.subtotalPaise > 0 ? Math.round(order.discountPaise / order.subtotalPaise * 100) : 0);
    this.activeOrderId.set(order.id);
    if (this.activeDraftId() === order.id) {
      this.orderDrafts.update(drafts => drafts.filter(draft => draft.id !== order.id));
      this.activeDraftId.set(null);
    }
    this.persistActiveWorkflow();
  }

  /** Hydrate a saved backend visit/order before entering specimen collection. */
  restoreBackendWorkflow(patient: RegisteredPatient, visitId: string, orderId: string,
      testIds: string[], priority: Priority, paidAmount: number): boolean {
    if (!patient.id || !visitId || !orderId || testIds.length === 0 || paidAmount < 0) return false;
    this._patient.set({ ...patient });
    this._selected.set(new Set(testIds));
    this._priority.set(priority);
    this.activeVisitId.set(visitId);
    this.activeOrderId.set(orderId);
    this._discountPct.set(0);
    this._payMode.set('cash');
    this.persistActiveWorkflow();
    return true;
  }

  generateInvoiceId(): string {
    const seq = String(Math.floor(Math.random() * 900) + 100);
    const mm  = String(new Date().getMonth() + 1).padStart(2, '0');
    const yy  = String(new Date().getFullYear()).slice(2);
    return `INV-${yy}${mm}-0${seq}`;
  }

  private persistActiveWorkflow(): void {
    const patient = this._patient();
    if (!patient) return;
    const snapshot: PersistedActiveFlow = {
      patient, visitId: this.activeVisitId(), orderId: this.activeOrderId(),
      selectedTestIds: [...this._selected()], priority: this._priority(), activeDraftId: this.activeDraftId(),
    };
    try { sessionStorage.setItem(ACTIVE_FLOW_KEY, JSON.stringify(snapshot)); }
    catch { /* Same-tab reload recovery is best-effort in restricted storage contexts. */ }
  }

  private restoreActiveWorkflow(): void {
    try {
      const raw = sessionStorage.getItem(ACTIVE_FLOW_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as PersistedActiveFlow;
      if (!saved?.patient?.id || !Array.isArray(saved.selectedTestIds)) {
        sessionStorage.removeItem(ACTIVE_FLOW_KEY);
        return;
      }
      this._patient.set(saved.patient);
      this.activeVisitId.set(saved.visitId);
      this.activeOrderId.set(saved.orderId);
      // Catalogue loads asynchronously; retain saved IDs until the API catalogue arrives.
      this._selected.set(new Set(saved.selectedTestIds));
      this._priority.set(saved.priority ?? 'routine');
      this.activeDraftId.set(saved.activeDraftId ?? null);
    } catch {
      try { sessionStorage.removeItem(ACTIVE_FLOW_KEY); } catch { /* Ignore blocked storage. */ }
    }
  }

  calcAge(dob: string): string {
  if (!dob) return '';

  const birth = new Date(dob);
  const today = new Date();

  let years = today.getFullYear() - birth.getFullYear();
  let months = today.getMonth() - birth.getMonth();
  let days = today.getDate() - birth.getDate();

  if (days < 0) {
    const previousMonth = new Date(
      today.getFullYear(),
      today.getMonth(),
      0
    );

    days += previousMonth.getDate();
    months--;
  }

  if (months < 0) {
    months += 12;
    years--;
  }

  const parts: string[] = [];

  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'Year' : 'Years'}`);
  }

  if (months > 0) {
    parts.push(`${months} ${months === 1 ? 'Month' : 'Months'}`);
  }

  if (days > 0 || parts.length === 0) {
    parts.push(`${days} ${days === 1 ? 'Day' : 'Days'}`);
  }

  return parts.join(' ');
}

  // Same calculation as calcAge(), but returns the raw Y/M/D numbers
  // instead of a formatted sentence — used by the stylish Age card
  // on Patient Registration, which renders each unit as its own
  // colour-coded segment rather than a single string.
  calcAgeParts(dob: string): { years: number; months: number; days: number } {
  if (!dob) {
    return { years: 0, months: 0, days: 0 };
  }

  const birth = new Date(dob);
  const today = new Date();

  let years = today.getFullYear() - birth.getFullYear();
  let months = today.getMonth() - birth.getMonth();
  let days = today.getDate() - birth.getDate();

  if (days < 0) {
    const previousMonth = new Date(today.getFullYear(), today.getMonth(), 0);
    days += previousMonth.getDate();
    months--;
  }

  if (months < 0) {
    months += 12;
    years--;
  }

  return { years, months, days };
}

  /**
   * Human-readable "Y-M-D" age breakdown, e.g. "19y 11m 14d".
   * Single source of truth for this format — previously each page
   * (Billing, Test Order, Sample Collection) built its own string
   * and each one used a different style ("19Y-11M-14Days" vs
   * "19 Years - 11 Months - 14 Days"). Lowercase, single-letter,
   * space-separated units read faster than mixing abbreviated and
   * spelled-out units, and are compact enough for a dense
   * pipe-separated metadata row.
   */
  formatAgeBreakdown(dob: string): string {
    const { years, months, days } = this.calcAgeParts(dob);
    return `${years}y ${months}m ${days}d`;
  }
}
