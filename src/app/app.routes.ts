import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login-page.component').then((m) => m.LoginPageComponent),
    title: 'Acceder',
  },
  {
    path: 'unauthorized',
    loadComponent: () =>
      import('./features/auth/unauthorized-page.component').then(
        (m) => m.UnauthorizedPageComponent,
      ),
    title: 'Acceso restringido',
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password-page.component').then(
        (m) => m.ResetPasswordPageComponent,
      ),
    title: 'Recuperar contraseña',
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/shell/shell-layout.component').then((m) => m.ShellLayoutComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'archive',
      },
      {
        path: 'archive/:year/:month',
        loadComponent: () =>
          import('./features/archive/archive-month-page.component').then(
            (m) => m.ArchiveMonthPageComponent,
          ),
        title: 'Mes',
      },
      {
        path: 'archive',
        loadComponent: () =>
          import('./features/archive/archive-page.component').then(
            (m) => m.ArchivePageComponent,
          ),
        title: 'Archivo',
      },
      {
        path: 'memories/new',
        loadComponent: () =>
          import('./features/memories/memory-form-page.component').then(
            (m) => m.MemoryFormPageComponent,
          ),
        title: 'Nuevo recuerdo',
      },
      {
        path: 'memories/:id/edit',
        loadComponent: () =>
          import('./features/memories/memory-form-page.component').then(
            (m) => m.MemoryFormPageComponent,
          ),
        title: 'Editar recuerdo',
      },
      {
        path: 'memories/:id',
        loadComponent: () =>
          import('./features/memories/memory-detail-page.component').then(
            (m) => m.MemoryDetailPageComponent,
          ),
        title: 'Detalle',
      },
      {
        path: 'photos/:memoryId/:photoId',
        loadComponent: () =>
          import('./features/memories/fullscreen-photo-page.component').then(
            (m) => m.FullscreenPhotoPageComponent,
          ),
        title: 'Archivo',
      },
    ],
  },
  {
    path: '**',
    redirectTo: '',
  },
];
