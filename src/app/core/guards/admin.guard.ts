import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserSessionService } from '../services/user-session.service';

export const adminGuard: CanActivateFn = async () => {
  const session = inject(UserSessionService);
  const router = inject(Router);
  if (!await session.ensureSession()) return router.createUrlTree(['/lis-home']);
  return session.hasPermission('SETTINGS_MANAGE')
    ? true
    : router.createUrlTree(['/dashboard/home']);
};
