import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap, tap, finalize } from 'rxjs';
import { PatientApiService } from '../../patient-registration/data-access/patient-api.service';
import { CatalogueApiService } from '../../test-order/data-access/catalogue-api.service';
import { PatientHistoryApiService, PatientHistoryOrderDto, PatientHistoryResponseDto } from './patient-history-api.service';

export interface HistoryInvoiceRecord {
  id: string; orderId: string; total: number; amountReceived: number; balanceDue: number;
  paymentMode: string; payments: Array<{ id: string; amount: number; mode: string; recordedAt: string }>;
  status: 'paid' | 'partial' | 'unpaid'; createdAt: string;
}
export interface HistoryVisitRecord {
  invoiceRecord?: HistoryInvoiceRecord;
  visitId: string; visitCode: string; orderId: string; testIds: string[]; priority: string; visitType: string; fastingStatus: string;
  date: string; time: string; dateValue: string; invoiceId: string; tests: string[];
  refDoctor: string; amount: number; keyFinding: string; hasCritical: boolean;
  resultStatus: 'Completed' | 'Pending'; paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
  reports: { name: string; status: 'Generated' | 'Dispatched' | 'Pending'; reportId?: string }[];
  results: { parameter: string; value: number; unit: string; reference: string; date: string }[];
  sampleId: string | null; reportId: string | null; invoiceRecordId: string | null;
}
export interface HistoryPatientRecord {
  id: string; patientCode: string; name: string; firstName: string; lastName: string;
  dob: string; age: number; sex: string; mobile: string; bloodGroup: string; email: string; address: string;
  initials: string; avatarClass: string; visits: HistoryVisitRecord[];
}

/** Patient history is assembled only from the backend's linked local records. */
@Injectable({ providedIn: 'root' })
export class PatientHistoryFacade {
  private readonly patientsApi = inject(PatientApiService);
  private readonly catalogueApi = inject(CatalogueApiService);
  private readonly historyApi = inject(PatientHistoryApiService);
  private readonly _patients = signal<HistoryPatientRecord[]>([]);
  readonly patients = this._patients.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() { this.load().subscribe({ error: () => undefined }); }

  load(): Observable<HistoryPatientRecord[]> {
    this.loading.set(true);
    this.error.set('');
    return forkJoin({
      patients: this.patientsApi.search({ query: '', limit: 100 }),
      tests: this.catalogueApi.tests('', undefined, 100),
    }).pipe(
      switchMap(({ patients, tests }) => {
        const names = new Map(tests.data.items.map(test => [test.id, test.name]));
        const records = patients.data.items;
        if (!records.length) return of([] as HistoryPatientRecord[]);
        return forkJoin(records.map(patient => this.historyApi.get(patient.id).pipe(
          map(response => this.toPatient(response.data, names)),
        )));
      }),
      map(items => [...items].sort((a,b) => (b.visits[0]?.dateValue ?? '').localeCompare(a.visits[0]?.dateValue ?? ''))),
      tap(items => this._patients.set(items)),
      tap({ error: error => this.error.set(error?.message || 'Unable to load patient history from the local records.') }),
      finalize(() => this.loading.set(false)),
    );
  }

  private toPatient(history: PatientHistoryResponseDto, testNames: Map<string,string>): HistoryPatientRecord {
    const patient = history.patient;
    const name = [patient.givenName, patient.familyName].filter(Boolean).join(' ').trim() || 'Patient';
    const initials = name.split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join('').toUpperCase();
    const age = this.age(patient.dateOfBirth);
    const visits: HistoryVisitRecord[] = history.orders.map(item => this.toVisit(item, history, testNames));
    visits.sort((a,b) => b.dateValue.localeCompare(a.dateValue));
    return {
      id: patient.id, patientCode: patient.patientCode, name,
      firstName: patient.givenName || '', lastName: patient.familyName || '', dob: patient.dateOfBirth || '',
      age, sex: patient.administrativeSex || 'Not recorded',
      mobile: patient.mobile || '', bloodGroup: patient.bloodGroup || 'Unknown', email: patient.email || '', address: patient.address || '',
      initials: initials || 'P', avatarClass: 'av-t', visits,
    };
  }

