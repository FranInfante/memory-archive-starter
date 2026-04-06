import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ExistingDraftPhoto,
  Memory,
  MemoryDraftPhoto,
  MemorySaveInput,
} from '../../core/models/memory.models';
import { isDateWithinRange } from '../../core/utils/date.utils';
import { MemoriesService } from '../../core/services/memories.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';
import { PhotoUploaderComponent } from './components/photo-uploader.component';

@Component({
  selector: 'app-memory-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LoadingIndicatorComponent,
    PhotoUploaderComponent,
    ConfirmDialogComponent,
  ],
  templateUrl: './memory-form-page.component.html',
  styleUrl: './memory-form-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemoryFormPageComponent {
  private static readonly dateRangeValidator = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const startDate = control.get('date')?.value as string | null | undefined;
    const spansMultipleDays = Boolean(control.get('spansMultipleDays')?.value);
    const endDate = control.get('endDate')?.value as string | null | undefined;

    if (!startDate || !spansMultipleDays) {
      return null;
    }

    if (!endDate) {
      return { missingEndDate: true };
    }

    return endDate >= startDate ? null : { invalidDateRange: true };
  };

  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly memoriesService = inject(MemoriesService);
  private readonly toast = inject(ToastService);

  protected readonly memoryId = this.route.snapshot.paramMap.get('id');
  private readonly requestedDate = this.route.snapshot.queryParamMap.get('date');
  protected readonly editing = computed(() => Boolean(this.memoryId));
  protected readonly appendTarget = signal<Memory | null>(null);
  protected readonly appendMode = computed(() => !this.editing() && Boolean(this.appendTarget()));
  protected readonly loading = signal(Boolean(this.memoryId || this.requestedDate));
  protected readonly deleteDialogOpen = signal(false);
  protected readonly draftPhotos = signal<MemoryDraftPhoto[]>([]);
  protected readonly form = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    description: ['', [Validators.required, Validators.maxLength(1200)]],
    date: ['', [Validators.required]],
    spansMultipleDays: [false],
    endDate: [''],
    location: ['', [Validators.maxLength(160)]],
  }, {
    validators: [MemoryFormPageComponent.dateRangeValidator],
  });

  constructor() {
    if (this.memoryId) {
      void this.loadMemory(this.memoryId);
      return;
    }

    if (this.requestedDate) {
      this.form.patchValue({ date: this.requestedDate });
      void this.prepareAppendFlow(this.requestedDate);
    } else {
      this.loading.set(false);
    }
  }

  protected handlePhotosChange(photos: MemoryDraftPhoto[]): void {
    this.draftPhotos.set(photos);
  }

  protected handlePhotoError(message: string): void {
    this.toast.error('No se pudieron procesar los archivos', message);
  }

  protected hasError(controlName: 'title' | 'description' | 'date' | 'endDate' | 'location'): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  protected isMultiDay(): boolean {
    return this.form.controls.spansMultipleDays.value;
  }

  protected hasMissingEndDateError(): boolean {
    const { endDate } = this.form.controls;
    return this.form.hasError('missingEndDate') && (endDate.dirty || endDate.touched);
  }

  protected hasDateRangeError(): boolean {
    const { date, endDate } = this.form.controls;
    return this.form.hasError('invalidDateRange') && (
      date.dirty || date.touched || endDate.dirty || endDate.touched
    );
  }

  protected updateMultiDayMode(spansMultipleDays: boolean): void {
    if (this.appendMode()) {
      return;
    }

    const { date, endDate, spansMultipleDays: spansMultipleDaysControl } = this.form.controls;
    spansMultipleDaysControl.setValue(spansMultipleDays);

    if (spansMultipleDays) {
      endDate.setValue(endDate.value || date.value);
    } else {
      endDate.setValue('');
      endDate.markAsPristine();
      endDate.markAsUntouched();
    }

    this.form.updateValueAndValidity();
  }

  protected openDeleteDialog(): void {
    this.deleteDialogOpen.set(true);
  }

  protected closeDeleteDialog(): void {
    this.deleteDialogOpen.set(false);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    if (!this.draftPhotos().length) {
      this.toast.error(
        'Necesitas al menos una foto o video',
        'Anade algun archivo antes de guardar.',
      );
      return;
    }

    try {
      const value = this.form.getRawValue();
      const appendTarget = this.appendTarget();
      const payload: MemorySaveInput = {
        id: this.memoryId ?? appendTarget?.id,
        title: value.title,
        description: value.description,
        date: value.date,
        endDate: value.spansMultipleDays ? value.endDate : value.date,
        location: value.location,
        photos: this.draftPhotos(),
      };
      const savedMemory = await this.memoriesService.saveMemory(payload);
      this.toast.success(
        this.appendMode()
          ? 'Recuerdo ampliado'
          : this.editing()
            ? 'Recuerdo actualizado'
            : 'Recuerdo creado',
        'Los cambios se han guardado correctamente.',
      );
      await this.router.navigate(['/memories', savedMemory.id]);
    } catch {
      this.toast.error(
        'No se pudo guardar',
        this.memoriesService.lastError() ?? 'Intentalo de nuevo en unos segundos.',
      );
    }
  }

  protected async deleteMemory(): Promise<void> {
    if (!this.memoryId) {
      return;
    }

    try {
      await this.memoriesService.deleteMemory(this.memoryId);
      this.toast.success(
        'Recuerdo eliminado',
        'El recuerdo y sus archivos ya no aparecen en el archivo.',
      );
      this.deleteDialogOpen.set(false);
      await this.router.navigate(['/archive']);
    } catch {
      this.toast.error(
        'No se pudo borrar',
        this.memoriesService.lastError() ?? 'Revisa tu conexion y vuelve a intentarlo.',
      );
    }
  }

  private async loadMemory(id: string): Promise<void> {
    try {
      const memory = await this.memoriesService.getMemoryById(id);

      if (!memory) {
        this.toast.error('Recuerdo no encontrado', 'Puede que se haya borrado o que el enlace no exista.');
        await this.router.navigate(['/archive']);
        return;
      }

      this.populateForm(memory);
    } catch {
      this.toast.error(
        'No se pudo cargar el recuerdo',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
      await this.router.navigate(['/archive']);
    } finally {
      this.loading.set(false);
    }
  }

  private async prepareAppendFlow(date: string): Promise<void> {
    try {
      await this.memoriesService.ensureLoaded();

      const matches = this.memoriesService.memories().filter((memory) =>
        isDateWithinRange(date, memory.date, memory.endDate),
      );

      if (matches.length === 1) {
        this.appendTarget.set(matches[0]);
        this.populateForm(matches[0]);
        this.toast.info(
          'Modo anadir archivos',
          'Los nuevos archivos se sumaran al recuerdo que ya esta activo en esta fecha.',
        );
        return;
      }

      if (matches.length > 1) {
        this.toast.info(
          'Este dia ya tiene varios recuerdos',
          'Abre uno existente si quieres anadir archivos sin mezclar entradas distintas.',
        );
      }
    } catch {
      this.toast.error(
        'No se pudo preparar la fecha',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  private populateForm(memory: Memory): void {
    const spansMultipleDays = memory.endDate > memory.date;

    this.form.patchValue({
      title: memory.title,
      description: memory.description,
      date: memory.date,
      spansMultipleDays,
      endDate: spansMultipleDays ? memory.endDate : '',
      location: memory.location,
    });
    this.form.updateValueAndValidity();
    this.draftPhotos.set(
      memory.photos.map(
        (photo): ExistingDraftPhoto => ({
          draftId: `existing-${photo.id}`,
          kind: 'existing',
          id: photo.id,
          previewUrl: photo.signedUrl ?? memory.coverUrl ?? '',
          storagePath: photo.storagePath,
          fileName: photo.fileName,
          mimeType: photo.mimeType,
          width: photo.width,
          height: photo.height,
          bytes: photo.bytes,
        }),
      ),
    );
  }
}
