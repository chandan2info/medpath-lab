import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, tap, switchMap } from 'rxjs';
import { ReportsApiService, ReportDto } from './reports-api.service';
import { PatientFlowFacade } from '../../test-order/data-access/patient-flow.facade';

export type ReportStatus = 'pending' | 'generated' | 'dispatched';
export type ResultFlag = 'high' | 'low' | 'critical' | 'normal' | 'unavailable';

export interface ResultRow {
  name: string;
  method?: string;
  result: string;
  unit: string;
  ref: string;
  flag: ResultFlag;
}
export interface ReportRow {
  id: string;
  version: number;
  patientName: string;
  patientCode: string;
  test: string;
  date: string;
  status: ReportStatus;
  invoiceNumber?: string;
  invoiceTotalPaise: number;
  invoicePaidPaise: number;
  invoiceBalancePaise: number;
  invoiceStatus: string;
  releaseEligible: boolean;
}
export interface ReportDetail {
  patientAgeSex: string;
  collectedOn: string;
  referredBy: string;
  reportedOn: string;
  testTitle: string;
  testNames: string[];
  sampleId: string;
  note: string;
  specimen: string;
  fasting: string;
  groupTitle: string;
  rows: ResultRow[];
  authorisedBy: string;
  qualification: string;
}

/** API-backed report register and report detail projection. */
@Injectable({ providedIn: 'root' })
export class ReportsFacade {
  private readonly api = inject(ReportsApiService);
  private readonly patientFlow = inject(PatientFlowFacade);
  private readonly records = signal<ReportDto[]>([]);
  readonly reports = computed<ReportRow[]>(() => this.records().map(report => this.toRow(report)));

  refresh(): Observable<void> {
    return this.api.list({ limit: 100 }).pipe(
      tap(response => this.records.set(response.data.items)),
      map(() => undefined),
    );
  }

  getReportDetail(reportId: string, snapshot?: ReportDto): ReportDetail | null {
    const report = snapshot ?? this.records().find(item => item.id === reportId);
    return report && report.id === reportId ? this.toDetail(report) : null;
  }

  getVersion(reportId: string, version: number): Observable<ReportDto> {
    return this.api.getVersion(reportId, version).pipe(map(response => response.data));
  }

  correct(reportId: string, reason: string): Observable<ReportDto> {
    return this.api.correct(reportId, reason.trim(), 'medpath-default-v1').pipe(
      map(response => response.data),
      tap(corrected => this.records.update(items => [corrected, ...items.filter(item => item.id !== corrected.id)])),
    );
  }

  markAsDispatched(reportId: string, version: number, channel: 'portal' | 'email' | 'sms' | 'print', recipientRef = ''): Observable<void> {
    return this.api.recordDelivery(reportId, version, channel, recipientRef || undefined).pipe(
      switchMap(() => this.refresh()),
      map(() => undefined),
    );
  }

  content(reportId: string, version: number): Observable<Blob> {
    return this.api.content(reportId, version);
  }

  private toRow(report: ReportDto): ReportRow {
    const testNames = (report.testIds ?? []).map(id => this.patientFlow.allTests.find(test => test.id === id)?.name ?? id);
    return {
      id: report.id, version: report.version,
      patientName: report.patientName ?? 'Unknown patient',
      patientCode: report.patientCode ?? 'Not available',
      test: testNames.join(', ') || 'Not available',
      date: this.formatDate(report.createdAt),
      status: report.status === 'finalized' ? 'dispatched' : report.status === 'void' ? 'pending' : 'generated',
      invoiceNumber: report.invoiceNumber ?? '',
      invoiceTotalPaise: report.invoiceTotalPaise ?? 0,
      invoicePaidPaise: report.invoicePaidPaise ?? 0,
      invoiceBalancePaise: report.invoiceBalancePaise ?? 0,
      invoiceStatus: report.invoiceStatus ?? 'unknown',
      releaseEligible: (report.invoiceTotalPaise ?? 0) > 0 && (report.invoiceBalancePaise ?? 0) <= 0 &&
         (report.invoicePaidPaise ?? 0) >= (report.invoiceTotalPaise ?? 0),
    };
  }

  private toDetail(report: ReportDto): ReportDetail {
    const testNames = (report.testIds ?? []).map(id => this.patientFlow.allTests.find(test => test.id === id)?.name ?? id);
    const values = report.values ?? [];
    const rows: ResultRow[] = values.map(value => ({
      name: value.analyteId,
      method: undefined,
      result: value.valueKind === 'numeric' ? String(value.valueNumeric ?? 'Not available')
        : value.valueKind === 'boolean' ? String(value.valueBoolean ?? 'Not available')
        : value.valueText ?? value.valueCode ?? 'Not available',
      unit: value.unit || 'Not configured',
      ref: value.referenceText || 'Not configured',
      flag: value.classification === 'critical_low' || value.classification === 'critical_high' ? 'critical'
        : value.classification === 'high' ? 'high'
        : value.classification === 'low' ? 'low'
        : value.classification === 'normal' ? 'normal' : 'unavailable',
    }));
    return {
      patientAgeSex: `${this.age(report.dateOfBirth)} / ${report.administrativeSex || 'Not recorded'}`,
      collectedOn: this.formatDateTime(report.collectedAt),
      referredBy: 'Not recorded',
      reportedOn: this.formatDateTime(report.createdAt),
      testTitle: testNames.join(' + ') || 'Not available',
      testNames,
      sampleId: report.sampleId ?? '',
      note: 'Result values and reference intervals are displayed as saved in the approved result set.',
      specimen: (report.specimenTypes ?? []).join(', ') || 'Not recorded',
      fasting: 'Not recorded',
      groupTitle: [...new Set(testNames.map(name => this.patientFlow.allTests.find(test => test.name === name)?.category).filter(Boolean))].join(' · ') || 'Not available',
      rows,
      authorisedBy: report.reviewedBy || 'Not available',
      qualification: 'Not available',
    };
  }

  private age(dob?: string): string {
    if (!dob) return 'Age not recorded';
    const birth = new Date(`${dob}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return 'Age not recorded';
    const now = new Date();
    let years = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) years--;
    return `${years} years`;
  }
  private formatDate(value?: string): string {
    if (!value) return 'Not available';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  private formatDateTime(value?: string): string {
    if (!value) return 'Not available';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }
}
