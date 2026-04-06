import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ArchiveMonth } from '../../../core/models/memory.models';

@Component({
  selector: 'app-month-card',
  templateUrl: './month-card.component.html',
  styleUrl: './month-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthCardComponent {
  readonly month = input.required<ArchiveMonth>();
  readonly selected = input(false);
  readonly picked = output<number>();
}
