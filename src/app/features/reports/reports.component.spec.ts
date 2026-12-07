import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PdfPreferencesService } from '../../core/services/pdf-preferences.service';
import { ReportDetail, ReportRow, ReportsFacade } from './data-access/reports.facade';
import { ReportsComponent } from './reports.component';
import { of } from 'rxjs';

describe('ReportsComponent test heading', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  const report: ReportRow = {
    id: 'RPT-QA-001', version: 1, patientName: 'Synthetic Patient', patientCode: 'PAT-QA-001',
    test: 'CBC, ESR, LFT, KFT, TSH', date: '27 Nov 2026', status: 'generated',
    invoiceNumber: 'INV-QA-001', invoiceTotalPaise: 20000, invoicePaidPaise: 20000, invoiceBalancePaise: 0, invoiceStatus: 'paid', releaseEligible: true,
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
  it('navigates to the exact outstanding invoice from the payment hold', () => {
    const component = fixture.componentInstance;
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.selected.set({
      ...report, invoicePaidPaise: 12000, invoiceBalancePaise: 8000,
      invoiceStatus: 'partial', releaseEligible: false,
    });

    component.collectPayment();

    expect(navigate).toHaveBeenCalledWith(['/dashboard/billing'], {
      queryParams: { view: 'outstanding', invoice: 'INV-QA-001' },
    });
  });

  it('blocks PDF preview and printing while an invoice has an outstanding balance', () => {
    const component = fixture.componentInstance;
    component.selected.set({
      ...report, invoiceTotalPaise: 20000, invoicePaidPaise: 10000,
      invoiceBalancePaise: 10000, invoiceStatus: 'partial', releaseEligible: false,
    });
    const print = spyOn(window, 'print');
    component.downloadPdf();
    component.printReport();
    expect(component.showPdfPreview()).toBeFalse();
    expect(print).not.toHaveBeenCalled();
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
