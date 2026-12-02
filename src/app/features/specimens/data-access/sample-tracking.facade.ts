import { Injectable, computed, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { Sample } from '../../../shared/models/lis.models';
import { LabWorkflowFacade, MockLabSample, MockSampleStatus } from '../../../features/workflow/data-access/lab-workflow.facade';
import { SpecimenApiService } from './specimen-api.service';

export type SpecimenAction = 'receive' | 'start-processing' | 'results-entered' | 'reject' | 'recollect';

@Injectable({ providedIn: 'root' })
export class SampleTrackingFacade {
  private readonly workflowStore = inject(LabWorkflowFacade);
  private readonly specimenApi = inject(SpecimenApiService);

  /** The local workflow projection is refreshed only after a backend transition succeeds. */
  readonly samples = computed(() => this.workflowStore.samples().map(sample => this.toTrackingSample(sample)));

  getById(id: string | null | undefined): Sample | undefined {
    return id ? this.samples().find(sample => sample.id === id) : undefined;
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
    return this.specimenApi.get(sampleId).pipe(
      switchMap(response => {
        const version = response.data.version;
        if (action === 'reject') return this.specimenApi.reject(sampleId, reason, version);
        if (action === 'recollect') return this.specimenApi.recollect(sampleId, reason);
        return this.specimenApi.transition(sampleId, action, version);
      }),
      map(response => {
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
        if (nextStatus) this.workflowStore.updateSampleStatus(sampleId, nextStatus);
        return this.getById(sampleId);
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

  private toTrackingSample(sample: MockLabSample): Sample {
    const visit = this.workflowStore.visits().find(item => item.id === sample.visitId);
    const result = this.workflowStore.results().find(item => item.sampleId === sample.id);
    const status: Sample['status'] = sample.status === 'collected' ? 'pending'
      : sample.status === 'received' ? 'received'
      : sample.status === 'processing' ? 'processing'
      : sample.status === 'rejected' ? 'rejected'
      : result?.status === 'rejected' ? 'correction-required'
      : sample.status === 'validated' ? (this.workflowStore.reports().some(report => report.sampleId === sample.id && report.status === 'dispatched') ? 'dispatched'
        : this.workflowStore.reports().some(report => report.sampleId === sample.id && report.status === 'generated') ? 'report-ready' : 'validated')
      : sample.status === 'results-entered' ? 'ready'
      : sample.status === 'awaiting-validation' ? (Object.values(result?.parameterDetails ?? {}).some(detail => detail.flag === 'critical') ? 'critical' : 'awaiting-validation')
      : 'ready';
    return {
      id:sample.id, patientId:sample.patientId, patientName:sample.patientName, dob:sample.dob,
      gender:sample.gender, refDoctor:visit?.refDoctor, mobile:visit?.mobile,
      visitType:'walk-in', fastingStatus:sample.fastingStatus, tests:[...sample.testIds],
      priority:sample.priority, status, collectedAt:sample.collectedAt, statusChangedAt:sample.statusChangedAt,
      etaLabel:status === 'dispatched' ? 'Done' : status === 'report-ready' ? 'Report ready' : status === 'validated' ? 'Validated' : status === 'awaiting-validation' || status === 'critical' ? 'Review' : status === 'ready' ? 'Ready for entry' : 'In progress',
      tubes:sample.specimenGroups.map((group, index) => ({
        id:`${sample.id}-${index + 1}`, color:group.tubeType.includes('Purple') ? '#9F4BA8' : group.tubeType.includes('Grey') ? '#687076' : '#D69B25',
        label:group.tubeType, tests:[...group.testIds],
      })),
    };
  }
}
