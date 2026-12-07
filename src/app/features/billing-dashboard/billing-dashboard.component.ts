import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, DestroyRef } from '@angular/core';
import { CurrencyPipe, DatePipe, NgClass, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BillingApiService, CollectionPaymentPolicyDto, InvoiceDto } from '../billing/data-access/billing-api.service';
import { OrderApiService } from '../test-order/data-access/order-api.service';
import { SpecimenApiService, SpecimenDto } from '../specimens/data-access/specimen-api.service';
import { ReportsApiService } from '../reports/data-access/reports-api.service';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { IdempotencyKeyService } from '../../core/http/idempotency-key.service';
import { ApiErrorService } from '../../core/http/api-error.service';
import { PatientApiService } from '../patient-registration/data-access/patient-api.service';
import { VisitApiService } from '../patient-registration/data-access/visit-api.service';
import { HttpLoadingService } from '../../core/http/http-loading.service';

type BillingView = 'overview' | 'outstanding' | 'invoices';
type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';
type PaymentFilter = 'all' | 'paid' | 'partial' | 'unpaid';
type DateFilter = 'all' | '7' | '30';

interface BillingInvoice {
  id: string;
  backendId: string;
  version: number;
  total: number;
  amountReceived: number;
  balanceDue: number;
  status: InvoiceDto['status'];
  payments: never[];
}
interface BillingRow {
  invoice: BillingInvoice;
  patientName: string;
  patientCode: string;
  orderId: string;
  visitId: string;
  patientId: string;
  sampleId?: string;
  tests: string[];
  reportCount: number;
  readyReportCount: number;
  reportIds: string[];
  reportVersions: number[];
  createdAt: string;
  collectionEligible: boolean;
  collectionMinimumPayment: number;
}

