import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppLogoComponent } from '../../shared/ui/app-logo.component';

@Component({
  selector: 'app-shell-layout',
  imports: [RouterLink, RouterOutlet, AppLogoComponent],
  templateUrl: './shell-layout.component.html',
  styleUrl: './shell-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellLayoutComponent {
  private readonly auth = inject(AuthService);

  protected readonly currentEmail = computed(() => this.auth.currentEmail() ?? '');

  protected async logout(): Promise<void> {
    await this.auth.logout();
  }
}
