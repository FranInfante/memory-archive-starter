import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AppLogoComponent } from '../../shared/ui/app-logo.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, AppLogoComponent, LoadingIndicatorComponent],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPageComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  protected readonly submitting = signal(false);
  protected readonly sendingResetLink = signal(false);
  protected readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);

    try {
      const { email, password } = this.form.getRawValue();
      const status = await this.auth.login(email, password);

      if (status === 'authenticated') {
        const redirectTo = this.route.snapshot.queryParamMap.get('redirectTo') || '/archive';
        await this.router.navigateByUrl(redirectTo);
      }
    } catch (error) {
      this.toast.error('No se pudo iniciar sesión', this.resolveErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }

  protected hasError(controlName: 'email' | 'password'): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  protected async sendPasswordReset(): Promise<void> {
    const emailControl = this.form.controls.email;

    if (emailControl.invalid) {
      emailControl.markAsTouched();
      this.toast.error(
        'Necesitamos un email valido',
        'Escribe el email de la cuenta para poder enviarte el enlace de recuperación.',
      );
      return;
    }

    this.sendingResetLink.set(true);

    try {
      await this.auth.requestPasswordReset(emailControl.getRawValue());
      this.toast.success(
        'Te hemos enviado un enlace',
        'Revisa tu correo y abre el enlace para crear una contraseña nueva.',
      );
    } catch (error) {
      this.toast.error('No se pudo enviar el correo', this.resolveErrorMessage(error));
    } finally {
      this.sendingResetLink.set(false);
    }
  }

  private resolveErrorMessage(error: unknown): string {
    const runtimeConfig = window.__MEMORY_ARCHIVE_CONFIG__;

    if (error instanceof Error) {
      if (error.message.toLowerCase().includes('invalid login credentials')) {
        return 'Revisa el email y la contraseña.';
      }

      if (error.message.toLowerCase().includes('email rate limit exceeded')) {
        return 'Espera un momento antes de pedir otro correo de recuperación.';
      }

      if (
        error.message.toLowerCase().includes('failed to fetch') &&
        runtimeConfig?.supabaseUrl?.includes('example.supabase.co')
      ) {
        return 'La app sigue apuntando a example.supabase.co. Crea .env.local con tu SUPABASE_URL y SUPABASE_ANON_KEY reales y vuelve a arrancarla con npm start.';
      }

      return error.message;
    }

    return 'Inténtalo de nuevo en unos segundos.';
  }
}
