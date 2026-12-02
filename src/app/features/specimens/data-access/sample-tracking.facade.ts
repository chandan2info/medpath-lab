import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, switchMap, tap, finalize } from 'rxjs';
import { Sample } from '../../../shared/models/lis.models';
import { LabWorkflowFacade, MockSampleStatus } from '../../../features/workflow/data-access/lab-workflow.facade';
import { SpecimenApiService, SpecimenDto } from './specimen-api.service';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';

export type SpecimenAction = 'receive' | 'start-processing' | 'results-entered' | 'reject' | 'recollect';

@Injectable({ providedIn: 'root' })
export class SampleTrackingFacade {
  private readonly workflowStore = inject(LabWorkflowFacade);
  private readonly specimenApi = inject(SpecimenApiService);
  private readonly idempotency = inject(IdempotencyKeyService);
  private readonly _samples = signal<Sample[]>([]);
  private readonly pendingActionKeys = new Map<string, string>();
  private readonly pendingActionSignatures = new Map<string, string>();

  readonly samples = this._samples.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    this.loadSamples().subscribe({ error: () => undefined });
  }

  loadSamples(): Observable<Sample[]> {
    this.loading.set(true);
    this.error.set('');
    return this.specimenApi.queue({ limit: 100 }).pipe(
      map(response => response.data.items.map(item => this.toTrackingSample(item))),
      tap(samples => this._samples.set(samples)),
      tap({ error: error => this.error.set(error?.message || 'Unable to load the local specimen register.') }),
      finalize(() => this.loading.set(false)),
    );
  }

  getById(id: string | null | undefined): Sample | undefined {
    return id ? this.samples().find(sample => sample.id === id || sample.accessionNumber === id) : undefined;
  }

  getLatestByPatientId(patientId: string | null | undefined): Sample | undefined {
    return patientId ? this.samples().find(sample => sample.patientId === patientId) : undefined;
  }

  createFromCollection(input: Omit<Sample, 'id'>, persistedSampleId?: string): Sample {
    const now = new Date();
    const datePart = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prefix = `SMP-${datePart}-`;
    const highest = this.samples().reduce((value, sample) => {
      if (!sample.id.startsWith(prefix)) return value;
      const sequence = Number(sample.id.slice(prefix.length));
      return Number.isInteger(sequence) ? Math.max(value, sequence) : value;
    }, 0);
    return { ...input, id: persistedSampleId ?? `${prefix}${String(highest + 1).padStart(3, '0')}` };
  }

  transition(sampleId: string, action: SpecimenAction, reason = ''): Observable<Sample | undefined> {
    const signature = `${sampleId}|${action}|${reason.trim()}`;
    let key = this.pendingActionKeys.get(sampleId);
    if (!key || this.pendingActionSignatures.get(sampleId) !== signature) {
      key = this.idempotency.create();
      this.pendingActionKeys.set(sampleId, key);
      this.pendingActionSignatures.set(sampleId, signature);
    }
    const idempotencyKey = key;
    return this.specimenApi.get(sampleId).pipe(
      switchMap(response => {
        const version = response.data.version;
        if (action === 'reject') return this.specimenApi.reject(sampleId, reason, version, idempotencyKey);
        if (action === 'recollect') return this.specimenApi.recollect(sampleId, reason, idempotencyKey);
        return this.specimenApi.transition(sampleId, action, version, idempotencyKey);
      }),
      map(response => {
        this.pendingActionKeys.delete(sampleId);
        this.pendingActionSignatures.delete(sampleId);
        const sample = this.toTrackingSample(response.data);
        this._samples.update(current => [sample, ...current.filter(item => item.id !== sample.id)]);
        const workflowStatus: Record<string, MockSampleStatus> = {
          collected: 'collected',
          received: 'received',
          processing: 'processing',
          results_entered: 'results-entered',
          awaiting_validation: 'awaiting-validation',
          validated: 'validated',
          rejected: 'rejected',
        };
        const nextStatus = workflowStatus[response.data.status];
        if (nextStatus) {
          try { this.workflowStore.updateSampleStatus(response.data.id, nextStatus); }
          catch { /* The backend register remains authoritative if no local projection exists. */ }
        }
        return sample;
      }),
    );
  }

  receiveSample(sampleId: string): Observable<Sample | undefined> {
    return this.transition(sampleId, 'receive');
  }

  startProcessing(sampleId: string): Observable<Sample | undefined> {
    return this.transition(sampleId, 'start-processing');
  }

  markResultsEntered(sampleId: string): Observable<Sample | undefined> {
    return this.transition(sampleId, 'results-entered');
  }

  rejectSample(sampleId: string, reason: string): Observable<Sample | undefined> {
    return this.transition(sampleId, 'reject', reason.trim());
  }

  requestRecollection(sampleId: string, reason: string): Observable<Sample | undefined> {
    return this.transition(sampleId, 'recollect', reason.trim());
  }

  private toTrackingSample(specimen: SpecimenDto): Sample {
    const status: Sample['status'] = specimen.status === 'collected' ? 'pending'
      : specimen.status === 'received' ? 'received'
      : specimen.status === 'processing' ? 'processing'
      : specimen.status === 'results_entered' ? 'ready'
      : specimen.status === 'awaiting_validation' ? 'awaiting-validation'
      : specimen.status === 'validated' ? 'validated'
      : specimen.status === 'rejected' ? 'rejected'
      : 'pending';
    return {
      id: specimen.id,
      accessionNumber: specimen.accessionNumber,
      patientId: specimen.patientId ?? '',
      patientName: specimen.patientName ?? 'Unknown patient',
      tests: [...(specimen.testIds ?? [])],
      priority: specimen.priority ?? 'routine',
      status,
      collectedAt: specimen.collectedAt ?? '',
      statusChangedAt: specimen.statusChangedAt,
      fastingStatus: specimen.fastingStatus as Sample['fastingStatus'],
      visitType: 'walk-in',
      etaLabel: status === 'validated' ? 'Validated' : status === 'ready' ? 'Ready for entry'
        : status === 'awaiting-validation' ? 'Review' : status === 'rejected' ? 'Recollection'
        : status === 'pending' ? 'Pending receipt' : 'In progress',
      tubes: (specimen.specimenGroups ?? []).map((group, index) => ({
        id: `${specimen.accessionNumber}-${index + 1}`,
        color: group.containerType.includes('Purple') ? '#9F4BA8'
          : group.containerType.includes('Grey') ? '#687076'
          : group.containerType.includes('Red') || group.containerType.includes('Gold') ? '#E24B4A' : '#D69B25',
        label: group.containerType,
        tests: [...group.testIds],
      })),
    };
  }
}
