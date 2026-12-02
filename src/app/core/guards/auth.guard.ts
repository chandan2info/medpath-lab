import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserSessionService } from '../services/user-session.service';

export const authGuard: CanActivateFn = async () => {
  const session = inject(UserSessionService);
  const router = inject(Router);
  return await session.ensureSession() ? true : router.createUrlTree(['/lis-home']);
};
