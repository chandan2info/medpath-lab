import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PatientApiService, PatientDto } from '../patient-registration/data-access/patient-api.service';
import { VisitApiService, VisitDto } from '../patient-registration/data-access/visit-api.service';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { OrderApiService } from '../test-order/data-access/order-api.service';
import { ApiErrorService } from '../../core/http/api-error.service';

type VisitFilter = 'all' | 'open' | 'completed';

@Component({
  selector: 'app-patient-overview',
  standalone: true,
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patient-overview.component.html',
  styleUrl: './patient-overview.component.css',
})
export class PatientOverviewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly patients = inject(PatientApiService);
  private readonly visitsApi = inject(VisitApiService);
  private readonly flow = inject(PatientFlowFacade);
  private readonly orders = inject(OrderApiService);
  private readonly errors = inject(ApiErrorService);

  readonly patient = signal<PatientDto | null>(null);
  readonly visits = signal<VisitDto[]>([]);
  readonly filter = signal<VisitFilter>('all');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly patientId = signal('');

  readonly filteredVisits = computed(() => {
    const items = this.visits();
    const filter = this.filter();
    if (filter === 'open') return items.filter(v => v.status !== 'completed');
    if (filter === 'completed') return items.filter(v => v.status === 'completed');
    return items;
  });
  readonly openCount = computed(() => this.visits().filter(v => v.status !== 'completed').length);
  readonly completedCount = computed(() => this.visits().filter(v => v.status === 'completed').length);
  readonly fullName = computed(() => {
    const p = this.patient();
    return p ? `${p.givenName} ${p.familyName}`.trim() : '';
  });
  readonly age = computed(() => {
    const dob = this.patient()?.dateOfBirth;
    return dob ? this.flow.formatAgeBreakdown(dob) : 'Not recorded';
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('patientId') || '';
      if (!id) {
        this.router.navigate(['/dashboard/home']);
        return;
      }
      this.patientId.set(id);
      this.load(id);
    });
  }

  load(id = this.patientId()): void {
    if (!id) return;
    this.loading.set(true);
    this.error.set('');
    this.patients.get(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        this.patient.set(response.data);
        this.visitsApi.byPatient(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: visitResponse => {
            this.visits.set([...(visitResponse.data?.items ?? [])].sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
            this.loading.set(false);
          },
          error: err => {
            this.visits.set([]);
            this.loading.set(false);
            this.error.set(this.errors.normalize(err).message);
          },
        });
      },
      error: err => {
        this.patient.set(null);
        this.loading.set(false);
        this.error.set(this.errors.normalize(err).message);
      },
    });
  }

  startNewVisit(): void {
    if (!this.patient()) return;
    this.router.navigate(['/dashboard/patients', this.patientId(), 'visits', 'new']);
  }

  resumeVisit(visit: VisitDto): void {
    const patient = this.patient();
    if (!patient) return;
    const registeredPatient = {
      id: patient.id, patientCode: patient.patientCode, version: patient.version,
      firstName: patient.givenName, lastName: patient.familyName,
      dob: patient.dateOfBirth || '', ageYears: patient.dateOfBirth ? this.flow.calcAge(patient.dateOfBirth) : '',
      gender: patient.administrativeSex === 'male' ? 'Male' : patient.administrativeSex === 'female' ? 'Female' : patient.administrativeSex === 'other' ? 'Other' : 'Unknown',
      bloodGroup: patient.bloodGroup || 'Unknown', mobile: patient.mobile || '',
      email: patient.email || '', address: patient.address || '',
      refDoctor: visit.referringDoctor || 'Self / Walk-in', visitType: visit.visitType,
      fasting: visit.fastingStatus || 'Unknown', collection: visit.collectionMethod,
      clinicalNotes: visit.clinicalNotes || '', medications: visit.medications || '',
      collectionAddress: visit.collectionAddress || '', collectionDate: visit.collectionDate || '',
      collectionTime: visit.collectionTime || '', collectionInstructions: visit.collectionInstructions || '',
    };
    this.orders.byVisit(visit.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        const order = [...(response.data?.items ?? [])]
          .filter(item => !['cancelled', 'deleted'].includes(item.status.toLowerCase()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (!order) {
          this.flow.registerPatient(registeredPatient, patient.id, visit.id);
          this.router.navigate(['/dashboard/test-order']);
          return;
        }
        this.flow.restoreBackendWorkflow(registeredPatient, visit.id, order.id, order.testIds, order.priority, 0);
        const destination = visit.status === 'in-lab' ? ['/dashboard/tracking']
          : visit.status === 'billed' ? ['/dashboard/collection', visit.id]
          : order.status === 'draft' ? ['/dashboard/test-order']
          : ['/dashboard/billing/new'];
        if (visit.status === 'completed') this.router.navigate(['/dashboard/patients', patient.id]);
        else this.router.navigate(destination);
      },
      error: error => this.error.set(this.errors.normalize(error).message),
    });
  }

  statusLabel(status: VisitDto['status']): string {
    return status === 'in-lab' ? 'In Progress' : status.charAt(0).toUpperCase() + status.slice(1);
  }

  editPatient(): void {
    this.router.navigate(['/dashboard/registration'], { queryParams: { patientId: this.patientId(), edit: 'true' } });
  }
}
