import { Component, inject, ChangeDetectionStrategy, signal, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PatientFlowFacade, KnownPatientRecord } from '../test-order/data-access/patient-flow.facade';
import { KpiCardComponent } from '../../shared/components/kpi-card/kpi-card.component';
import { StatusPillComponent } from '../../shared/components/status-pill/status-pill.component';
import { DashboardFacade } from '../dashboard/data-access/dashboard.facade';
import { UserSessionService } from '../../core/services/user-session.service';

@Component({
  selector: 'app-lis-home',
  standalone: true,
  imports: [RouterLink, DatePipe, KpiCardComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lis-home.component.html',
  styleUrl: './lis-home.component.css',
})
export class LisHomeComponent {
  protected readonly dash = inject(DashboardFacade);
  protected readonly session = inject(UserSessionService);
  private readonly router = inject(Router);
  protected readonly patientFlow = inject(PatientFlowFacade);

  protected readonly patientSearchQuery = signal('');
  protected readonly patientSearchResults = signal<KnownPatientRecord[]>([]);
  protected readonly searchAttempted = signal(false);
  protected readonly detailsPatient = signal<KnownPatientRecord | null>(null);

  protected today = signal(
    new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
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
      return { label: date.toLocaleDateString('en-IN', { weekday: 'short' }), count };
    });
    const max = Math.max(1, ...days.map(day => day.count));
    return days.map(day => ({ ...day, height: day.count ? Math.max(12, (day.count / max) * 100) : 4 }));
  });

  searchPatients(query: string): void {
    this.patientSearchQuery.set(query);
    this.searchAttempted.set(query.trim().length >= 2);
    this.patientSearchResults.set(this.patientFlow.searchPatients(query));
  }

  clearPatientSearch(): void {
    this.patientSearchQuery.set('');
    this.patientSearchResults.set([]);
    this.searchAttempted.set(false);
  }

  viewPatientDetails(patient: KnownPatientRecord): void {
    this.detailsPatient.set(patient);
  }

  closePatientDetails(): void {
    this.detailsPatient.set(null);
  }

  selectPatient(patient: KnownPatientRecord): void {
    this.patientFlow.registerPatient({
      firstName: patient.firstName,
      lastName: patient.lastName,
      dob: patient.dob || '',
      ageYears: patient.dob ? this.patientFlow.calcAge(patient.dob) : '',
      gender: patient.gender || 'Not recorded',
      bloodGroup: patient.bloodGroup || 'Unknown',
      mobile: patient.mobile || '',
      email: patient.email || '',
      address: patient.address || '',
      refDoctor: 'Self / Walk-in',
      visitType: 'Walk-in',
      fasting: 'Unknown',
      collection: 'At lab counter',
      clinicalNotes: '',
      medications: '',
    }, patient.id);
    this.router.navigate(['/dashboard/test-order']);
  }

  alertDotClass(level: 'red' | 'amber' | 'teal'): string {
    return `alert-dot alert-dot--${level}`;
  }
}
