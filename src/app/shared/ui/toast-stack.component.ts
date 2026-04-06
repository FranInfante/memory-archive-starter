import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-toast-stack',
  templateUrl: './toast-stack.component.html',
  styleUrl: './toast-stack.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastStackComponent {
  private readonly toast = inject(ToastService);

  protected readonly messages = this.toast.messages;

  protected dismiss(id: string): void {
    this.toast.dismiss(id);
  }
}
