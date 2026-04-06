import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { ImageProcessingService } from '../../../core/services/image-processing.service';
import { MemoryDraftPhoto } from '../../../core/models/memory.models';
import { isVideoMimeType } from '../../../core/utils/media.utils';
import { LoadingIndicatorComponent } from '../../../shared/ui/loading-indicator.component';

const MAX_PHOTOS = 20;

@Component({
  selector: 'app-photo-uploader',
  imports: [LoadingIndicatorComponent],
  templateUrl: './photo-uploader.component.html',
  styleUrl: './photo-uploader.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoUploaderComponent {
  private readonly imageProcessing = inject(ImageProcessingService);

  readonly photos = input.required<MemoryDraftPhoto[]>();
  readonly disabled = input(false);
  readonly photosChange = output<MemoryDraftPhoto[]>();
  readonly errorRaised = output<string>();

  protected readonly dragActive = signal(false);
  protected readonly processing = signal(false);
  protected readonly processingLabel = signal('Convirtiendo...');
  protected readonly isVideoMimeType = isVideoMimeType;

  protected async handleFiles(fileList: FileList | null): Promise<void> {
    if (!fileList?.length) {
      return;
    }

    const remaining = MAX_PHOTOS - this.photos().length;

    if (remaining <= 0) {
      this.errorRaised.emit('Cada recuerdo admite un maximo de 20 archivos.');
      return;
    }

    const files = Array.from(fileList).slice(0, remaining);

    if (fileList.length > remaining) {
      this.errorRaised.emit(
        `Solo se han procesado ${remaining} archivos para respetar el limite de 20.`,
      );
    }

    this.processing.set(true);
    this.processingLabel.set('Preparando archivos...');

    try {
      const processed = await this.imageProcessing.prepareMedia(files, (status) => {
        this.processingLabel.set(status.label);
      });
      this.photosChange.emit([...this.photos(), ...processed]);
    } catch (error) {
      this.errorRaised.emit(
        error instanceof Error ? error.message : 'No se pudieron preparar los archivos.',
      );
    } finally {
      this.processingLabel.set('Convirtiendo...');
      this.processing.set(false);
    }
  }

  protected async onFileInput(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    await this.handleFiles(input.files);
    input.value = '';
  }

  protected async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.dragActive.set(false);
    await this.handleFiles(event.dataTransfer?.files ?? null);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(true);
  }

  protected onDragLeave(): void {
    this.dragActive.set(false);
  }

  protected removePhoto(draftId: string): void {
    this.photosChange.emit(this.photos().filter((photo) => photo.draftId !== draftId));
  }
}
