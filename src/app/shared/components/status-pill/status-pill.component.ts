import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import { NgClass } from '@angular/common';
import { SampleStatus } from '../../models/lis.models';

@Component({
  selector: 'lis-status-pill',
  standalone: true,
  imports: [NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './status-pill.component.html',
    styleUrl: './status-pill.component.css',
})
export class StatusPillComponent {
  readonly status = input.required<SampleStatus | 'stat'>();

  pillClass(): string {
    const map: Record<string, string> = {
      pending:    'pill-pending',
      received:   'pill-process',
      processing: 'pill-process',
      ready:      'pill-ready',
      'awaiting-validation': 'pill-pending',
      'correction-required': 'pill-critical',
      validated:  'pill-ready',
      'report-ready': 'pill-ready',
      critical:   'pill-critical',
      stat:       'pill-stat',
      dispatched: 'pill-dispatched',
      rejected:   'pill-critical',
    };
    return map[this.status()] ?? 'pill-pending';
  }

  label(): string {
    const map: Record<string, string> = {
      pending:    'Awaiting lab receipt',
      received:   'Received',
      processing: 'Processing',
      ready:      'Ready',
      'awaiting-validation': 'Awaiting validation',
      'correction-required': 'Correction required',
      validated:  'Validated',
      'report-ready': 'Report ready',
      critical:   'Critical',
      stat:       'STAT',
      dispatched: 'Dispatched',
      rejected:   'Rejected',
    };
    return map[this.status()] ?? this.status();
  }
}
