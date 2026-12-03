import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, DestroyRef } from '@angular/core';
import { CurrencyPipe, DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BillingApiService, InvoiceDto } from '../billing/data-access/billing-api.service';
import { PatientHistoryFacade, HistoryInvoiceRecord, HistoryPatientRecord, HistoryVisitRecord } from '../patient-history/data-access/patient-history.facade';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { IdempotencyKeyService } from '../../core/http/idempotency-key.service';

type BillingView = 'overview' | 'outstanding' | 'invoices';
type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';
type PaymentFilter = 'all' | 'paid' | 'partial' | 'unpaid';
type DateFilter = 'all' | '7' | '30';
interface BillingInvoiceView {
  id: string;
  orderId: string;
  total: number;
  amountReceived: number;
  balanceDue: number;
  status: 'paid' | 'partial' | 'unpaid';
  payments: HistoryInvoiceRecord['payments'];
  createdAt: string;
}
interface BillingRow {
  invoice: BillingInvoiceView;
  patientName: string;
  patientId: string;
  orderId: string;
  visitId: string;
  tests: string[];
  reportCount: number;
  readyReportCount: number;
  reportIds: string[];
  createdAt: string;
  collectionEligible: boolean;
  visitAmountReceived: number;
  visitMinimumPayment: number;
}

