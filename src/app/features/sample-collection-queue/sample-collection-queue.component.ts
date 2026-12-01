import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { LabWorkflowFacade } from '../workflow/data-access/lab-workflow.facade';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';

type CollectionTab = 'to-collect' | 'in-collection' | 'collected';
type CollectionFilter = 'all' | CollectionTab;
interface QueueRow {
  visitId: string; patientId: string; patientName: string; age: string; gender: string;
  tests: string[]; registeredAt: string; collectionState: CollectionTab;
}
@Component({
  selector: 'app-sample-collection-queue',
  standalone: true,
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sample-collection-queue.component.html',
  styleUrl: './sample-collection-queue.component.css',
})
export class SampleCollectionQueueComponent {
  private readonly workflow = inject(LabWorkflowFacade);
  private readonly flow = inject(PatientFlowFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly fromBilling = this.route.snapshot.queryParamMap.get('source') === 'billing';
  readonly activeTab = signal<CollectionFilter>(this.fromBilling ? 'to-collect' : 'all');
  readonly search = signal('');

  readonly rows = computed<QueueRow[]>(() => {
    const visits = this.workflow.visits();
    const orders = this.workflow.orders();
    const invoices = this.workflow.invoices();
    const samples = this.workflow.samples();
    const drafts = this.flow.orderDrafts();
    return visits.flatMap(visit => {
      const order = orders.find(item => item.visitId === visit.id);
      if (!order) return [];
      const invoice = invoices.find(item => item.orderId === order.id);
      if (!invoice || invoice.amountReceived < Math.min(100, invoice.total)) return [];
      const draft = drafts.find(item => item.patientId === visit.patientId &&
        item.testIds.length > 0 && item.testIds.every(id => order.testIds.includes(id)));
      if (!draft) return [];
      const sample = samples.find(item => item.visitId === visit.id);
      const collectionState: CollectionTab = sample ? 'collected' : visit.collectionStartedAt ? 'in-collection' : 'to-collect';
      return [{
        visitId: visit.id, patientId: visit.patientId, patientName: visit.patientName,
        age: draft.patient.ageYears || '', gender: draft.patient.gender || '',
        tests: order.testIds, registeredAt: visit.createdAt, collectionState,
      }];
    }).sort((a,b) => b.registeredAt.localeCompare(a.registeredAt));
  });

  readonly filteredRows = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.rows().filter(row =>
      (this.activeTab() === 'all' || row.collectionState === this.activeTab()) &&
      (!query || [row.patientName,row.patientId,row.visitId,...row.tests].some(v => v.toLowerCase().includes(query)))
    );
  });
  readonly allCount = computed(() => this.rows().length);
  readonly toCollectCount = computed(() => this.rows().filter(r => r.collectionState === 'to-collect').length);
  readonly inCollectionCount = computed(() => this.rows().filter(r => r.collectionState === 'in-collection').length);
  readonly collectedCount = computed(() => this.rows().filter(r => r.collectionState === 'collected').length);

  setTab(tab: CollectionFilter): void { this.activeTab.set(tab); }
  openCollection(row: QueueRow): void {
    if (!this.flow.restoreVisitWorkflow(row.visitId)) return;
    this.workflow.startCollection(row.visitId);
    void this.router.navigate(['/dashboard/collection', row.visitId]);
  }
}