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

/** Direct-route fallback uses the same synthetic patient as the seeded local workflow. */
const PREVIEW_NOW = new Date();
const PREVIEW_TIME = PREVIEW_NOW.toLocaleString('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
const PREVIEW_DATE = PREVIEW_NOW.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
const DEFAULT_DATA: ReportPreviewData = {
  patientName:  'Mira Das',
  patientId:    'PAT-DEMO-003',
  ageGender:    '42 years / Female',
  referredBy:   'Self / Walk-in',
  sampleId:     'SMP-DEMO-003',
  sampleType:   'Whole blood',
  collectedAt:  PREVIEW_TIME,
  reportedAt:   PREVIEW_TIME,
  priority:     'Routine',

  testName:     'HbA1c',
  testCode:     'HBA',
  department:   'Biochemistry',
  criticalNote: null,

  params: [
    { id:'hba-0', name:'HbA1c', value:'5.4', unit:'%', refLow:4.0, refHigh:5.6, refLabel:'4.0 – 5.6', flag:'normal' },
    { id:'hba-1', name:'Estimated average glucose', value:'108', unit:'mg/dL', refLow:70, refHigh:126, refLabel:'70 – 126', flag:'normal' },
  ],

  labName:          'MedPath Diagnostics',
  labAddress:       'Configured in Settings',
  labPhone:         'Configured in Settings',
  labAccreditation: 'Not configured',
  authorisedBy:     'Demo Pathologist',
  authorisedRole:   'Synthetic sample record',
  authorisedReg:    'Not configured',

  reportDate:  PREVIEW_DATE,
  verifyUrl:   'RPT-DEMO-001',
  invoiceId:   'INV-DEMO-003',

  showRefRange:      true,
  showFlags:         true,
  showNotes:         true,
  showQrCode:        true,
  showAccreditation: true,
  paperSize:         'A4',
  orientation:       'portrait',
  template:          'Standard Template',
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
