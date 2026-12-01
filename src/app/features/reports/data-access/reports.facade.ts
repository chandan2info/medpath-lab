import { Injectable, computed, inject } from '@angular/core';
import { LabWorkflowFacade } from '../../../features/workflow/data-access/lab-workflow.facade';
import { PatientFlowFacade } from '../../test-order/data-access/patient-flow.facade';
import { createDemoTests, flagFromValue } from '../../results/data-access/result-entry.facade';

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
  patientName: string;
  patientId: string;
  test: string;
  date: string;
  status: ReportStatus;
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

/**
 * Reports data boundary. Rows are joined from the live local workflow store;
 * replace this provider with API calls when the backend is available.
 */
@Injectable({ providedIn: 'root' })
export class ReportsFacade {
  private readonly workflowStore = inject(LabWorkflowFacade);
  private readonly patientFlow = inject(PatientFlowFacade);
  readonly reports = computed(() => this.workflowStore.reports()
    .map(report => this.joinWorkflowReport(report.id))
    .filter((joined): joined is NonNullable<ReturnType<ReportsFacade['joinWorkflowReport']>> => !!joined)
    .map(joined => this.workflowRow(joined)));

  getReportDetail(reportId: string): ReportDetail | null {
    const joined = this.joinWorkflowReport(reportId);
    return joined ? this.workflowDetail(joined) : null;
  }

  markAsDispatched(reportId: string): void {
    const report = this.workflowStore.reports().find(item => item.id === reportId);
    if (report && report.status !== 'dispatched') this.workflowStore.dispatchReport(reportId, 'reports');
  }

  private joinWorkflowReport(reportId: string) {
    const report = this.workflowStore.reports().find(item => item.id === reportId);
    if (!report) return null;
    const sample = this.workflowStore.samples().find(item => item.id === report.sampleId);
    const result = this.workflowStore.results().find(item => item.id === report.resultId && item.sampleId === report.sampleId);
    const visit = sample && this.workflowStore.visits().find(item => item.id === sample.visitId && item.patientId === sample.patientId);
    const order = sample && this.workflowStore.orders().find(item => item.id === sample.orderId && item.visitId === sample.visitId);
    return sample && result && visit && order ? { report, sample, result, visit, order } : null;
  }

  private workflowRow(joined: NonNullable<ReturnType<ReportsFacade['joinWorkflowReport']>>): ReportRow {
    const testNames = joined.order.testIds.map(id => this.patientFlow.allTests.find(test => test.id === id)?.name ?? id);
    return {
      id: joined.report.id,
      patientName: joined.visit.patientName,
      patientId: joined.visit.patientId,
      test: testNames.join(', '),
      date: this.formatDate(joined.report.generatedAt),
      status: joined.report.status,
    };
  }

  private workflowDetail(joined: NonNullable<ReturnType<ReportsFacade['joinWorkflowReport']>>): ReportDetail {
    const testDetails = joined.order.testIds.map(id => this.patientFlow.allTests.find(test => test.id === id));
    const recordedAge = Number.parseInt(joined.visit.ageYears ?? '', 10);
    const profileTests = createDemoTests(
      joined.order.testIds,
      this.patientFlow.allTests,
      joined.sample.gender ?? joined.visit.gender?.toLowerCase(),
      joined.sample.dob,
      joined.sample.collectedAt,
      Number.isFinite(recordedAge) ? recordedAge : undefined,
    );
    const profileParameters = new Map<string, (typeof profileTests)[number]['parameters'][number]>(profileTests.flatMap(test => test.parameters.map(parameter => [`${test.id}.${parameter.id}`, parameter] as [string, typeof parameter])));
    const rows: ResultRow[] = Object.entries(joined.result.values).map(([key, value]) => {
      const storedDetails = joined.result.parameterDetails?.[key];
      const configuredDetails = profileParameters.get(key);
      const details = storedDetails ?? configuredDetails;
      const rawRange = details?.range?.trim() ?? '';
      const range = /^(configured range|as per lab reference)$/i.test(rawRange) ? '' : rawRange;
      const hasNumericRange = /[0-9]/.test(range);
      return ({
      name: joined.result.parameterLabels?.[key] || key,
      method: details?.method,
      result: value || 'Not available',
      unit: details?.unit || 'Not available',
      ref: range || 'Not available',
      flag: storedDetails?.flag ?? (hasNumericRange ? flagFromValue(value, range, configuredDetails?.criticalLow, configuredDetails?.criticalHigh) : 'unavailable'),
    });
    });
    const dateTime = (value: string) => new Date(value).toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    return {
      patientAgeSex: `${joined.visit.ageYears || 'Not available'} / ${joined.visit.gender || 'Not available'}`,
      collectedOn: dateTime(joined.sample.collectedAt),
      referredBy: joined.visit.refDoctor || 'Not recorded',
      reportedOn: dateTime(joined.report.generatedAt),
      testTitle: testDetails.map(test => test?.name).filter(Boolean).join(' + ') || 'Not available',
      testNames: joined.order.testIds.map(id => this.patientFlow.allTests.find(test => test.id === id)?.name ?? id),
      sampleId: joined.sample.id,
      note: 'Illustrative demo values and reference intervals only. Verify against the laboratory validated method and patient-specific reference intervals before clinical use.',
      specimen: joined.sample.specimenGroups.map(group => group.sampleType).filter(Boolean).join(', ') || 'Not available',
      fasting: joined.sample.fastingStatus === 'fasting' ? 'Fasting'
        : joined.sample.fastingStatus === 'non-fasting' ? 'Non-fasting'
        : joined.sample.fastingStatus === 'post-meal' ? 'Post-meal' : 'Not recorded',
      groupTitle: [...new Set(testDetails.map(test => test?.category).filter(Boolean))].join(' · ') || 'Not available',
      rows,
      authorisedBy: joined.result.reviewer || 'Not available',
      qualification: 'Not available',
    };
  }

  private formatDate(value: string): string {
    return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
}
