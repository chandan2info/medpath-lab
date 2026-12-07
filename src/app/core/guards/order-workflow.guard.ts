import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PatientFlowFacade } from '../../features/test-order/data-access/patient-flow.facade';

/** Order screens require a patient selected for a persisted backend visit. */
export const activePatientVisitGuard: CanActivateFn = () => {
  const flow = inject(PatientFlowFacade);
  const router = inject(Router);
  return flow.patient() && flow.activeVisitId()
    ? true
    : router.createUrlTree(['/dashboard/registration']);
};

/** Review is only valid when at least one currently selected catalogue test exists. */
export const reviewOrderGuard: CanActivateFn = () => {
  const flow = inject(PatientFlowFacade);
  const router = inject(Router);
  if (!flow.patient() || !flow.activeVisitId()) {
    return router.createUrlTree(['/dashboard/registration']);
  }
  return flow.selectedTests().length > 0
    ? true
    : router.createUrlTree(['/dashboard/test-order'], {
        queryParams: { reason: 'select-at-least-one-test' },
      });
};
