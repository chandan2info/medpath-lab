import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, map, tap, finalize, catchError, of, switchMap, throwError } from 'rxjs';
import { ValidationOrder, ValidationSample, ValidationReport, ValidationResultRecord, ValidationSampleStatus, ValidationVisit } from './result-validation.models';
import { ResultsApiService, ResultSetDto } from './results-api.service';
import { SpecimenApiService, SpecimenDto } from '../../specimens/data-access/specimen-api.service';
import { ReportsApiService, ReportDto } from '../../reports/data-access/reports-api.service';

/** API-backed validation workspace. No browser mock repository is used for clinical decisions. */
@Injectable({ providedIn: 'root' })
export class ResultValidationFacade {
  private readonly resultsApi = inject(ResultsApiService);
  private readonly specimensApi = inject(SpecimenApiService);
  private readonly reportsApi = inject(ReportsApiService);
  private readonly _results = signal<ValidationResultRecord[]>([]);
  private readonly _samples = signal<ValidationSample[]>([]);
  private readonly _reports = signal<ValidationReport[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly visits = computed<ValidationVisit[]>(() => []);
  readonly orders = computed<ValidationOrder[]>(() => []);
  readonly samples = this._samples.asReadonly();
  readonly results = this._results.asReadonly();
  readonly reports = this._reports.asReadonly();

  constructor() { this.refresh().subscribe({ error: () => undefined }); }

  refresh(): Observable<void> {
    this.loading.set(true);
    this.error.set('');
    return forkJoin({
      results: this.resultsApi.list(),
      specimens: this.specimensApi.queue({ limit: 100 }),
      reports: this.reportsApi.list({ limit: 100 }),
    }).pipe(
      tap(({ results, specimens, reports }) => {
        const mappedResults = results.data.items.map(item => this.toResult(item));
        const mappedSamples = specimens.data.items.map(item => this.toSample(item));
        const sampleByResult = new Map(mappedResults.map(item => [item.id, item.sampleId]));
        const sampleByAccession = new Map(mappedSamples
          .filter(sample => !!sample.accessionNumber)
          .map(sample => [sample.accessionNumber!, sample.id]));
        const mappedReports = reports.data.items.map(item => this.toReport(item, sampleByResult, sampleByAccession));
        this._results.set(mappedResults);
        this._samples.set(mappedSamples);
        this._reports.set(mappedReports);
      }),
      map(() => undefined),
      tap({ error: error => this.error.set(error?.message || 'Unable to load result validation data from the local API.') }),
      finalize(() => this.loading.set(false)),
    );
  }

  approve(sampleId: string, _reviewer: string, note = ''): Observable<ValidationResultRecord> {
    const result = this.findBySample(sampleId);
    return this.resultsApi.decide(result.id, 'approve', note, result.version ?? 0).pipe(
      map(response => this.toResult(response.data)),
      tap(updated => this.replaceResult(updated)),
    );
  }

  returnForCorrection(sampleId: string, _reviewer: string, note: string): Observable<ValidationResultRecord> {
    const result = this.findBySample(sampleId);
    return this.resultsApi.decide(result.id, 'return', note, result.version ?? 0).pipe(
      map(response => this.toResult(response.data)),
      tap(updated => this.replaceResult(updated)),
    );
  }

  generateReport(sampleId: string): Observable<ValidationReport> {
    const result = this.findBySample(sampleId);
    if (result.status !== 'validated') {
      throw new Error('Only approved results can be used to generate a report.');
    }
    const sampleByResult = new Map([[result.id, sampleId]]);
    const sampleByAccession = new Map(this._samples()
      .filter(sample => !!sample.accessionNumber)
      .map(sample => [sample.accessionNumber!, sample.id]));

    // Approval/report generation can be retried after a lost response. Check the
    // persisted report register first so an existing report is treated as success.
    return this.reportsApi.list({ limit: 100 }).pipe(
      switchMap(response => {
        const existing = response.data.items.find(report => report.resultSetId === result.id);
        if (existing) return of(existing);
        return this.reportsApi.generate(result.id, 'medpath-default-v1').pipe(
          map(generated => generated.data),
          catchError(error => this.reportsApi.list({ limit: 100 }).pipe(
            map(latest => latest.data.items.find(report => report.resultSetId === result.id) ?? null),
            switchMap(persisted => persisted ? of(persisted) : throwError(() => error)),
          )),
        );
      }),
      map(report => this.toReport(report, sampleByResult, sampleByAccession)),
      tap(report => this._reports.update(items => [report, ...items.filter(item => item.id !== report.id)])),
    );
  }

  private findBySample(sampleId: string): ValidationResultRecord {
    const result = this._results().find(item => item.sampleId === sampleId);
    if (!result) throw new Error('No saved result set was found for this specimen.');
    return result;
  }

  private replaceResult(result: ValidationResultRecord): void {
    this._results.update(items => [result, ...items.filter(item => item.id !== result.id)]);
  }

  private toResult(dto: ResultSetDto): ValidationResultRecord {
    const values: Record<string, string> = {};
    const parameterLabels: Record<string, string> = {};
    const parameterDetails: NonNullable<ValidationResultRecord['parameterDetails']> = {};
    for (const item of dto.values ?? []) {
      const key = item.analyteId;
      values[key] = item.valueKind === 'numeric' ? String(item.valueNumeric ?? '')
        : item.valueKind === 'boolean' ? String(item.valueBoolean ?? '')
        : item.valueText ?? item.valueCode ?? '';
      parameterLabels[key] = item.analyteId;
      parameterDetails[key] = {
        unit: item.unit ?? '',
        range: item.referenceText ?? '',
        flag: item.classification === 'critical_low' || item.classification === 'critical_high' ? 'critical'
          : item.classification === 'high' ? 'high'
          : item.classification === 'low' ? 'low'
          : item.classification === 'normal' ? 'normal' : 'unavailable',
        method: '',
      };
    }
    const status: ValidationResultRecord['status'] = dto.status === 'submitted' ? 'awaiting-validation'
      : dto.status === 'approved' ? 'validated'
      : dto.status === 'returned' ? 'rejected' : 'draft';
    return {
      id: dto.id, sampleId: dto.specimenId, status, values, parameterLabels, parameterDetails,
      updatedAt: dto.updatedAt || dto.createdAt || '', reviewer: dto.reviewedBy, reviewedAt: dto.reviewedAt,
      reviewNote: dto.reviewNote, version: dto.version, revision: dto.revision,
    };
  }

  private toSample(dto: SpecimenDto): ValidationSample {
    const status: ValidationSampleStatus = dto.status === 'results_entered' ? 'results-entered'
      : dto.status === 'awaiting_validation' ? 'awaiting-validation'
      : dto.status as ValidationSampleStatus;
    return {
      id: dto.id, accessionNumber: dto.accessionNumber, orderId: dto.orderId, orderCode: dto.orderCode,
      visitId: '', patientCode: dto.patientCode || '',
      patientName: dto.patientName ?? 'Unknown patient', testIds: dto.testIds ?? [],
      priority: dto.priority ?? 'routine', status, collectedAt: dto.collectedAt ?? '',
      statusChangedAt: dto.statusChangedAt, collector: dto.collector ?? '',
      fastingStatus: dto.fastingStatus as ValidationSample['fastingStatus'],
      checklist: dto.checklist ?? [], notes: dto.notes ?? '',
      specimenGroups: (dto.specimenGroups ?? []).map(group => ({
        tubeType: group.containerType, sampleType: group.specimenType, testIds: group.testIds,
      })),
    };
  }

  private toReport(dto: ReportDto, sampleByResult: Map<string, string>,
                   sampleByAccession: Map<string, string> = new Map()): ValidationReport {
    return {
      id: dto.id, reportNumber: dto.reportNumber,
      sampleId: sampleByResult.get(dto.resultSetId) ?? sampleByAccession.get(dto.sampleId ?? dto.accessionNumber ?? '') ?? '',
      resultId: dto.resultSetId,
      status: dto.status === 'finalized' ? 'dispatched' : 'generated',
      generatedAt: dto.createdAt,
      dispatchedAt: dto.status === 'finalized' ? dto.createdAt : undefined,
      dispatchMode: undefined,
    };
  }
}
