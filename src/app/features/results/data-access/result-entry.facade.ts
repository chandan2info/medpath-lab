import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap, tap, throwError } from 'rxjs';
import { ResultsApiService, ResultSetDto, ResultValueDto, CriticalNotificationDto } from './results-api.service';
import { LabTest, ResultFlag, Sample } from '../../../shared/models/lis.models';

export type TestStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
export type TestFilter = 'ALL' | TestStatus;
export type WorkflowStatus = 'COMPLETED' | 'PENDING';
export interface ResultParameterDraft {
  id: string;
  name: string;
  method: string;
  value: string;
  unit: string;
  range: string;
  flag: ResultFlag;
  isCalculated?: boolean;
  note?: string;
  previousValue?: string;
  /** Lab-configured critical limits; distinct from the ordinary reference range. */
  criticalLow?: number;
  criticalHigh?: number;
  resultValueId?: string;
}
export interface OrderedTestDraft {
  id: string;
  code: string;
  name: string;
  shortName: string;
  status: TestStatus;
  parameters: ResultParameterDraft[];
}
export interface NoteDraft { parameterId: string; text: string; }
export interface NotificationDraft { parameterId: string; recipient: string; channel: string; }

const PARAMETER_TEMPLATES: Record<string, Array<Omit<ResultParameterDraft, 'value' | 'flag'>>> = {
  KFT: [
    {id:'cr',name:'Serum creatinine',method:'Not configured',unit:'mg/dL',range:'Not configured',},
    {id:'bun',name:'Blood urea nitrogen',method:'Not configured',unit:'mg/dL',range:'Not configured',},
    {id:'k',name:'Serum potassium (K⁺)',method:'Not configured',unit:'mEq/L',range:'Not configured',},
    {id:'na',name:'Serum sodium (Na⁺)',method:'Not configured',unit:'mEq/L',range:'Not configured',},
    {id:'ua',name:'Serum uric acid',method:'Not configured',unit:'mg/dL',range:'Not configured',},
    {id:'egfr',name:'eGFR (CKD-EPI)',method:'Not configured',unit:'mL/min/1.73 m²',range:'Not configured',isCalculated:true},
  ],
  LFT: ['Bilirubin total','Bilirubin direct','SGOT (AST)','SGPT (ALT)','Alkaline phosphatase','Total protein','Albumin','Globulin'].map((name,i)=>({id:'lft-'+i,name,method:'Not configured',unit:i<2?'mg/dL':'U/L',range:'Not configured'})),
  CBC: [],
  HBA: [{id:'hba-0',name:'HbA1c',method:'Not configured',unit:'%',range:'Not configured'},{id:'hba-1',name:'Estimated average glucose',method:'Not configured',unit:'mg/dL',range:'Not configured',isCalculated:true}],
  GLU: [{id:'glu-0',name:'Blood glucose',method:'Not configured',unit:'mg/dL',range:'Not configured'}],
  ESR: [{id:'esr-0',name:'Erythrocyte sedimentation rate',method:'Not configured',unit:'mm/hr',range:'Not configured'}],
  LIP: ['Total cholesterol','Triglycerides','HDL cholesterol','LDL cholesterol','VLDL cholesterol','Total cholesterol / HDL ratio'].map((name,i)=>({id:'lip-'+i,name,method:'Not configured',unit:i===5?'ratio':'mg/dL',range:'Not configured',isCalculated:i===5})),
  TSH: [{id:'tsh-0',name:'Thyroid stimulating hormone (TSH)',method:'Not configured',unit:'µIU/mL',range:'Not configured'}],
  FT3: [{id:'ft3-0',name:'Free T3',method:'Not configured',unit:'pg/mL',range:'Not configured'},{id:'ft3-1',name:'Free T4',method:'Not configured',unit:'ng/dL',range:'Not configured'},{id:'ft3-2',name:'TSH',method:'Not configured',unit:'µIU/mL',range:'Not configured'}],
  VTD: [{id:'vtd-0',name:'25-OH Vitamin D',method:'Not configured',unit:'ng/mL',range:'Not configured'}],
  URI: ['Colour','Appearance','Specific gravity','pH','Protein','Glucose','Ketones','Blood','Pus cells','RBCs','Epithelial cells','Casts'].map((name,i)=>({id:'uri-'+i,name,method:'Not configured',unit:i>7?' /HPF':'',range:'Not configured'})),
  UCR: [{id:'ucr-0',name:'Urine creatinine',method:'Not configured',unit:'mg/dL',range:'Not configured'}],
  CRP: [{id:'crp-0',name:'C-reactive protein',method:'Not configured',unit:'mg/L',range:'Not configured'}],
  FER: [{id:'fer-0',name:'Serum ferritin',method:'Not configured',unit:'ng/mL',range:'Not configured'}],
  B12: [{id:'b12-0',name:'Vitamin B12',method:'Not configured',unit:'pg/mL',range:'Not configured'}],
};
const CBC_TEMPLATES: Array<Omit<ResultParameterDraft, 'value' | 'flag'>> = [
  {id:'cbc-0',name:'Haemoglobin',method:'Not configured',unit:'g/dL',range:'Not configured'},
  {id:'cbc-1',name:'Total WBC count',method:'Not configured',unit:'cells/µL',range:'Not configured'},
  {id:'cbc-2',name:'Platelet count',method:'Not configured',unit:'cells/µL',range:'Not configured'},
  {id:'cbc-3',name:'RBC count',method:'Not configured',unit:'×10⁶/µL',range:'Not configured'},
  {id:'cbc-4',name:'Haematocrit',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-5',name:'MCV',method:'Not configured',unit:'fL',range:'Not configured'},
  {id:'cbc-6',name:'MCH',method:'Not configured',unit:'pg',range:'Not configured'},
  {id:'cbc-7',name:'MCHC',method:'Not configured',unit:'g/dL',range:'Not configured'},
  {id:'cbc-8',name:'Neutrophils',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-9',name:'Lymphocytes',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-10',name:'Monocytes',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-11',name:'Eosinophils',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-12',name:'Basophils',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-13',name:'RDW',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-14',name:'MPV',method:'Not configured',unit:'fL',range:'Not configured'},
  {id:'cbc-15',name:'PCV',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-16',name:'PCT',method:'Not configured',unit:'%',range:'Not configured'},
  {id:'cbc-17',name:'PDW',method:'Not configured',unit:'fL',range:'Not configured'},
  {id:'cbc-18',name:'ESR',method:'Not configured',unit:'mm/hr',range:'Not configured'},
  {id:'cbc-19',name:'ANC',method:'Not configured',unit:'cells/µL',range:'Not configured'},
  {id:'cbc-20',name:'ALC',method:'Not configured',unit:'cells/µL',range:'Not configured'},
  {id:'cbc-21',name:'Reticulocyte count',method:'Not configured',unit:'%',range:'Not configured'},
];
export function flagFromValue(value:string,range:string,criticalLow?:number,criticalHigh?:number):ResultFlag {
  if(!value.trim()) return 'unavailable';
  const numeric=Number(value);
  if(!Number.isFinite(numeric)) return 'unavailable';
  // Missing or non-numeric reference data must never be interpreted as normal.
  if(!range.trim() || /not configured|not available|unavailable|as per lab reference|configured range/i.test(range)) return 'unavailable';
  // Critical limits take precedence over ordinary high/low reference flags.
  if((criticalLow!==undefined && numeric<=criticalLow)||(criticalHigh!==undefined && numeric>=criticalHigh)) return 'critical';
  const bounds=range.match(/[0-9.]+/g)?.map(Number)??[];
  if(!bounds.length) return 'unavailable';
  if(/[≥>]=?/.test(range)) return numeric<bounds[0]?'low':'normal';
  if(/[≤<]=?/.test(range)) return numeric>bounds[0]?'high':'normal';
  if(bounds.length<2) return 'unavailable';
  if(numeric<bounds[0]) return 'low';
  if(numeric>bounds[1]) return 'high';
  return 'normal';
}
/** Build blank analyte entry rows only. No demo values, flags, ranges, or previous results are supplied. */
export const createResultTemplates = (testIds: string[], catalogue: LabTest[]): OrderedTestDraft[] => {
  const aliases: Record<string, string> = {
    'URINE R/M': 'URI',
    'URINE R/M – ROUTINE & MICROSCOPY': 'URI',
    'THYROID PANEL': 'TSH',
    'LIPIDS': 'LIP',
  };
  return testIds.map(rawId => {
    const normalized = aliases[rawId.toUpperCase()] ?? rawId.toUpperCase();
    const labTest = catalogue.find(test =>
      test.id.toUpperCase() === normalized || test.name.toUpperCase() === rawId.toUpperCase(),
    );
    const code = labTest?.id ?? normalized;
    // These are display labels only; clinical methods and reference intervals remain unconfigured.
    const templates = code === 'CBC' ? CBC_TEMPLATES
      : PARAMETER_TEMPLATES[code] ?? [{ id: code.toLowerCase() + '-0', name: (labTest?.name ?? rawId) + ' result',
          method: 'Not configured', unit: '', range: 'Not configured' }];
    const parameters: ResultParameterDraft[] = templates.map(template => ({
      ...template, value: '', flag: 'unavailable',
    }));
    return {
      id: code, code, name: labTest?.name ?? rawId,
      shortName: labTest?.name ?? rawId, status: 'PENDING', parameters,
    };
  });
};

export interface ResultEntryRecord {
  sampleId: string;
  resultSetId?: string;
  revision?: number;
  version?: number;
  resultStatus?: 'draft' | 'submitted' | 'approved' | 'returned' | 'superseded';
  reviewNote?: string;
  tests: OrderedTestDraft[];
  workflowStatus: 'DRAFT' | 'SUBMITTED_FOR_VALIDATION';
  updatedAt: string;
  notifications?: Array<{ parameterId: string; parameterName: string; value: string; unit: string; recipient: string; channel: string; recordedAt: string }>;
}

/** API-backed result-entry boundary. Clinical result drafts are persisted by the local Excel repository. */
@Injectable({ providedIn: 'root' })
export class ResultEntryFacade {
  private readonly api = inject(ResultsApiService);
  private readonly cache = new Map<string, ResultEntryRecord>();

  constructor() {
    this.refreshIndex().subscribe({ error: () => undefined });
  }

  refreshIndex(): Observable<void> {
    return this.api.list().pipe(
      tap(response => {
        for (const result of [...response.data.items].reverse()) {
          const current = this.cache.get(result.specimenId);
          if (!current || (result.revision > (current.revision ?? 0)) ||
              (result.revision === current.revision && result.version >= (current.version ?? 0))) {
            this.cache.set(result.specimenId, this.indexRecord(result));
          }
        }
      }),
      map(() => undefined),
    );
  }

  loadForSample(sample: Sample, catalogue: LabTest[]): Observable<ResultEntryRecord> {
    const templates = this.blankTests(createResultTemplates(sample.tests, catalogue));
    return this.api.workspace(sample.id).pipe(
      map(response => this.fromDto(sample.id, templates, response.data)),
      tap(record => this.cache.set(sample.id, record)),
    );
  }

  getSavedRecord(sampleId: string): ResultEntryRecord | null {
    return this.cache.get(sampleId) ?? null;
  }

  saveDraft(record: ResultEntryRecord): Observable<ResultEntryRecord> {
    return this.api.saveDraft(record.sampleId, {
      values: this.toValues(record.tests),
    }, record.version).pipe(
      map(response => this.fromDto(record.sampleId, record.tests, response.data)),
      tap(saved => this.cache.set(record.sampleId, saved)),
    );
  }

  submitForValidation(record: ResultEntryRecord): Observable<ResultEntryRecord> {
    return this.saveDraft(record).pipe(
      switchMap(saved => {
        if (!saved.resultSetId || saved.version === undefined) {
          return throwError(() => new Error('The result draft was not persisted. Reload the result workspace and retry.'));
        }
        return this.api.submit(saved.resultSetId, saved.version).pipe(
          map(response => this.fromDto(record.sampleId, saved.tests, response.data)),
          tap(submitted => this.cache.set(record.sampleId, submitted)),
        );
      }),
    );
  }

  valueHistory(valueId: string) {
    return this.api.valueHistory(valueId);
  }

  recordNotification(record: ResultEntryRecord, notification: {
    parameterId: string; parameterName: string; value: string; unit: string; recipient: string; channel: string;
  }): Observable<CriticalNotificationDto> {
    if (!record.resultSetId) return throwError(() => new Error('Save the result draft before recording a critical notification.'));
    if (notification.channel !== 'phone') return throwError(() => new Error('Only manually confirmed phone notifications are supported.'));
    return this.saveDraft(record).pipe(
      switchMap(saved => {
        if (!saved.resultSetId) return throwError(() => new Error('The result draft was not saved.'));
        const note = notification.parameterName + ': ' + notification.value + (notification.unit ? ' ' + notification.unit : '');
        return this.api.confirmCriticalNotification(saved.resultSetId, notification.recipient, note, true).pipe(
          map(response => response.data),
        );
      }),
    );
  }

  private indexRecord(dto: ResultSetDto): ResultEntryRecord {
    return {
      sampleId: dto.specimenId, resultSetId: dto.id, revision: dto.revision, version: dto.version,
      resultStatus: dto.status, reviewNote: dto.reviewNote, tests: [],
      workflowStatus: dto.status === 'draft' || dto.status === 'returned' ? 'DRAFT' : 'SUBMITTED_FOR_VALIDATION',
      updatedAt: dto.updatedAt || dto.createdAt || '',
    };
  }

  private blankTests(tests: OrderedTestDraft[]): OrderedTestDraft[] {
    return tests.map(test => ({
      ...test,
      status: 'PENDING',
      parameters: test.parameters.map(parameter => ({
        ...parameter, value: '', flag: 'unavailable',
        // Do not pre-populate synthetic demo results or treat demo reference intervals as clinical values.
        range: 'Not configured', method: 'Not configured', previousValue: undefined,
        note: undefined, criticalLow: undefined, criticalHigh: undefined,
      })),
    }));
  }

  private fromDto(sampleId: string, templates: OrderedTestDraft[], dto: ResultSetDto): ResultEntryRecord {
    const values = new Map(dto.values.map(value => [value.analyteId, value]));
    const tests = templates.map(test => {
      const parameters = test.parameters.map(parameter => {
        const value = values.get(`${test.id}.${parameter.id}`);
        const raw = value ? this.displayValue(value) : '';
        return {
          ...parameter,
          resultValueId: value?.id,
          value: raw,
          unit: value?.unit || parameter.unit,
          range: value?.referenceText || parameter.range,
          flag: this.toFlag(value?.classification),
        };
      });
      const entered = parameters.filter(parameter => parameter.value.trim()).length;
      return { ...test, parameters, status: entered === 0 ? 'PENDING' as const : entered === parameters.length ? 'COMPLETED' as const : 'IN_PROGRESS' as const };
    });
    return {
      sampleId, resultSetId: dto.id, revision: dto.revision, version: dto.version,
      resultStatus: dto.status, reviewNote: dto.reviewNote, tests,
      workflowStatus: dto.status === 'draft' || dto.status === 'returned' ? 'DRAFT' : 'SUBMITTED_FOR_VALIDATION',
      updatedAt: dto.updatedAt || dto.createdAt || '',
    };
  }

  private displayValue(value: ResultValueDto): string {
    if (value.valueKind === 'numeric') return value.valueNumeric === undefined || value.valueNumeric === null ? '' : String(value.valueNumeric);
    if (value.valueKind === 'boolean') return value.valueBoolean === undefined || value.valueBoolean === null ? '' : String(value.valueBoolean);
    return value.valueText ?? value.valueCode ?? '';
  }

  private toFlag(classification?: string): ResultFlag {
    if (classification === 'critical_low' || classification === 'critical_high') return 'critical';
    if (classification === 'low' || classification === 'high' || classification === 'normal') return classification;
    return 'unavailable';
  }

  private toValues(tests: OrderedTestDraft[]): ResultValueDto[] {
    return tests.flatMap(test => test.parameters.map(parameter => {
      const raw = parameter.value.trim();
      const numeric = raw !== '' && /^-?(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(Number(raw));
      const classification = parameter.flag === 'critical' ? 'critical_high'
        : parameter.flag === 'high' ? 'high'
        : parameter.flag === 'low' ? 'low'
        : parameter.flag === 'normal' ? 'normal' : 'unavailable';
      return {
        id: parameter.resultValueId,
        analyteId: `${test.id}.${parameter.id}`,
        valueKind: numeric ? 'numeric' as const : 'text' as const,
        valueNumeric: numeric ? Number(raw) : undefined,
        valueText: numeric ? undefined : raw,
        unit: parameter.unit,
        referenceText: parameter.range,
        classification,
      };
    }));
  }
}
