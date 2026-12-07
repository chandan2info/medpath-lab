import { ApplicationRef, Component, ComponentRef, EnvironmentInjector, inject, ChangeDetectionStrategy, signal, computed, createComponent, Renderer2, OnDestroy } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { PatientDetailsDialogComponent } from './patient-details-dialog.component';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PatientFlowFacade, KnownPatientRecord } from '../test-order/data-access/patient-flow.facade';
import { StatusPillComponent } from '../../shared/components/status-pill/status-pill.component';
import { DashboardFacade } from '../dashboard/data-access/dashboard.facade';
import { UserSessionService } from '../../core/services/user-session.service';
import { PatientApiService, PatientDto } from '../patient-registration/data-access/patient-api.service';
import { ApiErrorService } from '../../core/http/api-error.service';
import type { Sample } from '../../shared/models/lis.models';

@Component({
  selector: 'app-lis-home',
  standalone: true,
  imports: [RouterLink, DatePipe, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lis-home.component.html',
  styleUrl: './lis-home.component.css',
})
export class LisHomeComponent implements OnDestroy {
  protected readonly dash = inject(DashboardFacade);
  protected readonly session = inject(UserSessionService);
  private readonly router = inject(Router);
  protected readonly patientFlow = inject(PatientFlowFacade);
  private readonly patientApi = inject(PatientApiService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly appRef = inject(ApplicationRef);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly renderer = inject(Renderer2);
  private readonly document = inject(DOCUMENT);
  private patientDetailsDialogRef?: ComponentRef<PatientDetailsDialogComponent>;
  protected readonly selectingPatientId = signal<string | null>(null);
  protected readonly patientSelectionError = signal('');
  protected readonly patientSearchError = signal('');
  private patientSearchRequestId = 0;

  protected readonly patientSearchQuery = signal('');
  protected readonly patientSearchResults = signal<KnownPatientRecord[]>([]);
  protected readonly searchAttempted = signal(false);

  protected today = signal(
    new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  );

  /** Derived worklist counts keep the dashboard badges in sync with the actual rows. */
  protected readonly statPendingCount = computed(
    () => this.dash.worklist().filter((sample) => sample.priority === 'stat').length
  );

  protected readonly criticalSampleCount = computed(
    () => this.dash.worklist().filter((sample) => sample.status === 'critical').length
  );

  protected readonly redAlertCount = computed(
    () => this.dash.alerts().filter((alert) => alert.level === 'red').length
  );

  /** Counts the current worklist by collection day; no synthetic activity values are added. */
  protected readonly weeklyActivity = computed(() => {
    const today = new Date();
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setHours(0, 0, 0, 0);
      date.setDate(today.getDate() - (6 - index));
      const key = date.toDateString();
      const count = this.dash.worklist().filter(sample => new Date(sample.collectedAt).toDateString() === key).length;
      return { label: date.toLocaleDateString('en-IN', { weekday: 'short' }), count, today: key === today.toDateString() };
    });
    const max = Math.max(1, ...days.map(day => day.count));
    return days.map(day => ({ ...day, height: day.count ? Math.max(12, (day.count / max) * 100) : 4 }));
  });

  searchPatients(query: string): void {
    this.patientSearchQuery.set(query);
    this.searchAttempted.set(query.trim().length >= 2);
    this.patientSearchError.set('');
    const normalized = query.trim();
    if (normalized.length < 2) {
      this.patientSearchResults.set([]);
      return;
    }
    const requestId = ++this.patientSearchRequestId;
    this.patientApi.search({ query: normalized, limit: 50 }).subscribe({
      next: response => {
        if (requestId !== this.patientSearchRequestId) return;
        this.patientSearchResults.set((response.data?.items ?? []).map(patient => this.toKnownPatientRecord(patient)));
      },
      error: () => {
        if (requestId !== this.patientSearchRequestId) return;
        this.patientSearchResults.set([]);
        this.patientSearchError.set('Patient search is unavailable. Check the local service and retry.');
      },
    });
  }

  private toKnownPatientRecord(patient: PatientDto): KnownPatientRecord {
    const gender = (patient.administrativeSex || 'unknown').toLowerCase();
    return {
      id: patient.id,
      patientCode: patient.patientCode,
      version: patient.version,
      name: `${patient.givenName} ${patient.familyName}`.trim(),
      firstName: patient.givenName,
      lastName: patient.familyName,
      mobile: patient.mobile || '',
      dob: patient.dateOfBirth || '',
      gender: gender === 'male' ? 'Male' : gender === 'female' ? 'Female' : gender === 'other' ? 'Other' : 'Unknown',
      bloodGroup: patient.bloodGroup || 'Unknown',
      email: patient.email || '',
      address: patient.address || '',
      registeredLabel: 'Excel patient master',
    };
  }

  clearPatientSearch(): void {
    this.patientSearchQuery.set('');
    this.patientSearchResults.set([]);
    this.searchAttempted.set(false);
  }

  viewPatientDetails(patient: KnownPatientRecord): void {
    this.closePatientDetails();
    const hostElement = this.renderer.createElement('app-patient-details-dialog') as HTMLElement;
    this.renderer.appendChild(this.document.body, hostElement);

    const dialogRef = createComponent(PatientDetailsDialogComponent, {
      environmentInjector: this.environmentInjector,
      hostElement,
    });
    this.appRef.attachView(dialogRef.hostView);
    dialogRef.setInput('patient', patient);
    dialogRef.instance.closed.subscribe(() => this.closePatientDetails());
    this.patientDetailsDialogRef = dialogRef;
  }

  closePatientDetails(): void {
    if (!this.patientDetailsDialogRef) return;
    this.appRef.detachView(this.patientDetailsDialogRef.hostView);
    this.patientDetailsDialogRef.destroy();
    this.patientDetailsDialogRef = undefined;
  }

  ngOnDestroy(): void {
    this.closePatientDetails();
  }

  selectPatient(patient: KnownPatientRecord): void {
    // Selecting a patient is a read-only navigation action. A visit is created
    // only after the operator explicitly confirms New Visit from Patient Overview.
    this.patientSelectionError.set('');
    this.router.navigate(['/dashboard/patients', patient.id]);
  }

  /** Open a specimen from the dashboard worklist with status-aware queue context. */
  openSampleInTracking(sample: Sample): void {
    this.router.navigate(['/dashboard/tracking'], {
      queryParams: { source: 'workflow', sampleId: sample.id },
    });
  }

  alertDotClass(level: 'red' | 'amber' | 'teal'): string {
    return `alert-dot alert-dot--${level}`;
  }
}
