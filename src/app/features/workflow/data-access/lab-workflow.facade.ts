import { Injectable } from '@angular/core';
import { LabWorkflowMockService } from '../../../demo/data-access/lab-workflow-mock.service';

export {
  MockInvoice,
  MockLabOrder,
  MockLabSample,
  MockReport,
  MockResultRecord,
  MockSampleStatus,
  MockVisit,
} from '../../../demo/data-access/lab-workflow-mock.service';

/**
 * Stable UI-facing workflow boundary shared by current workflow screens.
 * The demo implementation is active until a backend adapter is selected.
 * Screens should depend on this facade, never on the demo repository.
 */
@Injectable({ providedIn: 'root' })
export class LabWorkflowFacade extends LabWorkflowMockService {}
