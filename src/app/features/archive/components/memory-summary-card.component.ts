import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Memory } from '../../../core/models/memory.models';
import { formatMemoryDateRange } from '../../../core/utils/date.utils';
import { isVideoMimeType } from '../../../core/utils/media.utils';

@Component({
  selector: 'app-memory-summary-card',
  imports: [RouterLink],
  templateUrl: './memory-summary-card.component.html',
  styleUrl: './memory-summary-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemorySummaryCardComponent {
  readonly memory = input.required<Memory>();
  readonly returnTo = input<string | null>(null);
  protected readonly formatMemoryDateRange = formatMemoryDateRange;
  protected readonly isVideoMimeType = isVideoMimeType;
}
