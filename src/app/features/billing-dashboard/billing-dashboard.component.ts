import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LabWorkflowFacade, MockInvoice } from '../../features/workflow/data-access/lab-workflow.facade';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';

type BillingView = 'overview' | 'outstanding' | 'invoices';
type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';
type PaymentFilter = 'all' | 'paid' | 'partial' | 'unpaid';
type DateFilter = 'all' | '7' | '30';
interface BillingRow {
  invoice: MockInvoice;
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
export class BillingDashboardComponent {
  private readonly store = inject(LabWorkflowFacade);
  private readonly flow = inject(PatientFlowFacade);
  readonly activeView = signal<BillingView>('overview');
  readonly query = signal('');
  readonly paymentFilter = signal<PaymentFilter>('all');
  readonly dateFilter = signal<DateFilter>('30');
  readonly currentPage = signal(1);
  readonly pageSize = 10;
  readonly selectedRow = signal<BillingRow | null>(null);
  readonly pendingDelete = signal<BillingRow | null>(null);
  readonly paymentAmount = signal(0);
  readonly paymentMode = signal<PaymentMode>('cash');
  readonly feedback = signal('');
  readonly savingPayment = signal(false);

  readonly rows = computed<BillingRow[]>(() => {
    const orders = this.store.orders();
    const visits = this.store.visits();
    const samples = this.store.samples();
    const reports = this.store.reports();
    const baseRows = this.store.invoices().map(invoice => {
      const order = orders.find(item => item.id === invoice.orderId);
      const sample = samples.find(item => item.orderId === invoice.orderId);
      const visit = order ? visits.find(item => item.id === order.visitId) : undefined;
      const sampleReports = sample ? reports.filter(item => item.sampleId === sample.id) : [];
      const tests = (order?.testIds ?? sample?.testIds ?? []).map(id =>
        this.flow.allTests.find(test => test.id === id)?.name ?? id
      );
      return {
        invoice,
        patientName: sample?.patientName ?? visit?.patientName ?? order?.patientId ?? 'Patient details unavailable',
        patientId: sample?.patientId ?? visit?.patientId ?? order?.patientId ?? '—',
        orderId: invoice.orderId,
        visitId: visit?.id ?? sample?.visitId ?? invoice.id,
        tests,
        reportCount: sampleReports.length,
        readyReportCount: sampleReports.filter(report => report.status === 'generated').length,
        reportIds: sampleReports.filter(report => report.status === 'generated').map(report => report.id),
        createdAt: invoice.createdAt,
        collectionEligible: false,
        visitAmountReceived: 0,
        visitMinimumPayment: 100
      };
    });
    const visitPayments = new Map<string, { received: number; total: number }>();
    for (const row of baseRows) {
      const current = visitPayments.get(row.visitId) ?? { received: 0, total: 0 };
      current.received += row.invoice.amountReceived;
      current.total += row.invoice.total;
      visitPayments.set(row.visitId, current);
    }
    return baseRows.map(row => {
      const payment = visitPayments.get(row.visitId)!;
      const minimum = Math.min(100, payment.total);
      return {
        ...row,
        visitAmountReceived: payment.received,
        visitMinimumPayment: minimum,
        collectionEligible: payment.received >= minimum
      };
    // Keep the newest invoices at the top in every view. Outstanding is
    // filtered by balanceDue below; sorting it oldest-first hid newly created
    // unpaid invoices on later pages and made them look missing.
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  });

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
    try {
      this.store.addPayment(row.invoice.id, amount, this.paymentMode());
      this.selectedRow.set(null);
      this.feedback.set('Payment recorded successfully.');
    } catch (error) {
      this.feedback.set(error instanceof Error ? error.message : 'Unable to record payment.');
    } finally { this.savingPayment.set(false); }
  }

  requestDelete(row: BillingRow): void {
    if (row.invoice.amountReceived > 0 || row.invoice.payments.length > 0) {
      this.feedback.set('Invoices with recorded payments cannot be deleted. Their payment history must be retained.');
      return;
    }
    this.pendingDelete.set(row);
  }

  cancelDelete(): void { this.pendingDelete.set(null); }

  confirmDelete(): void {
    const row = this.pendingDelete();
    if (!row) return;
    try {
      this.store.deleteUnpaidInvoice(row.invoice.id);
      this.pendingDelete.set(null);
      this.feedback.set('Invoice ' + row.invoice.id + ' was deleted. The patient order and lab records were kept.');
    } catch (error) {
      this.feedback.set(error instanceof Error ? error.message : 'Unable to delete invoice.');
    }
  }

  markReportDelivered(row: BillingRow): void {
    if (!row.reportIds.length) return;
    try {
      for (const id of row.reportIds) this.store.dispatchReport(id, 'counter');
      this.feedback.set('Report handover recorded for ' + row.patientName + '.');
    } catch (error) {
      this.feedback.set(error instanceof Error ? error.message : 'Unable to record report handover.');
    }
  }

  statusLabel(row: BillingRow): string {
    if (row.invoice.status === 'paid') return 'Paid';
    return row.invoice.status === 'partial' ? 'Partially paid' : 'Unpaid';
  }
}