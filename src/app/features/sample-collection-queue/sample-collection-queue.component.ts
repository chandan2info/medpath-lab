import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PatientHistoryFacade, HistoryPatientRecord, HistoryVisitRecord } from '../patient-history/data-access/patient-history.facade';
import { PatientFlowFacade, RegisteredPatient } from '../test-order/data-access/patient-flow.facade';
import { Priority } from '../../shared/models/lis.models';

type CollectionTab = 'to-collect' | 'in-collection' | 'collected';
type CollectionFilter = 'all' | CollectionTab;
interface QueueRow {
  visitId: string; visitCode: string; orderId: string; testIds: string[]; patient: RegisteredPatient; patientId: string;
  patientName: string; age: string; gender: string; tests: string[];
  priority: Priority; paidAmount: number; registeredAt: string; collectionState: CollectionTab;
}
@Component({
  selector: 'app-sample-collection-queue',
  standalone: true,
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sample-collection-queue.component.html',
  styleUrl: './sample-collection-queue.component.css',
})
export class SampleCollectionQueueComponent implements OnInit {
  readonly history = inject(PatientHistoryFacade);
  private readonly flow = inject(PatientFlowFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly fromBilling = this.route.snapshot.queryParamMap.get('source') === 'billing';
  readonly activeTab = signal<CollectionFilter>(this.fromBilling ? 'to-collect' : 'all');
  readonly search = signal('');

  ngOnInit(): void {
    this.history.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => undefined });
  }

  readonly rows = computed<QueueRow[]>(() => this.history.patients().flatMap(patient =>
    patient.visits.flatMap(visit => {
      const paidAmount = visit.invoiceRecord?.amountReceived ?? 0;
      const eligible = !!visit.invoiceRecord && paidAmount >= Math.min(100, visit.invoiceRecord.total);
      if (!eligible) return [];
      const collectionState: CollectionTab = visit.sampleId ? 'collected' : 'to-collect';
      const registered: RegisteredPatient = {
        id: patient.id, patientCode: patient.patientCode, firstName: patient.firstName, lastName: patient.lastName,
        dob: patient.dob, ageYears: patient.age ? String(patient.age) : '', gender: patient.sex,
        bloodGroup: patient.bloodGroup, mobile: patient.mobile, email: patient.email, address: patient.address,
        refDoctor: visit.refDoctor, visitType: visit.visitType, fasting: visit.fastingStatus,
        collection: 'At lab counter', clinicalNotes: '', medications: '',
      };
      return [{
        visitId: visit.visitId, visitCode: visit.visitCode, orderId: visit.orderId, testIds: visit.testIds, patient: registered, patientId: patient.id,
        patientName: patient.name, age: patient.age ? String(patient.age) : '', gender: patient.sex,
        tests: visit.tests, priority: (visit.priority === 'urgent' || visit.priority === 'stat' ? visit.priority : 'routine') as Priority,
        paidAmount, registeredAt: visit.dateValue, collectionState,
      }];
    })
  ).sort((a,b) => b.registeredAt.localeCompare(a.registeredAt)));

  readonly filteredRows = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.rows().filter(row =>
      (this.activeTab() === 'all' || row.collectionState === this.activeTab()) &&
      (!query || [row.patientName,row.patientId,row.visitId,row.visitCode,...row.tests].some(value => value.toLowerCase().includes(query)))
    );
  });
  readonly allCount = computed(() => this.rows().length);
  readonly toCollectCount = computed(() => this.rows().filter(row => row.collectionState === 'to-collect').length);
  readonly inCollectionCount = computed(() => this.rows().filter(row => row.collectionState === 'in-collection').length);
  readonly collectedCount = computed(() => this.rows().filter(row => row.collectionState === 'collected').length);

  setTab(tab: CollectionFilter): void { this.activeTab.set(tab); }

  reload(): void {
    this.history.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => undefined });
  }
  openCollection(row: QueueRow): void {
    if (!this.flow.restoreBackendWorkflow(row.patient, row.visitId, row.orderId, row.testIds, row.priority, row.paidAmount)) return;
    void this.router.navigate(['/dashboard/collection', row.visitId]);
  }
}
