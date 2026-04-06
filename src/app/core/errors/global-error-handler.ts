import { ErrorHandler, inject, Injectable } from '@angular/core';
import { ToastService } from '../services/toast.service';

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private readonly toast = inject(ToastService);

  handleError(error: unknown): void {
    console.error(error);
    this.toast.error('Algo falló', 'Se produjo un error inesperado. Inténtalo otra vez.');
  }
}
