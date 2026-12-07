import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy, ViewEncapsulation } from '@angular/core';
import { DatePipe } from '@angular/common';
import { KnownPatientRecord } from '../test-order/data-access/patient-flow.facade';

@Component({
  selector: 'app-patient-details-dialog',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './patient-details-dialog.component.html',
  styleUrl: './patient-details-dialog.component.css',
})
export class PatientDetailsDialogComponent {
  @Input({ required: true }) patient!: KnownPatientRecord;
  @Output() readonly closed = new EventEmitter<void>();

  close(): void {
    this.closed.emit();
  }
}
