import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { UserSessionService } from '../services/user-session.service';

/** Prevents navigation to a feature whose backend permission is not present in the active profile. */
export const permissionGuard = (permission: string): CanActivateFn => () => {
  const session = inject(UserSessionService);
  return session.hasPermission(permission) ? true : inject(Router).createUrlTree(['/dashboard/home']);
};
