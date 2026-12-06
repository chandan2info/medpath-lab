import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PdfPreferencesService } from '../../core/services/pdf-preferences.service';
import { ReportDetail, ReportRow, ReportsFacade } from './data-access/reports.facade';
import { ReportsComponent } from './reports.component';
import { of } from 'rxjs';

describe('ReportsComponent test heading', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  const report: ReportRow = {
    id: 'RPT-QA-001', version: 1, patientName: 'Synthetic Patient', patientCode: 'PAT-QA-001',
    test: 'CBC, ESR, LFT, KFT, TSH', date: '27 Nov 2026', status: 'generated',
  };
  const detail: ReportDetail = {
    patientAgeSex: '30 years / Female', collectedOn: '27 Nov 2026, 10:00',
    referredBy: 'Self / Walk-in', reportedOn: '27 Nov 2026, 11:00',
    testTitle: 'CBC + ESR + LFT + KFT + TSH',
    testNames: ['CBC', 'ESR', 'LFT', 'KFT', 'TSH'],
    sampleId: 'SMP-QA-001', note: 'Synthetic QA report.', specimen: 'Whole blood',
    fasting: 'Not recorded', groupTitle: 'Haematology · Biochemistry', rows: [],
    authorisedBy: 'Demo Pathologist', qualification: 'Not available',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ReportsFacade,
          useValue: {
            reports: signal([report]),
            refresh: () => of(undefined),
            getReportDetail: () => detail,
            markAsDispatched: () => undefined,
          },
        },
        { provide: PdfPreferencesService, useValue: { customSettingsEnabled: signal(false) } },
      ],
    });
    fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('shows a compact test summary and reveals the remaining names on request', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.rpt-test-count')?.textContent?.trim()).toBe('5 tests');
    expect(element.querySelectorAll('.rpt-test-chip').length).toBe(5);
    expect(element.querySelectorAll('.rpt-test-chip--overflow').length).toBe(2);
    expect(element.querySelector('.rpt-test-list-toggle')?.textContent?.trim()).toBe('+2 more');

    element.querySelector<HTMLButtonElement>('.rpt-test-list-toggle')?.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.rpt-test-chip--overflow').length).toBe(0);
    expect(element.querySelector('.rpt-test-list-toggle')?.textContent?.trim()).toBe('Show less');
  });
  it('opens the branded report-sheet PDF preview and prints the selected report template', () => {
    const component = fixture.componentInstance;
    expect(component.selected()?.id).toBe(report.id);

    component.downloadPdf();
    expect(component.showPdfPreview()).toBeTrue();

    component.closePdfPreview();
    expect(component.showPdfPreview()).toBeFalse();

    const print = spyOn(window, 'print');
    component.printReport();
    expect(print).toHaveBeenCalledTimes(1);
  });

});