@Component({
  selector: 'app-billing-dashboard',
  standalone: true,
  imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe, NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-dashboard.component.html',
  styleUrl: './billing-dashboard.component.css'
})
export class BillingDashboardComponent implements OnInit {
  private readonly billingApi = inject(BillingApiService);
  private readonly history = inject(PatientHistoryFacade);
  private readonly flow = inject(PatientFlowFacade);
  private readonly idempotency = inject(IdempotencyKeyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly activeView = signal<BillingView>('overview');
  readonly query = signal('');
  readonly paymentFilter = signal<PaymentFilter>('all');
  readonly dateFilter = signal<DateFilter>('30');
  readonly currentPage = signal(1);
  readonly pageSize = 8;
  readonly selectedRow = signal<BillingRow | null>(null);
  readonly pendingDelete = signal<BillingRow | null>(null);
  readonly paymentAmount = signal(0);
  readonly paymentMode = signal<PaymentMode>('cash');
  readonly feedback = signal('');
  readonly savingPayment = signal(false);
  readonly loading = signal(false);
  readonly loadError = signal('');
  private readonly invoiceRows = signal<BillingRow[]>([]);
  private pendingPaymentKey: string | null = null;
  private pendingPaymentSignature: string | null = null;

  ngOnInit(): void {
    this.loadInvoices();
    this.history.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => undefined,
    });
  }

  loadInvoices(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.loadError.set('');
    this.billingApi.invoices(undefined, 100).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        const invoices = response.data.items;
        const invoiceHistory = this.history.patients();
        const rows = this.mapInvoiceRows(invoices, invoiceHistory);
        this.invoiceRows.set(rows);
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.loadError.set(error instanceof Error ? error.message : 'Unable to load invoices from the local Excel billing ledger.');
      },
    });
  }

  private mapInvoiceRows(invoices: InvoiceDto[], patients: HistoryPatientRecord[]): BillingRow[] {
    const historyByOrder = new Map<string, { patient: HistoryPatientRecord; visit: HistoryVisitRecord }>();
    for (const patient of patients) {
      for (const visit of patient.visits) historyByOrder.set(visit.orderId, { patient, visit });
    }
    const baseRows: BillingRow[] = invoices.map(invoice => {
      const linked = historyByOrder.get(invoice.orderId);
      const invoiceView: BillingInvoiceView = {
        id: invoice.invoiceNumber,
        orderId: invoice.orderId,
        total: invoice.totalPaise / 100,
        amountReceived: invoice.paidPaise / 100,
        balanceDue: invoice.balancePaise / 100,
        status: invoice.status === 'paid' ? 'paid' : invoice.status === 'partial' ? 'partial' : 'unpaid',
        payments: linked?.visit.invoiceRecord?.payments ?? [],
        createdAt: linked?.visit.invoiceRecord?.createdAt ?? '',
      };
      return {
        invoice: invoiceView,
        patientName: linked?.patient.name ?? 'Patient details unavailable',
        patientId: linked?.patient.patientCode ?? '—',
        orderId: invoice.orderId,
        visitId: linked?.visit.visitId ?? invoice.orderId,
        tests: linked?.visit.tests ?? [],
        reportCount: linked?.visit.reports.length ?? 0,
        readyReportCount: linked?.visit.reports.filter(report => report.status === 'Generated').length ?? 0,
        reportIds: linked?.visit.reports.filter(report => report.status === 'Generated').map(report => report.reportId).filter((id): id is string => !!id) ?? [],
        createdAt: invoice.createdAt ?? invoice.createdAt,
        collectionEligible: false,
        visitAmountReceived: 0,
        visitMinimumPayment: 0,
      };
    }).sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const visitTotals = new Map<string, { paid: number; total: number }>();
    for (const row of baseRows) {
      const current = visitTotals.get(row.visitId) ?? { paid: 0, total: 0 };
      current.paid += row.invoice.amountReceived;
      current.total += row.invoice.total;
      visitTotals.set(row.visitId, current);
    }
    return baseRows.map(row => {
      const totals = visitTotals.get(row.visitId) ?? { paid: 0, total: 0 };
      const minimum = Math.min(100, totals.total);
      return { ...row, visitAmountReceived: totals.paid, visitMinimumPayment: minimum, collectionEligible: totals.paid >= minimum };
    });
  }

  readonly rows = this.invoiceRows.asReadonly();
  readonly filteredRows = computed(() => {
    const view = this.activeView();
    const term = this.query().trim().toLowerCase();
    return this.rows().filter(row => {
      const matches = !term || [row.patientName, row.patientId, row.invoice.id, ...row.tests]
        .some(value => value.toLowerCase().includes(term));
      if (!matches) return false;
      if (view === 'outstanding' && row.invoice.balanceDue <= 0) return false;
      if (view === 'overview' && !this.rows().slice(0, 5).some(recent => recent.invoice.id === row.invoice.id)) return false;
      const payment = this.paymentFilter();
      if (payment === 'paid' && row.invoice.status !== 'paid') return false;
      if (payment === 'partial' && row.invoice.status !== 'partial') return false;
      if (payment === 'unpaid' && row.invoice.status !== 'unpaid') return false;
      const days = this.dateFilter();
      if (days !== 'all') {
        const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - Number(days));
        if (new Date(row.createdAt).getTime() < cutoff.getTime()) return false;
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
  readonly invoiceCount = computed(() => this.rows().filter(row => new Date(row.createdAt).toDateString() === new Date().toDateString()).length);
  readonly collectedAmount = computed(() => this.rows().reduce((sum, row) => sum + row.invoice.amountReceived, 0));
  readonly outstandingAmount = computed(() => this.rows().reduce((sum, row) => sum + row.invoice.balanceDue, 0));
  readonly readyCount = computed(() => this.rows().filter(row => row.readyReportCount > 0).length);
  readonly pendingPaymentCount = computed(() => this.rows().filter(row => row.invoice.balanceDue > 0).length);

  setView(view: BillingView): void {
    this.activeView.set(view);
    this.query.set('');
    this.currentPage.set(1);
    this.feedback.set('');
    if (view === 'outstanding') {
      this.paymentFilter.set('all');
      this.dateFilter.set('all');
    }
  }
  updateQuery(value: string): void { this.query.set(value); this.currentPage.set(1); }
  updatePaymentFilter(value: PaymentFilter): void { this.paymentFilter.set(value); this.currentPage.set(1); }
  updateDateFilter(value: DateFilter): void { this.dateFilter.set(value); this.currentPage.set(1); }
  setPage(page: number): void { this.currentPage.set(Math.min(Math.max(1, page), this.pageCount())); }

  openPayment(row: BillingRow): void {
    if (row.invoice.balanceDue <= 0) return;
    this.selectedRow.set(row);
    this.paymentAmount.set(row.invoice.balanceDue);
    this.paymentMode.set('cash');
  }
  closePayment(): void { if (!this.savingPayment()) this.selectedRow.set(null); }

  confirmPayment(): void {
    const row = this.selectedRow();
    const amount = Number(this.paymentAmount());
    if (!row || this.savingPayment()) return;
    if (!Number.isFinite(amount) || amount <= 0 || amount > row.invoice.balanceDue) {
      this.feedback.set('Enter an amount greater than zero and no more than the outstanding balance.');
      return;
    }
    this.savingPayment.set(true);
    const payment = { amountPaise: Math.round(amount * 100), method: this.paymentMode() };
    const signature = JSON.stringify({ invoiceId: row.invoice.id, ...payment });
    if (!this.pendingPaymentKey || this.pendingPaymentSignature !== signature) {
      this.pendingPaymentKey = this.idempotency.create();
      this.pendingPaymentSignature = signature;
    }
    this.billingApi.recordPayment(row.invoice.id, payment, this.pendingPaymentKey)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: response => {
          this.pendingPaymentKey = null;
          this.pendingPaymentSignature = null;
          this.selectedRow.set(null);
          this.savingPayment.set(false);
          this.feedback.set('Payment recorded successfully.');
          this.loadInvoices();
          this.history.load().subscribe({ error: () => undefined });
        },
        error: error => {
          this.savingPayment.set(false);
          this.feedback.set(error instanceof Error ? error.message : 'Unable to record payment.');
        },
      });
  }

  requestDelete(_row: BillingRow): void {
    this.feedback.set('Invoice deletion is not supported by the backend. Invoice history is retained for audit purposes.');
  }
  cancelDelete(): void { this.pendingDelete.set(null); }
  confirmDelete(): void { this.pendingDelete.set(null); }

  statusLabel(row: BillingRow): string {
    if (row.invoice.status === 'paid') return 'Paid';
    return row.invoice.status === 'partial' ? 'Partially paid' : 'Unpaid';
  }
}