  private toVisit(item: PatientHistoryOrderDto, history: PatientHistoryResponseDto, testNames: Map<string,string>): HistoryVisitRecord {
    const order = item.order;
    const visit = history.visits.find(candidate => candidate.id === order.visitId);
    const specimens = item.specimens ?? [];
    const latestResults = specimens.map(specimen => item.results
      .filter(candidate => candidate.specimenId === specimen.id)
      .sort((a,b) => b.revision - a.revision)[0]).filter((value): value is NonNullable<typeof value> => !!value);
    const result = [...latestResults].sort((a,b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
    const reports = [...(item.reports ?? [])].sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    const currentResultIds = new Set(latestResults.map(resultSet => resultSet.id));
    const currentReports = reports.filter(report => currentResultIds.has(report.resultSetId));
    const report = currentReports[0] ?? reports[0];
    const invoice = item.invoice;
    const tests = order.testIds.map(id => testNames.get(id) ?? id);
    const date = new Date(order.createdAt);
    const dateValue = Number.isNaN(date.getTime()) ? order.createdAt.slice(0,10) : date.toISOString().slice(0,10);
    const results = latestResults.flatMap(resultSet => resultSet.values
      .filter(value => value.valueKind === 'numeric' && Number.isFinite(value.valueNumeric))
      .map(value => ({
        parameter: value.analyteId, value: Number(value.valueNumeric), unit: value.unit ?? '',
        reference: value.referenceText ?? 'Not recorded',
        date: new Date(resultSet.updatedAt || order.createdAt).toLocaleDateString('en-IN'),
      })));
    const hasCritical = latestResults.some(resultSet => resultSet.values.some(value =>
      value.classification === 'critical_low' || value.classification === 'critical_high'));
    const allApproved = latestResults.length > 0 && latestResults.length === specimens.length &&
      latestResults.every(resultSet => resultSet.status === 'approved');
    const keyFinding = currentReports.length ? 'Report available'
      : reports.length ? 'Previous report available — current results are not yet finalized'
      : latestResults.some(resultSet => resultSet.status === 'submitted') ? 'Awaiting result validation'
      : latestResults.some(resultSet => resultSet.status === 'returned') ? 'Results returned for correction'
      : allApproved ? 'Results validated — report not generated'
      : specimens.some(specimen => specimen.status === 'processing') ? 'Sample in testing'
      : specimens.some(specimen => specimen.status === 'received') ? 'Sample received by the lab'
      : specimens.length ? 'Sample collected' : 'Order created — sample not yet collected';
    return {
      date: Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}),
      time: Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),
      invoiceRecord: invoice ? {
        id: invoice.invoiceNumber, orderId: order.id, total: invoice.totalPaise / 100,
        amountReceived: invoice.paidPaise / 100, balanceDue: invoice.balancePaise / 100,
        paymentMode: item.payments.at(-1)?.method ?? 'Not recorded',
        payments: item.payments.map(payment => ({ id: payment.paymentReference || 'Payment reference unavailable', amount: payment.amountPaise / 100, mode: payment.method, recordedAt: payment.recordedAt })),
        status: invoice.status === 'paid' ? 'paid' : invoice.status === 'partial' ? 'partial' : 'unpaid',
        createdAt: order.createdAt,
      } : undefined,
      visitId: order.visitId, visitCode: visit?.visitCode || order.orderCode, orderId: order.orderCode, testIds: [...order.testIds], priority: order.priority, visitType: visit?.visitType || 'Walk-in',
      fastingStatus: visit?.fastingStatus || 'Unknown',
      dateValue, invoiceId: invoice?.invoiceNumber ?? order.orderCode,
      tests, refDoctor: visit?.referringDoctor || 'Not recorded', amount: order.totalPaise / 100,
      keyFinding, hasCritical,
      resultStatus: currentReports.length || allApproved ? 'Completed' : 'Pending',
      paymentStatus: invoice?.status === 'paid' ? 'Paid' : invoice?.status === 'partial' ? 'Partial' : 'Unpaid',
      reports: reports.length ? reports.map(report => ({
        name: tests.join(', '), status: report.status === 'finalized' ? 'Dispatched' as const : 'Generated' as const,
        reportId: report.id,
      })) : tests.map(test => ({ name: test, status: 'Pending' as const })),
      results, sampleId: specimens[0]?.id ?? null, reportId: report?.id ?? null, invoiceRecordId: invoice?.id ?? null,
    };
  }

  private age(dob?: string): number {
    if (!dob) return 0;
    const birth = new Date(`${dob}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return 0;
    const now = new Date();
    let years = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) years--;
    return Math.max(0, years);
  }
}
