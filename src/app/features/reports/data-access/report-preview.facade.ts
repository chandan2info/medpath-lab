// ─────────────────────────────────────────────────────────────
//  MedPath LIS — Report Preview Service
//  Staging buffer between ResultEntry and ReportPreview.
//  Holds the in-progress result set so the preview screen
//  reflects the user's current selections without re-fetching.
//  Cleared after finalisation or cancellation.
// ─────────────────────────────────────────────────────────────
import { Injectable, signal } from '@angular/core';
import { ResultParameter } from '../../../shared/models/lis.models';

export interface ReportPreviewData {
  // Patient & sample identifiers
  patientName:  string;
  patientId:    string;
  ageGender:    string;
  referredBy:   string;
  sampleId:     string;
  sampleType:   string;
  collectedAt:  string;
  reportedAt:   string;
  priority:     'STAT' | 'Routine';

  // Test section
  testName:     string;
  testCode:     string;
  department:   string;
  criticalNote: string | null;

  // Results
  params: ResultParameter[];

  // Lab identity
  labName:      string;
  labAddress:   string;
  labPhone:     string;
  labAccreditation: string;
  authorisedBy: string;
  authorisedRole: string;
  authorisedReg: string;

  // Report metadata
  reportDate:   string;
  verifyUrl:    string;
  invoiceId:    string;

  // Display settings (carried from ReportSettings panel)
  showRefRange:     boolean;
  showFlags:        boolean;
  showNotes:        boolean;
  showQrCode:       boolean;
  showAccreditation: boolean;
  paperSize:        'A4' | 'Letter';
  orientation:      'portrait' | 'landscape';
  template:         'Standard Template' | 'Compact Template' | 'Detailed Template';
}

/** Empty fallback prevents a direct route from displaying synthetic patient or result data. */
const DEFAULT_DATA: ReportPreviewData = {
  patientName: '', patientId: '', ageGender: '', referredBy: '',
  sampleId: '', sampleType: '', collectedAt: '', reportedAt: '',
  priority: 'Routine',
  testName: '', testCode: '', department: '', criticalNote: null,
  params: [],
  labName: '', labAddress: '', labPhone: '', labAccreditation: '',
  authorisedBy: '', authorisedRole: '', authorisedReg: '',
  reportDate: '', verifyUrl: '', invoiceId: '',
  showRefRange: true, showFlags: true, showNotes: true, showQrCode: true,
  showAccreditation: true, paperSize: 'A4', orientation: 'portrait',
  template: 'Standard Template',
};

@Injectable({ providedIn: 'root' })
export class ReportPreviewFacade {
  private _data = signal<ReportPreviewData>(DEFAULT_DATA);

  /** Read-only snapshot for the preview component */
  readonly data = this._data.asReadonly();

  /** Stage new preview data (called from ResultEntryComponent before navigating) */
  stage(data: Partial<ReportPreviewData>): void {
    this._data.update(current => ({ ...current, ...data }));
  }

  /** Update a single display-settings field without replacing everything */
  updateSetting<K extends keyof ReportPreviewData>(key: K, value: ReportPreviewData[K]): void {
    this._data.update(current => ({ ...current, [key]: value }));
  }

  /** Reset to defaults after finalisation or cancel */
  clear(): void {
    this._data.set({ ...DEFAULT_DATA });
  }
}