@Component({
  selector: 'app-billing-dashboard',
  standalone: true,
  imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe, NgClass, TitleCasePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-dashboard.component.html',
  styleUrl: './billing-dashboard.component.css'
})
export class BillingDashboardComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly patientApi = inject(PatientApiService);
  private readonly visitApi = inject(VisitApiService);
  private readonly billingApi = inject(BillingApiService);
  private readonly orderApi = inject(OrderApiService);
  private readonly specimenApi = inject(SpecimenApiService);
  private readonly reportsApi = inject(ReportsApiService);
  private readonly flow = inject(PatientFlowFacade);
  private readonly idempotency = inject(IdempotencyKeyService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly httpLoading = inject(HttpLoadingService);

  readonly activeView = signal<BillingView>('overview');
  readonly query = signal('');
  readonly paymentFilter = signal<PaymentFilter>('all');
  readonly dateFilter = signal<DateFilter>('30');
  readonly currentPage = signal(1);
  readonly pageSize = 8;
  readonly rows = signal<BillingRow[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly selectedRow = signal<BillingRow | null>(null);
  readonly selectedSample = signal<SpecimenDto | null>(null);
  readonly pendingDelete = signal<BillingRow | null>(null);
  readonly paymentAmount = signal(0);
  readonly paymentMode = signal<PaymentMode>('cash');
  readonly feedback = signal('');
  readonly savingPayment = signal(false);
  readonly savingAction = signal(false);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('view') === 'outstanding') {
      this.activeView.set('outstanding');
      this.paymentFilter.set('all');
      this.dateFilter.set('all');
      const invoice = params.get('invoice');
      if (invoice) this.query.set(invoice);
    }
    this.refresh();
  }

  refresh(): void {
    this.httpLoading.beginAction('Refreshing billing information…');
    this.loading.set(true);
    this.loadError.set('');
    forkJoin({
      invoices: this.billingApi.invoices(undefined, 100),
      collectionPolicy: this.billingApi.collectionPaymentPolicy(),
      orders: this.orderApi.placed(),
      samples: this.specimenApi.queue({ limit: 100 }),
      reports: this.reportsApi.list({ limit: 100 }),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.loading.set(false);
      this.httpLoading.endAction();
    })).subscribe({
      next: data => {
        const reports = data.reports.data.items;
        const orders = data.orders.data.items;
        const samples = data.samples.data.items;
        const baseRows: BillingRow[] = data.invoices.data.items
          .filter(invoice => invoice.status !== 'void')
          .map(invoice => {
            const order = orders.find(item => item.id === invoice.orderId);
            const sample = samples.find(item => item.orderId === invoice.orderId);
            const linkedReports = reports.filter(report =>
              report.orderId === invoice.orderId || (!!sample && report.sampleId === sample.id));
            const tests = (order?.testIds ?? sample?.testIds ?? []).map(id =>
              this.flow.allTests.find(test => test.id === id)?.name ?? id);
            return {
              invoice: {
                id: invoice.invoiceNumber,
                backendId: invoice.id,
                version: invoice.version,
                total: invoice.totalPaise / 100,
                amountReceived: invoice.paidPaise / 100,
                balanceDue: invoice.balancePaise / 100,
                status: invoice.status,
                payments: [],
              },
              patientName: sample?.patientName || invoice.patientName || order?.patientName || 'Patient details unavailable',
              patientCode: sample?.patientCode || invoice.patientCode || order?.patientCode || 'Patient code unavailable',
              orderId: invoice.orderId,
              visitId: order?.visitId ?? '',
              patientId: order?.patientId ?? '',
              sampleId: sample?.id,
              tests,
              reportCount: linkedReports.length,
              readyReportCount: linkedReports.filter(report => report.status === 'generated').length,
              reportIds: linkedReports.filter(report => report.status === 'generated').map(report => report.id),
              reportVersions: linkedReports.filter(report => report.status === 'generated').map(report => report.version),
              createdAt: order?.createdAt ?? '',
              collectionEligible: invoice.totalPaise > 0 && invoice.paidPaise >= this.minimumCollectionPayment(invoice.totalPaise, data.collectionPolicy.data),
              collectionMinimumPayment: this.minimumCollectionPayment(invoice.totalPaise, data.collectionPolicy.data) / 100,
            };
          });
        this.rows.set(baseRows.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')));
      },
      error: error => {
        this.loadError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  private minimumCollectionPayment(invoiceTotalPaise: number, policy: CollectionPaymentPolicyDto): number {
    if (invoiceTotalPaise <= 0) return 0;
    let required = 0;
    if (policy.method === 'PERCENTAGE') {
      required = Math.max(policy.minimumFloorPaise ?? 0,
        Math.ceil(invoiceTotalPaise * (policy.percentage ?? 20) / 100));
      if (policy.maximumCapPaise != null && policy.maximumCapPaise > 0) {
        required = Math.min(required, policy.maximumCapPaise);
      }
    } else if (policy.method === 'FIXED') {
      required = policy.fixedAmountPaise;
    } else {
      const slab = policy.slabs?.find(item =>
        item.maxInvoicePaise === 0 || invoiceTotalPaise <= item.maxInvoicePaise);
      if (!slab) return invoiceTotalPaise;
      required = slab.minimumPaymentPaise;
    }
    return Math.min(invoiceTotalPaise, Math.max(0, required));
  }

  readonly filteredRows = computed(() => {
    const view = this.activeView();
    const term = this.query().trim().toLowerCase();
    return this.rows().filter(row => {
      const matches = !term || [row.patientName, row.patientCode, row.invoice.id, ...row.tests]
        .some(value => value.toLowerCase().includes(term));
      if (!matches) return false;
      if (view === 'outstanding' && row.invoice.balanceDue <= 0) return false;
      if (view === 'overview' && !this.rows().slice(0, 5).some(recent => recent.invoice.id === row.invoice.id)) return false;
      const payment = this.paymentFilter();
      if (payment === 'paid' && row.invoice.status !== 'paid') return false;
      if (payment === 'partial' && row.invoice.status !== 'partial') return false;
      if (payment === 'unpaid' && row.invoice.status !== 'unpaid') return false;
      const days = this.dateFilter();
      if (days !== 'all' && row.createdAt) {
        const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - Number(days));
        if (Date.parse(row.createdAt) < cutoff.getTime()) return false;
      }
      return true;
    });
  });

  readonly visibleRows = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredRows().slice(start, start + this.pageSize);
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredRows().length / this.pageSize)));
  readonly paginationLabel = computed(() => {
    const total = this.filteredRows().length;
    if (!total) return 'Showing 0 records';
    const start = (this.currentPage() - 1) * this.pageSize + 1;
    return `Showing ${start}–${Math.min(start + this.pageSize - 1, total)} of ${total} records`;
  });

  readonly invoiceCount = computed(() => this.rows().filter(row =>
    row.createdAt && new Date(row.createdAt).toDateString() === new Date().toDateString()).length);
  readonly collectedAmount = computed(() => this.rows().reduce((sum, row) => sum + row.invoice.amountReceived, 0));
  readonly outstandingAmount = computed(() => this.rows().reduce((sum, row) => sum + row.invoice.balanceDue, 0));
  readonly readyCount = computed(() => this.rows().filter(row => row.readyReportCount > 0).length);
  readonly pendingPaymentCount = computed(() => this.rows().filter(row => row.invoice.balanceDue > 0).length);

  setView(view: BillingView): void {
    this.activeView.set(view); this.query.set(''); this.currentPage.set(1); this.feedback.set('');
    if (view === 'outstanding') { this.paymentFilter.set('all'); this.dateFilter.set('all'); }
  }
  updateQuery(value: string): void { this.query.set(value); this.currentPage.set(1); }
  updatePaymentFilter(value: PaymentFilter): void { this.paymentFilter.set(value); this.currentPage.set(1); }
  updateDateFilter(value: DateFilter): void { this.dateFilter.set(value); this.currentPage.set(1); }
  setPage(page: number): void { this.currentPage.set(Math.min(Math.max(1, page), this.pageCount())); }

  startCollection(row: BillingRow): void {
    if (!row.collectionEligible) {
      this.feedback.set(`Receive at least ₹${row.collectionMinimumPayment.toFixed(2)} against this invoice before starting sample collection.`);
      return;
    }
    if (row.sampleId) {
      this.router.navigate(['/dashboard/tracking'], { queryParams: { sampleId: row.sampleId } });
      return;
    }
    if (!row.patientId || !row.visitId || !row.orderId) {
      this.feedback.set('The patient, visit or order details are unavailable. Refresh billing and try again.');
      return;
    }

    this.savingAction.set(true);
    forkJoin({
      patient: this.patientApi.get(row.patientId),
      visits: this.visitApi.byPatient(row.patientId),
      order: this.orderApi.get(row.orderId),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.savingAction.set(false)),
    ).subscribe({
      next: response => {
        const patient = response.patient.data;
        const visit = response.visits.data.items.find(item => item.id === row.visitId);
        const order = response.order.data;
        if (!visit || order.visitId !== visit.id || order.patientId !== patient.id) {
          this.feedback.set('The invoice could not be matched to its patient visit and order.');
          return;
        }
        const registeredPatient = {
          id: patient.id,
          patientCode: patient.patientCode,
          version: patient.version,
          firstName: patient.givenName,
          lastName: patient.familyName,
          dob: patient.dateOfBirth || '',
          ageYears: patient.dateOfBirth ? this.flow.calcAge(patient.dateOfBirth) : '',
          gender: patient.administrativeSex === 'male' ? 'Male'
            : patient.administrativeSex === 'female' ? 'Female'
            : patient.administrativeSex === 'other' ? 'Other' : 'Unknown',
          bloodGroup: patient.bloodGroup || 'Unknown',
          mobile: patient.mobile || '',
          email: patient.email || '',
          address: patient.address || '',
          refDoctor: visit.referringDoctor || 'Self / Walk-in',
          visitType: visit.visitType,
          fasting: visit.fastingStatus || 'Unknown',
          collection: visit.collectionMethod,
          clinicalNotes: visit.clinicalNotes || '',
          medications: visit.medications || '',
          collectionAddress: visit.collectionAddress || '',
          collectionDate: visit.collectionDate || '',
          collectionTime: visit.collectionTime || '',
          collectionInstructions: visit.collectionInstructions || '',
        };
        const restored = this.flow.restoreBackendWorkflow(
          registeredPatient, visit.id, order.id, order.testIds, order.priority,
          row.invoice.amountReceived,
        );
        if (!restored) {
          this.feedback.set('The saved order could not be restored. Refresh billing and try again.');
          return;
        }
        this.router.navigate(['/dashboard/collection', visit.id]);
      },
      error: error => this.feedback.set(this.apiErrors.normalize(error).message),
    });
  }

  viewSample(row: BillingRow): void {
    if (!row.sampleId || this.savingAction()) return;
    this.httpLoading.beginAction('Opening sample details…');
    this.savingAction.set(true);
    this.specimenApi.get(row.sampleId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.savingAction.set(false);
        this.httpLoading.endAction();
      }),
    ).subscribe({
      next: response => this.selectedSample.set(response.data),
      error: error => this.feedback.set(this.apiErrors.normalize(error).message),
    });
  }

  closeSample(): void { this.selectedSample.set(null); }

  openPayment(row: BillingRow): void {
    if (row.invoice.balanceDue <= 0) return;
    this.selectedRow.set(row); this.paymentAmount.set(row.invoice.balanceDue); this.paymentMode.set('cash');
  }
  closePayment(): void { if (!this.savingPayment()) this.selectedRow.set(null); }

  confirmPayment(): void {
    const row = this.selectedRow();
    const amount = Number(this.paymentAmount());
    if (!row || this.savingPayment()) return;
    if (!Number.isFinite(amount) || amount <= 0 || amount > row.invoice.balanceDue) {
      this.feedback.set('Enter an amount greater than zero and no more than the outstanding balance.'); return;
    }
    this.httpLoading.beginAction('Recording payment securely…');
    this.savingPayment.set(true);
    this.billingApi.recordPayment(row.invoice.backendId, {
      amountPaise: Math.round(amount * 100), method: this.paymentMode(),
    }, this.idempotency.create()).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.savingPayment.set(false);
      this.httpLoading.endAction();
    })).subscribe({
      next: () => {
        this.selectedRow.set(null);
        this.activeView.set('outstanding');
        this.query.set('');
        this.currentPage.set(1);
        this.paymentFilter.set('all');
        this.dateFilter.set('all');
        this.feedback.set('Payment recorded successfully. Outstanding invoices have been refreshed.');
        void this.router.navigate([], { relativeTo: this.route, queryParams: { view: 'outstanding', invoice: null }, queryParamsHandling: 'merge', replaceUrl: true });
        this.httpLoading.updateAction('Refreshing outstanding invoices…');
        this.refresh();
      },
      error: error => this.feedback.set(this.apiErrors.normalize(error).message),
    });
  }

  requestDelete(row: BillingRow): void {
    if (row.invoice.amountReceived > 0) {
      this.feedback.set('Invoices with recorded payments cannot be voided. Their payment history must be retained.'); return;
    }
    this.pendingDelete.set(row);
  }
  cancelDelete(): void { this.pendingDelete.set(null); }

  confirmDelete(): void {
    const row = this.pendingDelete();
    if (!row || this.savingAction()) return;
    this.savingAction.set(true);
    this.billingApi.voidInvoice(row.invoice.backendId, 'Unpaid invoice voided by operator', row.invoice.version,
      this.idempotency.create()).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.savingAction.set(false))).subscribe({
      next: () => {
        this.pendingDelete.set(null); this.feedback.set('Invoice ' + row.invoice.id + ' was voided. The order and lab records were retained.'); this.refresh();
      },
      error: error => this.feedback.set(this.apiErrors.normalize(error).message),
    });
  }

  markReportDelivered(row: BillingRow): void {
    if (!row.reportIds.length || this.savingAction()) return;
    this.savingAction.set(true);
    forkJoin(row.reportIds.map((id, index) =>
      this.reportsApi.recordDelivery(id, row.reportVersions[index] ?? 1, 'print', 'Counter handover', this.idempotency.create())
    )).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.savingAction.set(false))).subscribe({
      next: () => { this.feedback.set('Report handover recorded in the local report register.'); this.refresh(); },
      error: error => this.feedback.set(this.apiErrors.normalize(error).message),
    });
  }

  statusLabel(row: BillingRow): string {
    if (row.invoice.status === 'paid') return 'Paid';
    if (row.invoice.status === 'credited') return 'Credited';
    if (row.invoice.status === 'void') return 'Voided';
    return row.invoice.status === 'partial' ? 'Partially paid' : 'Unpaid';
  }
}
