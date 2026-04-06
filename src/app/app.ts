import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppUpdateService } from './core/services/app-update.service';
import { LoadingIndicatorComponent } from './shared/ui/loading-indicator.component';
import { ToastStackComponent } from './shared/ui/toast-stack.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastStackComponent, LoadingIndicatorComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly appUpdate = inject(AppUpdateService);

  protected updateApp(): void {
    void this.appUpdate.applyPendingUpdate();
  }
}
