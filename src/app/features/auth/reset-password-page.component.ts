import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AppLogoComponent } from '../../shared/ui/app-logo.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';

@Component({
  selector: 'app-reset-password-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AppLogoComponent,
    LoadingIndicatorComponent,
  ],
  templateUrl: './reset-password-page.component.html',
  styleUrl: './reset-password-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordPageComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly initializing = signal(true);
  protected readonly submitting = signal(false);
  protected readonly ready = signal(false);
  protected readonly invalidLink = signal(false);
  protected readonly form = this.formBuilder.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', [Validators.required]],
  });

  constructor() {
    void this.initializeRecovery();
  }

  protected hasError(controlName: 'password' | 'confirmPassword'): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  protected passwordsDoNotMatch(): boolean {
    const { password, confirmPassword } = this.form.getRawValue();
    return Boolean(confirmPassword) && password !== confirmPassword;
  }

  protected async submit(): Promise<void> {
    if (!this.ready()) {
      return;
    }

    if (this.form.invalid || this.passwordsDoNotMatch()) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);

    try {
      const { password } = this.form.getRawValue();
      await this.auth.updatePassword(password);
      this.toast.success(
        'Contraseña actualizada',
        'Ya puedes entrar con la nueva contraseña.',
      );
      await this.router.navigate(['/archive']);
    } catch (error) {
      this.toast.error(
        'No se pudo actualizar la contraseña',
        this.resolveErrorMessage(error),
      );
    } finally {
      this.submitting.set(false);
    }
  }

  private async initializeRecovery(): Promise<void> {
    try {
      await this.auth.ensureReady();
      const recoveredFromUrl = await this.auth.recoverSessionFromUrl();
      const hasSession = this.auth.currentUser() !== null;

      this.ready.set(recoveredFromUrl || hasSession);
      this.invalidLink.set(!this.ready());
    } catch (error) {
      this.invalidLink.set(true);
      this.toast.error('Enlace no valido', this.resolveErrorMessage(error));
    } finally {
      this.initializing.set(false);
    }
  }

  private resolveErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      const message = error.message.toLowerCase();

      if (message.includes('expired') || message.includes('invalid')) {
        return 'El enlace ha caducado o ya no es valido. Pide otro desde la pantalla de acceso.';
      }

      return error.message;
    }

    return 'Inténtalo de nuevo en unos segundos.';
  }
}
