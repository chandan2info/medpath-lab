// ─────────────────────────────────────────────
//  Screen 3 — Billing
//  Single purpose: collect payment for ordered
//  tests. Tests already decided on Screen 2.
// ─────────────────────────────────────────────
import { Component, signal, computed, inject, ChangeDetectionStrategy, OnInit, DestroyRef, effect, Injector } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { NgClass, DatePipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, map, of, switchMap } from 'rxjs';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { PaymentMode } from '../../shared/models/lis.models';
import { WorkflowStepperComponent, WorkflowStep } from '../../shared/components/workflow-stepper/workflow-stepper.component';
import { PatientCardComponent } from '../../shared/components/patient-card/patient-card.component';
import { BillingApiService, CollectionPaymentPolicyDto, InvoiceDto } from './data-access/billing-api.service';
import { ApiErrorService } from '../../core/http/api-error.service';
import { IdempotencyKeyService } from '../../core/http/idempotency-key.service';
import { PatientApiService } from '../patient-registration/data-access/patient-api.service';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [RouterLink, NgClass, FormsModule, DatePipe, TitleCasePipe, WorkflowStepperComponent, PatientCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing.component.html',
  styleUrl: './billing.component.css',
})
export class BillingComponent implements OnInit {
  protected readonly flow   = inject(PatientFlowFacade);
  private   readonly router = inject(Router);
  private readonly billingApi = inject(BillingApiService);
  private readonly patientApi = inject(PatientApiService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly idempotency = inject(IdempotencyKeyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private billingInitializationStarted = false;

  protected readonly payModes: { id: PaymentMode; icon: string; label: string }[] = [
    { id: 'cash',   icon: 'cash',        label: 'Cash'   },
    { id: 'upi',    icon: 'qrcode',      label: 'UPI'    },
    { id: 'card',   icon: 'credit-card', label: 'Card'   },
    { id: 'credit', icon: 'clock',       label: 'Credit' },
  ];

  /** Patient Workflow ends here. Sample Collection is handled under Lab Work. */
  protected readonly workflowSteps: WorkflowStep[] = [
    { label: 'Register',   icon: 'ti-user-plus' },
    { label: 'Test Order', icon: 'ti-test-pipe' },
    { label: 'Review Order', icon: 'ti-clipboard-check' },
    { label: 'Billing',    icon: 'ti-receipt' },
  ];
  protected readonly workflowActiveIndex = 3;

  readonly today  = new Date();
  discountPct     = signal(0);
  discountType    = signal<'percentage' | 'fixed'>('percentage');
  discountReason  = signal('');
  couponCode      = signal('');
  referralCode    = signal('');
  advance         = signal(0);
  saving          = signal(false);
  invoiceReady    = signal(false);
  billingError    = signal('');
  invoiceBackendId = '';
  readonly patientCode = signal('');
  readonly collectionPaymentPolicy = signal<CollectionPaymentPolicyDto | null>(null);
  readonly collectionPolicyLoading = signal(true);
  readonly collectionPolicyError = signal('');
  private pendingPaymentKey: string | null = null;
  private pendingPaymentSignature: string | null = null;
  showReceipt     = signal(false);
  invoiceId       = this.flow.generateInvoiceId();

  subtotal    = this.flow.orderTotal;
  discAmt     = computed(() => this.discountType() === 'percentage'
    ? Math.min(this.subtotal(), Math.round(this.subtotal() * this.discountPct() / 100))
    : Math.min(this.subtotal(), Math.round(this.discountPct() * 100) / 100));
  grandTotal  = computed(() => this.subtotal() - this.discAmt());
  outstanding = computed(() => Math.max(0, this.grandTotal() - this.advance()));
  readonly collectionMinimum = computed(() => {
    const policy = this.collectionPaymentPolicy();
    return policy ? this.minimumCollectionPayment(Math.round(this.grandTotal() * 100), policy) / 100 : this.grandTotal();
  });
  readonly collectionEligible = computed(() => !!this.collectionPaymentPolicy() &&
    this.grandTotal() > 0 && this.advance() >= this.collectionMinimum());
  paidPercentage = computed(() => this.grandTotal() > 0
    ? Math.min(100, Math.round((this.advance() / this.grandTotal()) * 100)) : 0);
  payMode     = this.flow.payMode;

  get patient() { return this.flow.patient(); }

  ngOnInit(): void {
    this.loadCollectionPaymentPolicy();
    effect(() => {
      if (!this.flow.catalogueLoading()) this.initializeBilling();
    }, { injector: this.injector });
  }

  private loadCollectionPaymentPolicy(): void {
    this.collectionPolicyLoading.set(true);
    this.collectionPolicyError.set('');
    this.billingApi.collectionPaymentPolicy().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.collectionPolicyLoading.set(false)),
    ).subscribe({
      next: response => this.collectionPaymentPolicy.set(response.data),
      error: error => {
        this.collectionPaymentPolicy.set(null);
        this.collectionPolicyError.set(this.apiErrors.normalize(error).message);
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

  private initializeBilling(): void {
    if (this.billingInitializationStarted) return;
    this.billingInitializationStarted = true;

    if (!this.flow.patient()) {
      this.router.navigate(['/dashboard/registration']);
      return;
    }
    if (this.flow.selectedIds().size === 0) {
      this.router.navigate(['/dashboard/test-order']);
      return;
    }
    if (this.flow.selectedTests().length === 0) {
      this.billingError.set('The saved tests are not available in the current catalogue. Refresh the test catalogue before continuing.');
      return;
    }

    const currentPatient = this.flow.patient();
    if (!currentPatient) return;

    const orderId = this.flow.activeOrderId();
    if (!orderId) {
      this.billingError.set('The test order has not been saved by the backend. Return to order review and retry.');
      return;
    }

    // Resolve the public patient code before making the invoice receipt available.
    // The patient lookup and invoice request must not race each other.
    const patientCode$ = currentPatient.id
      ? this.patientApi.get(currentPatient.id).pipe(
          map(response => this.toDisplayPatientCode(response.data.patientCode) || this.toDisplayPatientCode(currentPatient.patientCode)),
          catchError(() => of(this.toDisplayPatientCode(currentPatient.patientCode))),
        )
      : of(this.toDisplayPatientCode(currentPatient.patientCode));

    patientCode$.pipe(
      switchMap(patientCode => {
        this.patientCode.set(patientCode);
        return this.billingApi.issueInvoice(orderId);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.applyBackendInvoice(response.data);
        this.invoiceReady.set(true);
      },
      error: error => this.billingError.set(this.apiErrors.normalize(error).message),
    });
  }

  setPayMode(m: PaymentMode): void { this.flow.setPayMode(m); }

  onPayModeKeydown(event: KeyboardEvent, current: PaymentMode): void {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = this.payModes.findIndex(mode => mode.id === current);
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = this.payModes[(index + direction + this.payModes.length) % this.payModes.length];
    this.setPayMode(next.id);
    queueMicrotask(() => document.querySelector<HTMLButtonElement>(`.pay-mode-btn[aria-checked="true"]`)?.focus());
  }
  applyDiscount(value: number): void {
    const maximum = this.discountType() === 'percentage' ? 100 : this.subtotal();
    this.discountPct.set(Math.min(maximum, Math.max(0, value)));
  }

  setDiscountType(event: Event): void {
    const type = (event.target as HTMLSelectElement).value as 'percentage' | 'fixed';
    this.discountType.set(type);
    this.discountPct.set(0);
  }

  setDiscountReason(event: Event): void {
    this.discountReason.set((event.target as HTMLSelectElement).value);
  }

  /** Allow digits, one decimal separator and normal editing/shortcut keys. */
  allowDecimalKeysOnly(event: KeyboardEvent): void {
    const allowedKeys = [
      'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
    ];
    if (allowedKeys.includes(event.key) || event.ctrlKey || event.metaKey) return;
    const input = event.target as HTMLInputElement;
    if (/^[0-9]$/.test(event.key)) return;
    if (event.key === '.' && !input.value.includes('.')) return;
    event.preventDefault();
  }

  /** Sanitize typed/pasted numeric values and preserve up to two decimal places. */
  sanitizeDecimalInput(event: Event): number {
    const input = event.target as HTMLInputElement;
    let value = input.value.replace(/[^0-9.]/g, '');
    const dot = value.indexOf('.');
    if (dot >= 0) value = value.slice(0, dot + 1) + value.slice(dot + 1).replace(/\./g, '');
    const [whole, fraction] = value.split('.');
    value = fraction === undefined ? whole : whole + '.' + fraction.slice(0, 2);
    input.value = value;
    return value === '' || value === '.' ? 0 : Number(value);
  }

  confirmPayment(): void {
    if (this.saving() || !this.invoiceReady() || !this.invoiceBackendId) return;
    if (this.discountPct() > 0 && !this.discountReason()) return;
    const requestedPaidPaise = Math.round(this.advance() * 100);
    this.saving.set(true);
    this.billingError.set('');

    this.billingApi.get(this.invoiceBackendId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: currentResponse => {
        const current = currentResponse.data;
        if (current.totalPaise !== Math.round(this.grandTotal() * 100)) {
          this.saving.set(false);
          this.billingError.set('The order total has changed. Reload the invoice before taking payment.');
          return;
        }
        if (requestedPaidPaise < current.paidPaise) {
          this.saving.set(false);
          this.billingError.set('Recorded payments cannot be reduced here. Use the payment reversal workflow.');
          return;
        }
        const additionalPaise = requestedPaidPaise - current.paidPaise;
        if (additionalPaise <= 0) {
          this.finishBilling(current);
          return;
        }

        const payment = {
          amountPaise: additionalPaise,
          method: this.payMode() as 'cash' | 'upi' | 'card' | 'credit',
        };
        const signature = JSON.stringify({ invoiceId: current.id, ...payment });
        if (!this.pendingPaymentKey || this.pendingPaymentSignature !== signature) {
          this.pendingPaymentKey = this.idempotency.create();
          this.pendingPaymentSignature = signature;
        }
        this.billingApi.recordPayment(current.id, payment, this.pendingPaymentKey).pipe(
          takeUntilDestroyed(this.destroyRef),
        ).subscribe({
          next: paymentResponse => {
            this.pendingPaymentKey = null;
            this.pendingPaymentSignature = null;
            this.finishBilling(paymentResponse.data);
          },
          error: error => {
            this.saving.set(false);
              this.billingError.set(this.apiErrors.normalize(error).message);
          },
        });
      },
      error: error => {
        this.saving.set(false);
        this.billingError.set(this.apiErrors.normalize(error).message);
      },
    });
  }

  private toDisplayPatientCode(value?: string | null): string {
    const code = value?.trim() ?? '';
    // Internal UUIDs are identifiers, never patient-facing codes.
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(code) ? '' : code;
  }

  private applyBackendInvoice(invoice: InvoiceDto): void {
    const invoicePatientCode = this.toDisplayPatientCode(invoice.patientCode);
    if (invoicePatientCode) this.patientCode.set(invoicePatientCode);
    this.invoiceBackendId = invoice.id;
    this.invoiceId = invoice.invoiceNumber;
    this.advance.set(invoice.paidPaise / 100);
    const backendDiscount = invoice.totalPaise < Math.round(this.subtotal() * 100)
      ? (Math.round(this.subtotal() * 100) - invoice.totalPaise) / 100
      : 0;
    const restoredDiscountPct = this.subtotal() > 0
      ? Math.max(0, Math.min(100, (backendDiscount / this.subtotal()) * 100))
      : 0;
    this.discountPct.set(restoredDiscountPct);
    this.flow.setDiscount(restoredDiscountPct);
  }

  private finishBilling(invoice: InvoiceDto): void {
    this.applyBackendInvoice(invoice);
    this.saving.set(false);
    // Payment capture ends on the receipt. Collection eligibility is shown
    // separately in Billing > Outstanding; do not route from payment capture.
    this.showReceipt.set(true);
  }


  printReceipt(): void {
    const patient = this.patient;
    if (!patient) return;
    const printWindow = window.open('', '_blank', 'width=900,height=720');
    if (!printWindow) {
      window.alert('Allow pop-ups for this app to print the receipt.');
      return;
    }

    const escape = (value: string | number | null | undefined): string => String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const money = (amount: number): string => `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const tests = this.flow.selectedTests();
    const rows = tests.map((test, index) => `
      <tr>
        <td class="center">${index + 1}</td>
        <td class="code">${escape(test.id)}</td>
        <td><strong>${escape(test.name)}</strong><small>${escape(test.category)}</small></td>
        <td>${escape(test.sampleType)}<small>${escape(test.tubeType)}</small></td>
        <td class="amount">${money(test.price)}</td>
      </tr>`).join('');
    const paymentStatus = this.outstanding() === 0 ? 'Paid' : this.advance() > 0 ? 'Partially paid' : 'Unpaid';
    const createdAt = this.today.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const html = `<!doctype html>
      <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Invoice ${escape(this.invoiceId)} · MedPath Diagnostics</title>
      <style>
        @page{size:A4 portrait;margin:12mm}
        *{box-sizing:border-box}body{margin:0;color:#152238;background:#fff;font:12px/1.5 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .receipt{max-width:186mm;margin:0 auto}.lab-header{display:grid;grid-template-columns:54px 1fr auto;gap:14px;align-items:center;padding:0 0 18px;border-bottom:3px solid #16846f}
        .brand-mark{display:grid;place-items:center;width:50px;height:50px;border:2px solid #16846f;border-radius:13px;background:#f0faf7;color:#16846f;font-size:25px;font-weight:800}
        .lab-identity h1{margin:0;color:#143c3b;font-size:22px;letter-spacing:-.02em}.lab-identity p{margin:2px 0;color:#526174;font-size:10px}
        .document-kind{text-align:right}.document-kind strong{display:block;color:#143c3b;font-size:18px;letter-spacing:.07em}.document-kind span{display:inline-block;margin-top:4px;padding:4px 8px;border-radius:14px;background:#e8f5f1;color:#176c58;font-size:9px;font-weight:700}
        .invoice-meta{display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:12px;margin:16px 0;padding:13px 14px;border:1px solid #cfddd9;border-radius:9px;background:#f3f8f7}
        .field label{display:block;margin-bottom:3px;color:#69778a;font-size:9px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.field strong{font-size:11px;overflow-wrap:anywhere}
        .section-title{margin:18px 0 8px;color:#143c3b;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
        .patient-grid{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:10px 16px;padding:14px;border:1px solid #d8e1e7;border-radius:9px;background:#fcfdfd}
        table{width:100%;margin-top:8px;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th{padding:10px 8px;background:#eaf2f1;color:#294a4b;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid #b9cbc7}
        td{padding:11px 8px;border-bottom:1px solid #dce5e3;vertical-align:top;font-size:11px;overflow-wrap:anywhere}td small{display:block;margin-top:3px;color:#6b7787;font-size:9px}.center{text-align:center;width:7%}.code{width:13%;font-family:monospace}.amount{text-align:right;white-space:nowrap;width:18%;font-weight:700}
        .totals-wrap{display:flex;justify-content:flex-end;margin-top:14px}.totals{width:min(100%,310px);padding:12px 15px;border:1px solid #d8e1e7;border-radius:9px;background:#f7faf9}.total-row{display:flex;justify-content:space-between;gap:12px;padding:5px 0;color:#536174}.total-row.grand{margin-top:5px;padding:10px 0;border-top:1px solid #aebbc4;border-bottom:1px solid #aebbc4;color:#172b3b;font-size:16px;font-weight:750}.total-row.paid{color:#176c58}.total-row.balance{font-weight:750;color:${this.outstanding() > 0 ? '#9a4d18' : '#176c58'}}
        .payment-box{margin-top:16px;padding:13px 15px;border:1px solid #d8e1e7;border-radius:9px}.payment-box .section-title{margin:0 0 9px}.payment-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
        .receipt-note{margin:12px 0 0;padding:9px 11px;border-left:3px solid #16846f;background:#f3f8f7;color:#536174;font-size:9px}
        .receipt-footer{margin-top:20px;padding-top:12px;border-top:1px solid #cbd5df;color:#637083;font-size:9px}.receipt-footer .thanks{margin-bottom:5px;color:#254b49;font-size:11px;font-weight:700}.footer-contact{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
        @media print{body{margin:0}.receipt{max-width:none}.avoid-break{break-inside:avoid}tr{break-inside:avoid}}
      </style></head><body><main class="receipt">
        <header class="lab-header">
          <div class="brand-mark" aria-hidden="true">M</div>
          <div class="lab-identity"><h1>MedPath Diagnostics</h1><p>Diagnostic Laboratory</p><p>123, Health Street, Medical Area, Bengaluru — 560001</p><p>+91 98765 43210 · info@medpath.in</p></div>
          <div class="document-kind"><strong>INVOICE</strong><span>Payment receipt</span></div>
        </header>
        <section class="invoice-meta avoid-break">
          <div class="field"><label>Invoice number</label><strong class="code">${escape(this.invoiceId)}</strong></div>
          <div class="field"><label>Issued</label><strong>${escape(createdAt)}</strong></div>
          <div class="field"><label>Payment status</label><strong>${paymentStatus}</strong></div>
        </section>
        <h2 class="section-title">Patient details</h2>
        <section class="patient-grid avoid-break">
          <div class="field"><label>Patient name</label><strong>${escape(`${patient.firstName} ${patient.lastName}`.trim())}</strong></div>
          <div class="field"><label>Patient ID</label><strong class="code">${escape(this.patientCode() || 'Not available')}</strong></div>
          <div class="field"><label>Mobile</label><strong>${escape(patient.mobile)}</strong></div>
        </section>
        <h2 class="section-title">Investigations</h2>
        <table><thead><tr><th class="center">No.</th><th class="code">Code</th><th>Test / service</th><th>Specimen</th><th class="amount">Amount</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="totals-wrap"><section class="totals avoid-break">
          <div class="total-row"><span>Subtotal</span><strong>${money(this.subtotal())}</strong></div>
          ${this.discAmt() > 0 ? `<div class="total-row"><span>Discount${this.discountReason() ? ` · ${escape(this.discountReason())}` : ''}</span><strong>−${money(this.discAmt())}</strong></div>` : ''}
          <div class="total-row grand"><span>Invoice total</span><strong>${money(this.grandTotal())}</strong></div>
          <div class="total-row paid"><span>Received (${escape(this.payMode())})</span><strong>${money(this.advance())}</strong></div>
          <div class="total-row balance"><span>Balance due</span><strong>${money(this.outstanding())}</strong></div>
        </section></div>
        <section class="payment-box avoid-break"><h2 class="section-title">Payment details</h2><div class="payment-grid">
          <div class="field"><label>Method</label><strong>${escape(this.payMode())}</strong></div>
          <div class="field"><label>Received now</label><strong>${money(this.advance())}</strong></div>
          <div class="field"><label>Status</label><strong>${paymentStatus}</strong></div>
        </div></section>
        <p class="receipt-note">This invoice records the diagnostic services ordered and payments received. Laboratory results are issued separately after review.</p>
        <footer class="receipt-footer"><div class="thanks">Thank you for choosing MedPath Diagnostics.</div><div class="footer-contact"><span>For billing queries: +91 98765 43210 · info@medpath.in</span><span>Generated by MedPath LIS · Please retain for your records.</span></div></footer>
      </main></body></html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.addEventListener('afterprint', () => printWindow.close(), { once: true });
    printWindow.focus();
    printWindow.print();
  }

  openSampleCollection(): void {
    if (!this.invoiceBackendId || !this.collectionEligible()) return;
    const visitId = this.flow.activeVisitId();
    if (!visitId) {
      this.billingError.set('The saved visit is unavailable. Open the patient visit and resume the order before collection.');
      return;
    }
    this.showReceipt.set(false);
    this.router.navigate(['/dashboard/collection', visitId]);
  }

  viewOutstandingInvoice(): void {
    if (!this.invoiceBackendId || this.collectionEligible()) return;
    this.showReceipt.set(false);
    this.router.navigate(['/dashboard/billing'], {
      queryParams: { view: 'outstanding', invoice: this.invoiceId },
    });
  }

  // Invoice and payment state are read directly from the Excel-backed billing API.

  get patientInitials(): string {
    const p = this.patient;
    if (!p) return '?';
    return (p.firstName[0] + p.lastName[0]).toUpperCase();
  }

  get patientAge(): string {
    const p = this.patient;
    if (!p) return '';
    return this.flow.calcAge(p.dob);
  }

  /** Detailed breakdown used in the patient info row, e.g. "9y 11m 2d". */
  patientAgeBreakdown(): string {
    const p = this.patient;
    if (!p) return '';
    return this.flow.formatAgeBreakdown(p.dob);
  }

  /** Raw Y/M/D parts for the colorized inline age breakdown (see .age-inline* in styles.css). */
  ageParts(): { years: number; months: number; days: number } {
    const p = this.patient;
    if (!p) return { years: 0, months: 0, days: 0 };
    return this.flow.calcAgeParts(p.dob);
  }

  genderIcon(): string {
    const g = (this.patient?.gender ?? '').toLowerCase();
    if (g === 'male')   return 'ti-gender-male';
    if (g === 'female') return 'ti-gender-female';
    return 'ti-gender-genderless';
  }

  visitTypeIcon(): string {
    const v = (this.patient?.visitType ?? '').toLowerCase();
    if (v.includes('appointment')) return 'ti-calendar-event';
    if (v.includes('home'))        return 'ti-home';
    return 'ti-walk';
  }

  /** Derived payment status for the invoice summary badge. */
  readonly paymentStatus = computed<'pending' | 'partial' | 'paid'>(() => {
    if (this.advance() <= 0) return 'pending';
    return this.outstanding() <= 0 ? 'paid' : 'partial';
  });

  incrementDiscount(step: number): void {
    this.applyDiscount(this.discountPct() + step);
  }

  applyCoupon(): void {
    // Placeholder hook — coupon validation happens server-side.
    // Kept as a no-op action target so the Apply button has a handler.
  }
}
