import { Priority } from '../../../shared/models/lis.models';

export type ValidationSampleStatus =
  | 'collected' | 'received' | 'processing' | 'results-entered'
  | 'awaiting-validation' | 'validated' | 'rejected';

export interface ValidationVisit {
  id: string;
  patientId: string;
  patientName: string;
  createdAt: string;
  status: 'registered' | 'ordered' | 'billed' | 'in-lab' | 'completed';
  ageYears?: string;
  gender?: string;
  mobile?: string;
  refDoctor?: string;
}

export interface ValidationOrder {
  id: string;
  visitId: string;
  patientId: string;
  testIds: string[];
  priority: Priority;
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
}

export interface ValidationSample {
  id: string;
  accessionNumber?: string;
  orderId: string;
  orderCode?: string;
  visitId: string;
  patientCode: string;
  patientName: string;
  gender?: 'male' | 'female' | 'other';
  dob?: string;
  testIds: string[];
  priority: Priority;
  status: ValidationSampleStatus;
  fastingStatus?: 'fasting' | 'non-fasting' | 'post-meal' | 'unknown';
  collectedAt: string;
  statusChangedAt?: string;
  collector: string;
  checklist: string[];
  notes: string;
  specimenGroups: Array<{ tubeType: string; sampleType: string; testIds: string[] }>;
}

export interface ValidationResultRecord {
  id: string;
  sampleId: string;
  status: 'draft' | 'awaiting-validation' | 'validated' | 'rejected';
  version?: number;
  revision?: number;
  values: Record<string, string>;
  parameterLabels?: Record<string, string>;
  parameterDetails?: Record<string, {
    unit: string;
    range: string;
    flag: 'normal' | 'high' | 'low' | 'critical' | 'unavailable';
    method: string;
  }>;
  updatedAt: string;
  reviewer?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface ValidationReport {
  id: string;
  reportNumber?: string;
  sampleId: string;
  resultId: string;
  status: 'generated' | 'dispatched';
  generatedAt: string;
  dispatchedAt?: string;
  dispatchMode?: string;
}
