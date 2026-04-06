import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppLogoComponent } from '../../shared/ui/app-logo.component';

@Component({
  selector: 'app-unauthorized-page',
  imports: [RouterLink, AppLogoComponent],
  templateUrl: './unauthorized-page.component.html',
  styleUrl: './unauthorized-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnauthorizedPageComponent {
  private readonly auth = inject(AuthService);

  protected readonly deniedEmail = computed(() => this.auth.deniedEmail());
}
