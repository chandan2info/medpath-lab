import { Injectable, computed } from '@angular/core';
import { Sample } from '../../../shared/models/lis.models';
import { LabWorkflowFacade, MockLabSample, MockSampleStatus } from '../../../features/workflow/data-access/lab-workflow.facade';

@Injectable({ providedIn: 'root' })
export class SampleTrackingFacade {
  constructor(private readonly workflowStore: LabWorkflowFacade) {}

  /** The workflow repository is the single source for both collection and tracking. */
  readonly samples = computed(() => this.workflowStore.samples().map(sample => this.toTrackingSample(sample)));

  getById(id: string | null | undefined): Sample | undefined {
    return id ? this.samples().find(sample => sample.id === id) : undefined;
  }

  getLatestByPatientId(patientId: string | null | undefined): Sample | undefined {
    return patientId ? this.samples().find(sample => sample.patientId === patientId) : undefined;
  }

  /** Collection assigns the same accession ID to the tracking and workflow records. */
  createFromCollection(input: Omit<Sample, 'id'>, persistedSampleId?: string): Sample {
    const now = new Date();
    const datePart = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prefix = `SMP-${datePart}-`;
    const highest = this.samples().reduce((value, sample) => {
      if (!sample.id.startsWith(prefix)) return value;
      const sequence = Number(sample.id.slice(prefix.length));
      return Number.isInteger(sequence) ? Math.max(value, sequence) : value;
    }, 0);
    return { ...input, id:persistedSampleId ?? `${prefix}${String(highest + 1).padStart(3, '0')}` };
  }

  updateStatus(sampleId: string, status: Sample['status']): Sample | undefined {
    const current = this.getById(sampleId);
    if (!current) return undefined;
    const workflowStatus: Partial<Record<Sample['status'], MockSampleStatus>> = {
      pending:'collected', received:'received', processing:'processing', ready:'results-entered',
      critical:'awaiting-validation', rejected:'rejected', dispatched:'validated',
    };
    const nextStatus = workflowStatus[status];
    const workflowSample = this.workflowStore.samples().find(sample => sample.id === sampleId);
    const alreadyValidated = status === 'ready' && workflowSample?.status === 'validated';
    if (nextStatus && !alreadyValidated) this.workflowStore.updateSampleStatus(sampleId, nextStatus);
    return this.getById(sampleId);
  }

  receiveSample(sampleId: string): Sample | undefined { return this.updateStatus(sampleId, 'received'); }
  startProcessing(sampleId: string): Sample | undefined { return this.updateStatus(sampleId, 'processing'); }
  rejectSample(sampleId: string, reason: string): Sample | undefined {
    const sample = this.updateStatus(sampleId, 'rejected');
    return sample ? { ...sample, rejectionReason:reason.trim() } : undefined;
  }
  requestRecollection(sampleId: string): Sample | undefined { return this.updateStatus(sampleId, 'pending'); }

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
