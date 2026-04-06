import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.ensureReady();

  if (auth.isAuthenticated()) {
    return router.createUrlTree(['/archive']);
  }

  if (auth.status() === 'unauthorized') {
    return router.createUrlTree(['/unauthorized']);
  }

  return true;
};
