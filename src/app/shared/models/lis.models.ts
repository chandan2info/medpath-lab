// ─────────────────────────────────────────────
//  MedPath LIS — Shared Domain Models
// ─────────────────────────────────────────────

export type SampleStatus   = 'pending' | 'received' | 'processing' | 'ready' | 'awaiting-validation' | 'correction-required' | 'validated' | 'report-ready' | 'critical' | 'rejected' | 'dispatched';
export type Priority       = 'routine' | 'urgent' | 'stat';
export type Gender         = 'male' | 'female' | 'other';
export type PaymentMode    = 'cash' | 'upi' | 'card' | 'credit';
export type VisitType      = 'walk-in' | 'appointment' | 'home-visit';
export type FastingStatus  = 'fasting' | 'non-fasting' | 'post-meal' | 'unknown';
export type ResultFlag     = 'normal' | 'high' | 'low' | 'critical' | 'unavailable';

export interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  dob: string;
  ageYears: number;
  gender: Gender;
  bloodGroup: string;
  mobile: string;
  email?: string;
  address: string;
  visitCount: number;
  lastVisit?: string;
}

export interface LabTest {
  id: string;
  name: string;
  category: string;
  price: number;
  tatHours: number;
  tubeType: string;
  sampleType: string;
  prep: string;
}

export interface TestPackage {
  id: string;
  name: string;
  testIds: string[];
}

export interface TestOrder {
  test: LabTest;
  priority: Priority;
}

export interface Sample {
  id: string;
  accessionNumber?: string;
  patientId: string;
  patientName: string;
  dob?: string;
  gender?: Gender;
  refDoctor?: string;
  mobile?: string;
  visitType?: VisitType;
  fastingStatus?: FastingStatus;
  tests: string[];
  priority: Priority;
  status: SampleStatus;
  collectedAt: string;
  statusChangedAt?: string;
  etaLabel: string;
  rejectionReason?: string;
  tubes: Tube[];
}

export interface Tube {
  id: string;
  color: string;
  label: string;
  tests: string[];
}

export interface ResultParameter {
  id: string;
  name: string;
  value: string;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  refLabel: string;
  flag: ResultFlag;
}

export interface ResultGroup {
  title: string;
  parameters: ResultParameter[];
}

export interface Invoice {
  id: string;
  patientId: string;
  patientName: string;
  date: string;
  tests: LabTest[];
  discountPct: number;
  paymentMode: PaymentMode;
  paid: boolean;
}

export interface Visit {
  id: string;
  date: string;
  tests: string[];
  refDoctor: string;
  amount: number;
  invoiceId: string;
  keyFindings?: string;
  hasCritical: boolean;
}

export interface NavBadges {
  billing: number;
  reports: number;
  tracking: number;
}

export interface KpiCard {
  id: string;
  label: string;
  value: string | number;
  delta?: string;
  deltaUp?: boolean;
  icon: string;
  barPct?: number;
  barColor?: 'teal' | 'amber' | 'red';
}
