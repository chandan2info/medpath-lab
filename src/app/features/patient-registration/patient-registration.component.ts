// ─────────────────────────────────────────────
//  Screen 1 — Patient Registration
//  Single purpose: capture patient demographics
//  & clinical info, then navigate to Test Order.
// ─────────────────────────────────────────────
import {
  Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, HostListener, DestroyRef
} from '@angular/core';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, NgClass } from '@angular/common';
import { PatientFlowFacade, RegisteredPatient, KnownPatientRecord } from '../test-order/data-access/patient-flow.facade';
import { DobDatePickerComponent } from '../../shared/components/dob-date-picker/dob-date-picker.component';
import { WorkflowStepperComponent, WorkflowStep } from '../../shared/components/workflow-stepper/workflow-stepper.component';
import { PatientCardComponent } from '../../shared/components/patient-card/patient-card.component';
import { PatientApiService, PatientDto, CreatePatientRequest } from './data-access/patient-api.service';
import { ApiErrorService } from '../../core/http/api-error.service';
import { VisitApiService, CreateVisitRequest } from './data-access/visit-api.service';
import { IdempotencyKeyService } from '../../core/http/idempotency-key.service';


@Component({
  selector: 'app-patient-registration',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgClass, DatePipe, DobDatePickerComponent, WorkflowStepperComponent, PatientCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patient-registration.component.html',
  styleUrl: './patient-registration.component.css',
})
export class PatientRegistrationComponent implements OnInit {
  private readonly fb     = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route  = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly flow = inject(PatientFlowFacade);
  private readonly patientApi = inject(PatientApiService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly visitApi = inject(VisitApiService);
  private readonly idempotency = inject(IdempotencyKeyService);
  private pendingCreatedPatient: PatientDto | null = null;
  private pendingPatientKey: string | null = null;
  private pendingPatientSignature: string | null = null;
  private pendingVisitKey: string | null = null;
  private pendingVisitSignature: string | null = null;
  private patientSearchRequestId = 0;
  private mobileCheckRequestId = 0;

  protected readonly bloodGroups = [
    'A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−', 'Unknown'
  ];

  /** Patient Workflow ends at Billing. Sample Collection is the first Lab Workflow activity. */
  protected readonly workflowSteps: WorkflowStep[] = [
    { label: 'Register',   icon: 'ti-user-plus' },
    { label: 'Test Order', icon: 'ti-test-pipe' },
    { label: 'Billing',    icon: 'ti-receipt' },
  ];
  protected readonly workflowActiveIndex = 0;

  readonly todayISO = new Date().toISOString().split('T')[0];

  currentStep   = signal(1);
  ageDisplay    = signal('');
  ageParts      = signal<{ years: number; months: number; days: number } | null>(null);
  dobFormatted  = signal('');
  // Flips 0/1 on every DOB change so the Age card's CSS animation
  // (bound via [class]) restarts each time — Angular doesn't replay
  // a keyframe just because interpolated text changed, only when a
  // class is actually added/removed.
  ageTick       = signal(0);
  saving        = signal(false);
  showSuccess   = signal(false);
  savedPatient  = signal<RegisteredPatient | null>(null);
  countdown     = signal(3);

  // Duplicate-patient detection (Personal Details step)
  duplicateMatches = signal<KnownPatientRecord[]>([]);
  duplicateDismissed = signal(false);
  patientSearchQuery = signal('');
  patientSearchResults = signal<KnownPatientRecord[]>([]);
  searchLoading = signal(false);
  searchError = signal('');
  registrationError = signal('');
  mobileCheckLoading = signal(false);
  showExistingPatientSearch = signal(false);
  selectedExistingPatientId = signal<string | null>(null);
  selectedExistingPatient = signal<KnownPatientRecord | null>(null);
  showNewPatientForm = signal(false);
  isEditingExistingPatient = signal(false);
  visitMode = signal(false);
  /** True when the clinical step belongs to a patient created moments ago in this flow. */
  newPatientVisit = signal(false);
  searchAttempted = signal(false);
  detailsPatient = signal<KnownPatientRecord | null>(null);

  // Brief reassurance flash shown right before advancing to
  // Clinical Info, so the operator sees confirmation instead
  // of an abrupt step swap.
  step1Saved = signal(false);

  // ── Registration progress summary (Priority 22) ──────────
  // Lightweight "N of M required fields complete" readout for
  // the Personal Details step, so the operator knows what's
  // left without scanning the whole form.
  private readonly step1RequiredFields = ['firstName', 'lastName', 'dob', 'gender', 'mobile'];
  readonly step1Total = this.step1RequiredFields.length;
  step1FilledCount = signal(0);
  step1ProgressPct = computed(() =>
    Math.round((this.step1FilledCount() / this.step1Total) * 100)
  );

  // ── Address character counter (Priority 10) ──────────────
  readonly addressMaxLen = 250;
  addressLength = signal(0);

  form!: FormGroup;

  private _timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.form = this.fb.group({
      // Step 1 — Demographics
      firstName:    ['', Validators.required],
      lastName:     ['', Validators.required],
      dob:          ['', Validators.required],
      gender:       ['', Validators.required],
      bloodGroup:   ['Unknown'],
      mobile:       ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
      email:        [''],
      address:      [''],
      // Step 2 — Clinical
      refDoctor:    ['Self / Walk-in'],
      visitType:    ['Walk-in'],
      fasting:      ['Unknown'],
      collection:   ['At lab counter'],
      clinicalNotes:[''],
      medications:  [''],
      collectionAddress: [''],
      collectionDate: [''],
      collectionTime: [''],
      collectionInstructions: [''],
    });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const search = params.get('search');
      const startNew = params.get('new') === 'true';
      const visitPatientId = params.get('patientId') || this.route.snapshot.paramMap.get('patientId');
      const dedicatedNewVisitRoute = this.route.snapshot.routeConfig?.path === 'patients/:patientId/visits/new';
      const editPatient = params.get('edit') === 'true' && !!visitPatientId;
      if (editPatient) {
        this.currentStep.set(1);
        this.visitMode.set(false);
        this.showExistingPatientSearch.set(false);
        this.showNewPatientForm.set(true);
        this.isEditingExistingPatient.set(true);
        this.patientApi.get(visitPatientId!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => {
            const patient = this.toKnownPatientRecord(response.data);
            this.selectedExistingPatient.set(patient);
            this.selectedExistingPatientId.set(patient.id);
            this.form.patchValue({
              firstName: patient.firstName, lastName: patient.lastName, mobile: patient.mobile,
              dob: patient.dob, gender: patient.gender, bloodGroup: patient.bloodGroup,
              email: patient.email, address: patient.address
            });
            this.form.markAsPristine();
          },
          error: error => this.registrationError.set(this.apiErrors.normalize(error).message),
        });
        return;
      }
      const startVisit = (params.get('visit') === 'true' || dedicatedNewVisitRoute) && !!visitPatientId;
      if (startVisit) {
        this.visitMode.set(true);
        this.newPatientVisit.set(false);
        this.currentStep.set(2);
        this.showExistingPatientSearch.set(false);
        this.showNewPatientForm.set(true);
        this.patientApi.get(visitPatientId!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => {
            const patient = this.toKnownPatientRecord(response.data);
            this.selectedExistingPatient.set(patient);
            this.selectedExistingPatientId.set(patient.id);
            this.form.patchValue({
              firstName: patient.firstName, lastName: patient.lastName, mobile: patient.mobile,
              dob: patient.dob, gender: patient.gender, bloodGroup: patient.bloodGroup,
              email: patient.email, address: patient.address
            });
          },
          error: error => {
            this.registrationError.set(this.apiErrors.normalize(error).message);
            this.router.navigate(['/dashboard/patients', visitPatientId]);
          },
        });
        return;
      }
      this.visitMode.set(false);
      if (startNew) {
        this.currentStep.set(1);
        this.startNewPatientRegistration();
        return;
      }
      this.currentStep.set(1);
      if (!search) {
        this.startNewPatientRegistration();
        return;
      }
      this.showExistingPatientSearch.set(true);
      this.showNewPatientForm.set(true);
      this.searchExistingPatients(search);
    });

    // The custom date picker doesn't emit a native (change) event,
    // so recompute Age from the form control's value stream instead.
    this.form.get('dob')?.valueChanges.subscribe((dob) => {
      if (!dob) {
        this.ageDisplay.set('');
        this.ageParts.set(null);
        this.dobFormatted.set('');
        return;
      }

      const parts = this.flow.calcAgeParts(dob);
      this.ageParts.set(parts);
      this.ageDisplay.set(`${parts.years}y ${parts.months}m ${parts.days}d`);
      this.dobFormatted.set(this.formatDobDisplay(dob));
      this.ageTick.update(v => v ^ 1);
    });

    // Live character count for the Address textarea (Priority 10) —
    // keeps the operator aware of the remaining budget on a field
    // that's otherwise just a plain, unbounded-looking textarea.
    this.form.get('address')?.valueChanges.subscribe((val: string) => {
      this.addressLength.set((val || '').length);
    });

    // Registration progress summary — recompute whenever any Step 1
    // field changes, so the "N of M required fields complete" chip
    // stays live as the operator fills the form (Priority 22).
    this.updateStep1Progress();
    this.form.valueChanges.subscribe(() => this.updateStep1Progress());

    // Keep visit type and collection method in sync with the lab's selection rules.
    this.syncCollectionRules();
  }

  /** Walk-in is counter-only; home visits always require home collection. */
  setVisitType(type: 'Walk-in' | 'Appointment' | 'Home visit'): void {
    if (type === 'Walk-in') {
      this.form.patchValue({ visitType: type, collection: 'At lab counter' });
    } else if (type === 'Home visit') {
      this.form.patchValue({ visitType: type, collection: 'Home collection' });
    } else {
      this.form.patchValue({ visitType: type });
    }
    this.syncCollectionRules();
  }

  setCollectionType(type: 'At lab counter' | 'Home collection'): void {
    const visitType = this.form.get('visitType')?.value;
    if ((visitType === 'Walk-in' && type === 'Home collection') ||
        (visitType === 'Home visit' && type === 'At lab counter')) return;
    this.form.patchValue({ collection: type });
    this.syncCollectionRules();
  }

  private syncCollectionRules(): void {
    const visitType = this.form.get('visitType')?.value;
    const collection = this.form.get('collection')?.value;
    if (visitType === 'Walk-in' && collection !== 'At lab counter') {
      this.form.patchValue({ collection: 'At lab counter' }, { emitEvent: false });
    } else if (visitType === 'Home visit' && collection !== 'Home collection') {
      this.form.patchValue({ collection: 'Home collection' }, { emitEvent: false });
    }

    const homeCollection = this.form.get('collection')?.value === 'Home collection';
    ['collectionAddress', 'collectionDate', 'collectionTime'].forEach(name => {
      const control = this.form.get(name);
      if (!control) return;
      control.setValidators(homeCollection ? [Validators.required] : []);
      control.updateValueAndValidity({ emitEvent: false });
    });
  }

  // "2008-07-04" → "04 Jul 2008", used in the Age card's helper
  // text so the operator can see exactly which DOB the value was
  // derived from, without reformatting logic living in the template.
  private formatDobDisplay(dob: string): string {
    const d = new Date(dob);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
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

  // Grows a textarea to fit its content instead of showing a
  // tall, mostly-empty box (Address / Clinical notes / Medication).
  autoResize(evt: Event): void {
    const el = evt.target as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  // Icon for the gender shown in the Clinical step's patient recap —
  // mirrors the same mapping used on Billing/Test Order/Sample Collection
  // so the icon reads identically wherever gender appears in a patient
  // metadata row.
  genderIcon(): string {
    const g = (this.form.value.gender ?? '').toLowerCase();
    if (g === 'male')   return 'ti-gender-male';
    if (g === 'female') return 'ti-gender-female';
    return 'ti-gender-genderless';
  }

  /** Build the shared patient card model for the Clinical Information step.
   * New patients are represented as pending until the final save creates the master record.
   */
  clinicalPatientCard(): RegisteredPatient {
    const value = this.form.getRawValue();
    const existing = this.selectedExistingPatient();
    return {
      id: existing?.id ?? '',
      patientCode: existing?.patientCode,
      version: existing?.version,
      firstName: existing?.firstName ?? String(value.firstName ?? ''),
      lastName: existing?.lastName ?? String(value.lastName ?? ''),
      dob: existing?.dob ?? String(value.dob ?? ''),
      ageYears: this.flow.calcAge(existing?.dob ?? String(value.dob ?? '')),
      gender: existing?.gender ?? String(value.gender ?? 'Unknown'),
      bloodGroup: existing?.bloodGroup ?? String(value.bloodGroup ?? 'Unknown'),
      mobile: existing?.mobile ?? String(value.mobile ?? ''),
      email: existing?.email ?? String(value.email ?? ''),
      address: existing?.address ?? String(value.address ?? ''),
      refDoctor: String(value.refDoctor || 'Self / Walk-in'),
      visitType: String(value.visitType || 'Walk-in'),
      fasting: String(value.fasting || 'Unknown'),
      collection: String(value.collection || 'At lab counter'),
      clinicalNotes: String(value.clinicalNotes || ''),
      medications: String(value.medications || ''),
      collectionAddress: String(value.collectionAddress || ''),
      collectionDate: String(value.collectionDate || ''),
      collectionTime: String(value.collectionTime || ''),
      collectionInstructions: String(value.collectionInstructions || ''),
    };
  }

  clinicalPatientFlowLabel(): string {
    return this.selectedExistingPatient() ? 'Existing Patient' : 'New Patient';
  }

  // Counts how many of the Step 1 required fields currently hold a
  // non-empty value, powering the progress chip in the card header.
  private updateStep1Progress(): void {
    const filled = this.step1RequiredFields.filter(f => {
      const v = this.form.get(f)?.value;
      return v !== null && v !== undefined && String(v).trim() !== '';
    }).length;
    this.step1FilledCount.set(filled);
  }

  isInvalid(field: string): boolean {
    const c = this.form.get(field);
    return !!(c?.invalid && (c.dirty || c.touched));
  }

  isValidTouched(field: string): boolean {
    const c = this.form.get(field);
    return !!(c?.valid && (c.dirty || c.touched));
  }

  // Checks the mobile number against known patients and
  // surfaces a "possible duplicate" warning before the
  // operator proceeds to Test Order.
  onMobileChange(): void {
    this.duplicateDismissed.set(false);
    this.duplicateMatches.set([]);
    this.registrationError.set('');
    const requestId = ++this.mobileCheckRequestId;
    const value = this.form.getRawValue();
    const mobile = String(value.mobile ?? '').trim();
    if (!this.form.get('mobile')?.valid) {
      this.mobileCheckLoading.set(false);
      return;
    }

    this.mobileCheckLoading.set(true);
    const identityReady = !!String(value.firstName ?? '').trim()
      && !!String(value.lastName ?? '').trim()
      && !!String(value.dob ?? '').trim();

    const mobileMatches$ = this.patientApi.search({ query: mobile, limit: 50 });
    mobileMatches$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (requestId !== this.mobileCheckRequestId) return;
        const byMobile = (response.data?.items ?? [])
          .filter(patient => patient.mobile === mobile && patient.id !== this.selectedExistingPatientId());
        const applyMatches = (identityMatches: PatientDto[]) => {
          if (requestId !== this.mobileCheckRequestId) return;
          const combined = new Map<string, KnownPatientRecord>();
          [...byMobile, ...identityMatches].forEach(patient => {
            if (patient.id !== this.selectedExistingPatientId()) combined.set(patient.id, this.toKnownPatientRecord(patient));
          });
          this.duplicateMatches.set([...combined.values()]);
          this.mobileCheckLoading.set(false);
        };
        if (!identityReady) {
          applyMatches([]);
          return;
        }
        const sex = String(value.gender ?? '').toLowerCase();
        this.patientApi.duplicateCandidates({
          givenName: String(value.firstName ?? '').trim(),
          familyName: String(value.lastName ?? '').trim(),
          dateOfBirth: String(value.dob ?? ''),
          administrativeSex: sex === 'male' || sex === 'female' || sex === 'other' ? sex : 'unknown',
          excludePatientId: this.selectedExistingPatientId() ?? undefined,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: candidates => applyMatches(candidates.data ?? []),
          error: () => {
            if (requestId !== this.mobileCheckRequestId) return;
            this.mobileCheckLoading.set(false);
            this.registrationError.set('Unable to complete duplicate verification. Please retry before continuing.');
          },
        });
      },
      error: () => {
        if (requestId !== this.mobileCheckRequestId) return;
        this.mobileCheckLoading.set(false);
        this.registrationError.set('Unable to verify patient details against the patient register. Please retry before saving.');
      },
    });
  }

  dismissDuplicateWarning(): void {
    this.duplicateDismissed.set(true);
  }

  searchExistingPatients(query: string): void {
    const requestId = ++this.patientSearchRequestId;
    this.patientSearchQuery.set(query);
    this.searchAttempted.set(query.trim().length >= 2);
    this.selectedExistingPatient.set(null);
    this.selectedExistingPatientId.set(null);
    this.searchError.set('');
    const normalized = query.trim();
    if (normalized.length < 2) {
      this.patientSearchResults.set([]);
      this.searchLoading.set(false);
      return;
    }
    this.searchLoading.set(true);
    this.patientApi.search({ query: normalized, limit: 50 }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        if (requestId !== this.patientSearchRequestId) return;
        this.patientSearchResults.set((response.data?.items ?? []).map(patient => this.toKnownPatientRecord(patient)));
        this.searchLoading.set(false);
      },
      error: error => {
        if (requestId !== this.patientSearchRequestId) return;
        this.patientSearchResults.set([]);
        this.searchLoading.set(false);
        this.searchError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  setExistingPatientSearch(enabled: boolean): void {
    this.showExistingPatientSearch.set(enabled);
    if (enabled) {
      this.showNewPatientForm.set(!this.selectedExistingPatient());
      this.isEditingExistingPatient.set(false);
    } else if (this.selectedExistingPatient()) {
      this.startNewPatientRegistration();
    } else {
      this.showNewPatientForm.set(true);
      this.isEditingExistingPatient.set(false);
      this.patientSearchQuery.set('');
      this.patientSearchResults.set([]);
      this.searchAttempted.set(false);
    }
  }

  selectExistingPatient(patient: KnownPatientRecord): void {
    // Patient selection is read-only. Do not create a visit or enter Test Order.
    this.patientSearchRequestId++;
    this.searchLoading.set(false);
    this.router.navigate(['/dashboard/patients', patient.id]);
  }

  /** Open a read-only view without selecting the record or changing the form. */
  viewPatientDetails(patient: KnownPatientRecord): void {
    this.detailsPatient.set(patient);
  }

  closePatientDetails(): void {
    this.detailsPatient.set(null);
  }

  /** Return from the clinical recap to edit the selected existing patient's demographics. */
  editPatientFromClinical(): void {
    this.currentStep.set(1);
    if (this.selectedExistingPatient()) {
      this.editSelectedPatient();
      return;
    }
    // A new patient has not been persisted yet; return to the in-memory
    // demographics form without creating a patient master record.
    this.showExistingPatientSearch.set(false);
    this.showNewPatientForm.set(true);
  }

  /** Open the prefilled demographics form for the selected existing patient. */
  editSelectedPatient(): void {
    const patient = this.selectedExistingPatient();
    if (!patient) return;
    this.showExistingPatientSearch.set(false);
    this.isEditingExistingPatient.set(true);
    this.showNewPatientForm.set(true);
    this.form.patchValue({
      firstName: patient.firstName, lastName: patient.lastName, mobile: patient.mobile,
      dob: patient.dob, gender: patient.gender, bloodGroup: patient.bloodGroup,
      email: patient.email, address: patient.address
    });
    this.form.markAsPristine();
  }

  /** Persist existing-patient edits using the workbook row version returned by the API. */
  updateExistingPatient(): void {
    const fields = ['firstName', 'lastName', 'dob', 'gender', 'mobile'];
    fields.forEach(field => this.form.get(field)?.markAsTouched());
    if (fields.some(field => this.form.get(field)?.invalid)) return;

    const current = this.selectedExistingPatient();
    if (!current) return;
    this.registrationError.set('');
    this.saving.set(true);
    this.patientApi.update(current.id, this.toCreatePatientRequest(this.form.getRawValue()), current.version ?? 1).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        const updated = this.toKnownPatientRecord(response.data);
        this.selectedExistingPatient.set(updated);
        this.selectedExistingPatientId.set(updated.id);
        this.isEditingExistingPatient.set(false);
        this.showNewPatientForm.set(false);
        this.showExistingPatientSearch.set(true);
        this.patientSearchQuery.set(updated.patientCode || updated.id);
        this.searchAttempted.set(false);
        this.saving.set(false);
        this.router.navigate(['/dashboard/patients', updated.id]);
      },
      error: error => {
        this.saving.set(false);
        this.registrationError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  cancelExistingPatientEdit(): void {
    const patient = this.selectedExistingPatient();
    if (!patient) {
      this.clearExistingPatientSelection();
      return;
    }
    this.form.patchValue({
      firstName: patient.firstName, lastName: patient.lastName, mobile: patient.mobile,
      dob: patient.dob, gender: patient.gender, bloodGroup: patient.bloodGroup,
      email: patient.email, address: patient.address
    });
    this.isEditingExistingPatient.set(false);
    this.showNewPatientForm.set(false);
    this.showExistingPatientSearch.set(true);
  }

  startNewPatientRegistration(): void {
    this.visitMode.set(false);
    this.newPatientVisit.set(false);
    this.patientSearchRequestId++;
    this.mobileCheckRequestId++;
    this.searchLoading.set(false);
    this.showExistingPatientSearch.set(false);
    this.patientSearchQuery.set('');
    this.selectedExistingPatient.set(null);
    this.selectedExistingPatientId.set(null);
    this.patientSearchResults.set([]);
    this.showNewPatientForm.set(true);
    this.isEditingExistingPatient.set(false);
    this.searchAttempted.set(false);
    this.form.reset({
      firstName: '', lastName: '', dob: '', gender: '', bloodGroup: 'Unknown',
      mobile: '', email: '', address: '', refDoctor: 'Self / Walk-in',
      visitType: 'Walk-in', fasting: 'Unknown', collection: 'At lab counter',
      clinicalNotes: '', medications: '', collectionAddress: '',
      collectionDate: '', collectionTime: '', collectionInstructions: ''
    });
  }

  clearExistingPatientSelection(): void {
    this.patientSearchRequestId++;
    this.searchLoading.set(false);
    this.showExistingPatientSearch.set(true);
    this.selectedExistingPatient.set(null);
    this.selectedExistingPatientId.set(null);
    this.patientSearchQuery.set('');
    this.patientSearchResults.set([]);
    this.searchAttempted.set(false);
    this.showNewPatientForm.set(false);
    this.isEditingExistingPatient.set(false);
    this.form.reset({
      firstName: '', lastName: '', dob: '', gender: '', bloodGroup: 'Unknown',
      mobile: '', email: '', address: '', refDoctor: 'Self / Walk-in',
      visitType: 'Walk-in', fasting: 'Unknown', collection: 'At lab counter',
      clinicalNotes: '', medications: '', collectionAddress: '',
      collectionDate: '', collectionTime: '', collectionInstructions: ''
    });
  }

  // Validate step 1 fields before advancing
  nextStep(): void {
    const step1 = ['firstName', 'lastName', 'dob', 'gender', 'mobile'];
    step1.forEach(f => this.form.get(f)?.markAsTouched());
    const valid = step1.every(f => this.form.get(f)?.valid ?? true);
    if (!valid || this.mobileCheckLoading() || this.registrationError()) return;
    // A shared mobile number is allowed, but the operator must review
    // the matching family records and explicitly confirm a new person.
    if (this.duplicateMatches().length > 0 && !this.duplicateDismissed()) return;

    this.step1Saved.set(true);
    setTimeout(() => {
      this.step1Saved.set(false);
      this.currentStep.set(2);
    }, 550);
  }

  goBack(): void {
    if (this.visitMode() && this.selectedExistingPatient()) {
      this.router.navigate(['/dashboard/patients', this.selectedExistingPatient()!.id]);
      return;
    }
    if (this.currentStep() === 2) { this.currentStep.set(1); }
    else { this.router.navigate(['/dashboard/home']); }
  }

  // Keyboard-first navigation for high-volume receptionists:
  // Ctrl/Cmd+Enter advances or saves, Esc goes back/cancels.
  @HostListener('document:keydown', ['$event'])
  handleKeyboardShortcut(evt: KeyboardEvent): void {
    if (this.showSuccess()) return;
    if ((evt.ctrlKey || evt.metaKey) && evt.key === 'Enter') {
      evt.preventDefault();
      this.currentStep() === 1 && this.isEditingExistingPatient() ? this.updateExistingPatient() : this.saveAndContinue();
    } else if (evt.key === 'Escape') {
      evt.preventDefault();
      if (this.detailsPatient()) this.closePatientDetails();
      else this.goBack();
    }
  }

  saveAndContinue(): void {
    this.syncCollectionRules();
    if (this.duplicateMatches().length > 0 && !this.duplicateDismissed() && !this.selectedExistingPatient()) {
      this.saving.set(false);
      this.registrationError.set('Review the patients using this mobile number and confirm whether this is a different person.');
      return;
    }
    if (this.form.value.collection === 'Home collection') {
      const requiredFields = ['collectionAddress', 'collectionDate', 'collectionTime'];
      requiredFields.forEach(name => this.form.get(name)?.markAsTouched());
      if (requiredFields.some(name => this.form.get(name)?.invalid)) return;
    }

    this.registrationError.set('');
    this.saving.set(true);

    // Existing-patient visit mode creates only a visit for the selected patient.
    if (this.visitMode()) {
      const existing = this.selectedExistingPatient();
      if (!existing) {
        this.saving.set(false);
        this.registrationError.set('Select a patient before registering a visit.');
        return;
      }
      this.continueWithPatient(existing);
      return;
    }

    // A previous attempt may have created the patient but failed to create
    // the visit. Retry the visit with the same patient instead of creating
    // a duplicate patient record.
    if (this.pendingCreatedPatient) {
      this.continueWithPatient(this.pendingCreatedPatient);
      return;
    }

    const existing = this.selectedExistingPatient();
    if (existing) {
      this.saving.set(false);
      this.router.navigate(['/dashboard/patients', existing.id]);
      return;
    }

    // New-patient master creation is deliberately deferred until Step 2 is
    // complete and validated. Only then create the patient and its visit.
    const request = this.toCreatePatientRequest(this.form.getRawValue());
    const patientSignature = JSON.stringify(request);
    if (!this.pendingPatientKey || this.pendingPatientSignature !== patientSignature) {
      this.pendingPatientKey = this.idempotency.create();
      this.pendingPatientSignature = patientSignature;
    }
    this.patientApi.create(request, this.pendingPatientKey).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.pendingPatientKey = null;
        this.pendingPatientSignature = null;
        this.pendingCreatedPatient = response.data;
        this.newPatientVisit.set(true);
        this.continueWithPatient(response.data);
      },
      error: error => {
        this.saving.set(false);
        this.registrationError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  private toCreatePatientRequest(value: any): CreatePatientRequest {
    const sex = String(value.gender ?? '').toLowerCase();
    return {
      givenName: String(value.firstName ?? '').trim(),
      familyName: String(value.lastName ?? '').trim(),
      dateOfBirth: value.dob || '',
      administrativeSex: sex === 'male' || sex === 'female' || sex === 'other' ? sex : 'unknown',
      mobile: String(value.mobile ?? '').trim(),
      email: String(value.email ?? '').trim(),
      bloodGroup: value.bloodGroup || 'Unknown',
      address: String(value.address ?? '').trim(),
    };
  }

  private toKnownPatientRecord(patient: PatientDto): KnownPatientRecord {
    const gender = (patient.administrativeSex || 'unknown').toLowerCase();
    const firstName = patient.givenName || '';
    const lastName = patient.familyName || '';
    return {
      id: patient.id,
      patientCode: patient.patientCode,
      version: patient.version,
      name: `${firstName} ${lastName}`.trim(),
      firstName,
      lastName,
      mobile: patient.mobile || '',
      dob: patient.dateOfBirth || '',
      gender: gender === 'male' ? 'Male' : gender === 'female' ? 'Female' : gender === 'other' ? 'Other' : 'Unknown',
      bloodGroup: patient.bloodGroup || 'Unknown',
      email: patient.email || '',
      address: patient.address || '',
      registeredLabel: 'Excel patient master',
    };
  }

  private continueWithPatient(patient: PatientDto | KnownPatientRecord): void {
    const record = 'givenName' in patient ? this.toKnownPatientRecord(patient) : patient;
    const value = this.form.getRawValue();
    const visitRequest: CreateVisitRequest = {
      patientId: record.id,
      visitType: value.visitType || 'Walk-in',
      referringDoctor: value.refDoctor || 'Self / Walk-in',
      fastingStatus: value.fasting || 'Unknown',
      collectionMethod: value.collection || 'At lab counter',
      clinicalNotes: value.clinicalNotes || '',
      medications: value.medications || '',
      collectionAddress: value.collectionAddress || '',
      collectionDate: value.collectionDate || '',
      collectionTime: value.collectionTime || '',
      collectionInstructions: value.collectionInstructions || '',
    };

    const visitSignature = JSON.stringify(visitRequest);
    if (!this.pendingVisitKey || this.pendingVisitSignature !== visitSignature) {
      this.pendingVisitKey = this.idempotency.create();
      this.pendingVisitSignature = visitSignature;
    }
    this.visitApi.create(visitRequest, this.pendingVisitKey).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.pendingVisitKey = null;
        this.pendingVisitSignature = null;
        this.pendingCreatedPatient = null;
        const registered = this.flow.registerPatient({
          patientCode: record.patientCode,
          version: record.version,
          firstName: record.firstName,
          lastName: record.lastName,
          dob: record.dob,
          ageYears: this.flow.calcAge(record.dob),
          gender: record.gender,
          bloodGroup: record.bloodGroup,
          mobile: record.mobile,
          email: record.email,
          address: record.address,
          refDoctor: value.refDoctor || 'Self / Walk-in',
          visitType: value.visitType,
          fasting: value.fasting,
          collection: value.collection,
          clinicalNotes: value.clinicalNotes,
          medications: value.medications,
          collectionAddress: value.collectionAddress,
          collectionDate: value.collectionDate,
          collectionTime: value.collectionTime,
          collectionInstructions: value.collectionInstructions,
        }, record.id, response.data.id);

        this.saving.set(false);
        this.savedPatient.set(registered);
        this.showSuccess.set(true);
        this.countdown.set(3);
        this._timer = setInterval(() => {
          this.countdown.update(count => {
            if (count <= 1) {
              clearInterval(this._timer);
              this.router.navigate(['/dashboard/test-order']);
              return 0;
            }
            return count - 1;
          });
        }, 1000);
      },
      error: error => {
        this.saving.set(false);
        this.registrationError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  goToTestOrder(): void {
    clearInterval(this._timer);
    this.router.navigate(['/dashboard/test-order']);
  }

  ngOnDestroy(): void { clearInterval(this._timer); }
}
