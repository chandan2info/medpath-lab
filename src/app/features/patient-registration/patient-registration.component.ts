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
import { PatientApiService, PatientDto } from './data-access/patient-api.service';
import { HttpErrorResponse } from '@angular/common/http';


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
  private readonly patientApi = inject(PatientApiService);
  protected readonly flow = inject(PatientFlowFacade);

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
  apiError      = signal('');
  showSuccess   = signal(false);
  savedPatient  = signal<RegisteredPatient | null>(null);
  countdown     = signal(3);
  showWorkflowSelection = signal(false);

  // Duplicate-patient detection (Personal Details step)
  duplicateMatch  = signal<KnownPatientRecord | null>(null);
  duplicateDismissed = signal(false);
  patientSearchQuery = signal('');
  patientSearchResults = signal<KnownPatientRecord[]>([]);
  showExistingPatientSearch = signal(false);
  selectedExistingPatientId = signal<string | null>(null);
  selectedExistingPatient = signal<KnownPatientRecord | null>(null);
  showNewPatientForm = signal(false);
  isEditingExistingPatient = signal(false);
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
      if (startNew) {
        this.currentStep.set(1);
        this.startNewPatientRegistration();
        return;
      }
      this.currentStep.set(1);
      if (!search) {
        this.showWorkflowSelection.set(true);
        this.showExistingPatientSearch.set(false);
        this.showNewPatientForm.set(false);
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

      const age = this.flow.calcAge(dob);
      this.ageDisplay.set(`${age}`);
      this.ageParts.set(this.flow.calcAgeParts(dob));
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
    const mobile = String(this.form.value.mobile ?? '');
    if (!this.form.get('mobile')?.valid) {
      this.duplicateMatch.set(null);
      return;
    }
    this.patientApi.search({ query: mobile, limit: 5 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const match = response.data.items.find(patient => patient.mobile === mobile && patient.id !== this.selectedExistingPatientId());
          this.duplicateMatch.set(match ? this.toKnownPatient(match) : null);
        },
        error: () => this.apiError.set('Patient records could not be checked. Confirm the backend is running and try again.')
      });
  }

  dismissDuplicateWarning(): void {
    this.duplicateDismissed.set(true);
  }

  searchExistingPatients(query: string): void {
    this.patientSearchQuery.set(query);
    this.searchAttempted.set(query.trim().length >= 2);
    this.selectedExistingPatient.set(null);
    this.selectedExistingPatientId.set(null);
    if (query.trim().length < 2) {
      this.patientSearchResults.set([]);
      return;
    }
    this.patientApi.search({ query: query.trim(), limit: 25 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => this.patientSearchResults.set(response.data.items.map(patient => this.toKnownPatient(patient))),
        error: () => {
          this.patientSearchResults.set([]);
          this.apiError.set('Patient search failed. Check the local backend connection and retry.');
        }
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
    this.showExistingPatientSearch.set(true);
    this.selectedExistingPatient.set(patient);
    this.selectedExistingPatientId.set(patient.id);
    this.searchAttempted.set(false);
    this.showNewPatientForm.set(false);
    this.form.patchValue({
      firstName: patient.firstName, lastName: patient.lastName, mobile: patient.mobile,
      dob: patient.dob, gender: patient.gender, bloodGroup: patient.bloodGroup,
      email: patient.email, address: patient.address
    });
    this.duplicateMatch.set(null);
    this.duplicateDismissed.set(true);
    this.patientSearchResults.set([]);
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
    if (!this.selectedExistingPatient()) return;
    this.currentStep.set(1);
    this.editSelectedPatient();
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

  /** Apply edited demographic values to the selected patient summary. */
  updateExistingPatient(): void {
    const fields = ['firstName', 'lastName', 'dob', 'gender', 'mobile'];
    fields.forEach(field => this.form.get(field)?.markAsTouched());
    if (fields.some(field => this.form.get(field)?.invalid)) return;

    const current = this.selectedExistingPatient();
    if (!current) return;
    const v = this.form.getRawValue();
    const updated: KnownPatientRecord = {
      ...current,
      firstName: v.firstName,
      lastName: v.lastName,
      name: `${v.firstName} ${v.lastName}`.trim(),
      mobile: v.mobile,
      dob: v.dob,
      gender: v.gender,
      bloodGroup: v.bloodGroup,
      email: v.email,
      address: v.address
    };
    this.selectedExistingPatient.set(updated);
    this.selectedExistingPatientId.set(updated.id);
    this.isEditingExistingPatient.set(false);
    this.showNewPatientForm.set(false);
    this.showExistingPatientSearch.set(true);
    this.patientSearchQuery.set(updated.id);
    this.searchAttempted.set(false);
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

  chooseNewPatientWorkflow(): void {
    this.showWorkflowSelection.set(false);
    this.currentStep.set(1);
    this.startNewPatientRegistration();
  }

  chooseExistingPatientWorkflow(): void {
    this.showWorkflowSelection.set(false);
    this.currentStep.set(1);
    this.clearExistingPatientSelection();
  }

  startNewPatientRegistration(): void {
    this.showWorkflowSelection.set(false);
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
    if (!valid) return;

    this.step1Saved.set(true);
    setTimeout(() => {
      this.step1Saved.set(false);
      this.currentStep.set(2);
    }, 550);
  }

  goBack(): void {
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
      this.currentStep() === 1 ? this.nextStep() : this.saveAndContinue();
    } else if (evt.key === 'Escape') {
      evt.preventDefault();
      if (this.detailsPatient()) this.closePatientDetails();
      else this.goBack();
    }
  }

  saveAndContinue(): void {
    this.apiError.set('');
    this.syncCollectionRules();
    if (this.form.value.collection === 'Home collection') {
      const requiredFields = ['collectionAddress', 'collectionDate', 'collectionTime'];
      requiredFields.forEach(name => this.form.get(name)?.markAsTouched());
      if (requiredFields.some(name => this.form.get(name)?.invalid)) return;
    }
    const required = ['firstName', 'lastName', 'dob', 'gender', 'mobile'];
    required.forEach(name => this.form.get(name)?.markAsTouched());
    if (required.some(name => this.form.get(name)?.invalid)) return;
    const v = this.form.getRawValue();
    const request = {
      givenName: String(v.firstName).trim(), familyName: String(v.lastName).trim(),
      dateOfBirth: v.dob, administrativeSex: this.toAdministrativeSex(v.gender),
      mobile: String(v.mobile).trim(), email: v.email || '',
      bloodGroup: v.bloodGroup || 'Unknown', address: v.address || ''
    };
    this.saving.set(true);
    const selected = this.selectedExistingPatient();
    const save$ = selected ? this.patientApi.update(selected.id, request, selected.version ?? 1) : this.patientApi.create(request);
    save$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        const saved = response.data;
        const patient = this.flow.registerPatient({
          firstName: saved.givenName, lastName: saved.familyName, dob: saved.dateOfBirth ?? '',
          ageYears: this.flow.calcAge(saved.dateOfBirth ?? ''), gender: this.toDisplayGender(saved.administrativeSex),
          bloodGroup: saved.bloodGroup ?? 'Unknown', mobile: saved.mobile ?? '', email: saved.email ?? '', address: saved.address ?? '',
          refDoctor: v.refDoctor || 'Self / Walk-in', visitType: v.visitType, fasting: v.fasting, collection: v.collection,
          clinicalNotes: v.clinicalNotes, medications: v.medications, collectionAddress: v.collectionAddress,
          collectionDate: v.collectionDate, collectionTime: v.collectionTime, collectionInstructions: v.collectionInstructions
        }, saved.id, false);
        this.saving.set(false); this.savedPatient.set(patient); this.showSuccess.set(true);
        this._timer = setInterval(() => {
          this.countdown.update(value => {
            if (value <= 1) { clearInterval(this._timer); this.router.navigate(['/dashboard/test-order']); return 0; }
            return value - 1;
          });
        }, 1000);
      },
      error: error => { this.saving.set(false); this.apiError.set(this.patientApiError(error)); }
    });
  }

  private toKnownPatient(patient: PatientDto): KnownPatientRecord {
    return { id: patient.id, name: [patient.givenName, patient.familyName].join(' ').trim(),
      firstName: patient.givenName, lastName: patient.familyName, mobile: patient.mobile ?? '',
      dob: patient.dateOfBirth ?? '', gender: this.toDisplayGender(patient.administrativeSex),
      bloodGroup: patient.bloodGroup ?? 'Unknown', email: patient.email ?? '', address: patient.address ?? '',
      registeredLabel: patient.patientCode, version: patient.version };
  }

  private toAdministrativeSex(value: string): PatientDto['administrativeSex'] {
    const normalized = String(value ?? '').toLowerCase();
    if (normalized === 'female' || normalized === 'male' || normalized === 'other') return normalized;
    return 'unknown';
  }

  private toDisplayGender(value?: string): string {
    if (value === 'female') return 'Female'; if (value === 'male') return 'Male';
    if (value === 'other') return 'Other'; return 'Unknown';
  }

  private patientApiError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 409) return 'A patient with this mobile number already exists, or the record changed. Search and select the latest record.';
      if (error.status === 400) return 'Some patient details are invalid. Review the fields and try again.';
      if (error.status === 401 || error.status === 403) return 'Your session or patient-registration permission is missing. Sign in again or contact the administrator.';
      if (error.status === 0 || error.status >= 500) return 'Could not save to the local patient workbook. Check the backend and MedPath_Data folder permissions.';
    }
    return 'Patient could not be saved. Please retry.';
  }
  goToTestOrder(): void {
    clearInterval(this._timer);
    this.router.navigate(['/dashboard/test-order']);
  }

  ngOnDestroy(): void { clearInterval(this._timer); }
}
