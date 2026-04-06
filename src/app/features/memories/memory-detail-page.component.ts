import { DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Memory } from '../../core/models/memory.models';
import { MemoriesService } from '../../core/services/memories.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';
import { formatMemoryDateRange } from '../../core/utils/date.utils';
import { isVideoMimeType } from '../../core/utils/media.utils';

type MemoryDetailSwipeDirection = 'next' | 'previous';
type MemoryDetailSwipeSettleAction = 'commit' | 'cancel';

const MEMORY_DETAIL_MEDIA_TRANSITION_MS = 260;
const MEMORY_DETAIL_SWIPE_COMMIT_RATIO = 0.22;

@Component({
  selector: 'app-memory-detail-page',
  imports: [RouterLink, LoadingIndicatorComponent, ConfirmDialogComponent],
  templateUrl: './memory-detail-page.component.html',
  styleUrl: './memory-detail-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemoryDetailPageComponent {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly memoriesService = inject(MemoriesService);
  private readonly toast = inject(ToastService);
  private readonly routeParams = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  protected readonly loading = signal(true);
  protected readonly deleteDialogOpen = signal(false);
  protected readonly detailsDialogOpen = signal(false);
  protected readonly memory = signal<Memory | null>(null);
  protected readonly currentPhotoIndex = signal(0);
  protected readonly dragActive = signal(false);
  protected readonly dragDirection = signal<MemoryDetailSwipeDirection | null>(null);
  protected readonly dragPreviewIndex = signal<number | null>(null);
  protected readonly dragOffsetX = signal(0);
  protected readonly dragSettleAction = signal<MemoryDetailSwipeSettleAction | null>(null);
  protected readonly currentPhoto = computed(
    () => this.memory()?.photos[this.currentPhotoIndex()] ?? null,
  );
  protected readonly dragPreviewPhoto = computed(() => {
    const memory = this.memory();
    const previewIndex = this.dragPreviewIndex();

    if (!memory || previewIndex === null) {
      return null;
    }

    return memory.photos[previewIndex] ?? null;
  });
  protected readonly visiblePhotos = computed(() => {
    const current = this.currentPhoto();
    const preview = this.dragPreviewPhoto();

    if (!current) {
      return [];
    }

    if (!preview || preview.id === current.id) {
      return [current];
    }

    return [current, preview];
  });
  protected readonly returnTo = computed(() => this.queryParams().get('returnTo'));
  protected readonly detailQueryParams = computed<Record<string, string> | null>(() => {
    const returnTo = this.returnTo();
    return returnTo ? { returnTo } : null;
  });
  protected readonly orderedMemories = computed(() =>
    [...this.memoriesService.memories()].sort(
      (left, right) =>
        left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt),
    ),
  );
  protected readonly memoryIndex = computed(() => {
    const memoryId = this.routeParams().get('id');
    return memoryId ? this.orderedMemories().findIndex((memory) => memory.id === memoryId) : -1;
  });
  protected readonly previousMemory = computed(() => {
    const index = this.memoryIndex();
    return index > 0 ? this.orderedMemories()[index - 1] ?? null : null;
  });
  protected readonly nextMemory = computed(() => {
    const index = this.memoryIndex();
    return index >= 0 && index < this.orderedMemories().length - 1
      ? this.orderedMemories()[index + 1] ?? null
      : null;
  });
  protected readonly formatMemoryDateRange = formatMemoryDateRange;
  protected readonly isVideoMimeType = isVideoMimeType;

  private activePointerId: number | null = null;
  private dragStartX = 0;
  private dragViewportWidth = 0;
  private dragCommitTargetIndex: number | null = null;
  private dragSettleTimeoutId: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearHeroDrag());

    effect(() => {
      void this.loadMemory(this.routeParams().get('id'));
    });

    effect((onCleanup) => {
      if (!this.detailsDialogOpen()) {
        return;
      }

      onCleanup(this.lockBodyScroll());
    });
  }

  @HostListener('window:keydown.escape')
  protected handleEscape(): void {
    if (this.detailsDialogOpen()) {
      this.closeDetailsDialog();
    }
  }

  protected previousPhoto(): void {
    const photoCount = this.memory()?.photos.length ?? 0;

    if (photoCount <= 1 || this.dragActive() || this.dragSettleAction()) {
      return;
    }

    this.navigateToPhoto((this.currentPhotoIndex() - 1 + photoCount) % photoCount, 'previous');
  }

  protected nextPhoto(): void {
    const photoCount = this.memory()?.photos.length ?? 0;

    if (photoCount <= 1 || this.dragActive() || this.dragSettleAction()) {
      return;
    }

    this.navigateToPhoto((this.currentPhotoIndex() + 1) % photoCount, 'next');
  }

  protected selectPhoto(index: number): void {
    if (index === this.currentPhotoIndex() || this.dragActive() || this.dragSettleAction()) {
      return;
    }

    this.navigateToPhoto(index, index > this.currentPhotoIndex() ? 'next' : 'previous');
  }

  protected isDragCurrentPhoto(photo: Memory['photos'][number]): boolean {
    const current = this.currentPhoto();
    const preview = this.dragPreviewPhoto();

    return Boolean(preview && current && photo.id === current.id);
  }

  protected isDragAdjacentPhoto(photo: Memory['photos'][number]): boolean {
    const preview = this.dragPreviewPhoto();

    return Boolean(preview && photo.id === preview.id);
  }

  protected onHeroPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' || this.dragSettleAction()) {
      return;
    }

    const target = event.target;
    const hero = event.currentTarget;
    const photoCount = this.memory()?.photos.length ?? 0;

    if (
      !(hero instanceof HTMLElement) ||
      !(target instanceof Element) ||
      photoCount <= 1 ||
      !this.currentPhoto() ||
      target.closest('button, a')
    ) {
      return;
    }

    this.clearHeroDrag();
    this.activePointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.dragViewportWidth = hero.clientWidth || window.innerWidth || 1;
    this.dragActive.set(true);
    hero.setPointerCapture(event.pointerId);
  }

  protected onHeroPointerMove(event: PointerEvent): void {
    if (!this.dragActive() || event.pointerId !== this.activePointerId) {
      return;
    }

    const delta = this.clampDragOffset(event.clientX - this.dragStartX);
    const direction = delta < 0 ? 'next' : delta > 0 ? 'previous' : null;

    this.dragOffsetX.set(delta);
    this.dragDirection.set(direction);
    this.dragPreviewIndex.set(this.resolvePreviewIndex(direction));

    if (direction && event.cancelable) {
      event.preventDefault();
    }
  }

  protected onHeroPointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) {
      return;
    }

    this.releasePointerCapture(event);

    if (!this.dragActive()) {
      return;
    }

    const previewIndex = this.dragPreviewIndex();
    const shouldCommit =
      previewIndex !== null &&
      Math.abs(this.dragOffsetX()) >= this.dragViewportWidth * MEMORY_DETAIL_SWIPE_COMMIT_RATIO;

    if (previewIndex === null || this.dragOffsetX() === 0) {
      this.clearHeroDrag();
      return;
    }

    this.startHeroDragSettle(shouldCommit ? 'commit' : 'cancel', previewIndex);
  }

  protected onHeroPointerCancel(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) {
      return;
    }

    this.releasePointerCapture(event);

    if (!this.dragActive() || this.dragPreviewIndex() === null || this.dragOffsetX() === 0) {
      this.clearHeroDrag();
      return;
    }

    this.startHeroDragSettle('cancel');
  }

  protected async goBack(): Promise<void> {
    const returnTo = this.returnTo();

    if (returnTo?.startsWith('/')) {
      await this.router.navigateByUrl(returnTo);
      return;
    }

    if (typeof window !== 'undefined' && (window.history.state?.navigationId ?? 0) > 1) {
      this.location.back();
      return;
    }

    await this.navigateToFallbackArchive();
  }

  protected openDeleteDialog(): void {
    this.deleteDialogOpen.set(true);
  }

  protected openDetailsDialog(): void {
    this.detailsDialogOpen.set(true);
  }

  protected closeDetailsDialog(): void {
    this.detailsDialogOpen.set(false);
  }

  protected closeDeleteDialog(): void {
    this.deleteDialogOpen.set(false);
  }

  protected async deleteMemory(): Promise<void> {
    const memory = this.memory();

    if (!memory) {
      return;
    }

    try {
      await this.memoriesService.deleteMemory(memory.id);
      this.toast.success('Recuerdo eliminado', 'El archivo se ha actualizado.');
      this.deleteDialogOpen.set(false);
      await this.navigateToFallbackArchive(memory);
    } catch {
      this.toast.error(
        'No se pudo borrar',
        this.memoriesService.lastError() ?? 'Revisa tu conexion y vuelve a intentarlo.',
      );
    }
  }

  private lockBodyScroll(): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    const body = this.document.body;
    const scrollY = window.scrollY;
    const previousStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      touchAction: body.style.touchAction,
    };

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.touchAction = 'none';

    return () => {
      body.style.position = previousStyles.position;
      body.style.top = previousStyles.top;
      body.style.left = previousStyles.left;
      body.style.right = previousStyles.right;
      body.style.width = previousStyles.width;
      body.style.overflow = previousStyles.overflow;
      body.style.touchAction = previousStyles.touchAction;
      window.scrollTo(0, scrollY);
    };
  }

  private async loadMemory(id: string | null): Promise<void> {
    if (!id) {
      this.loading.set(false);
      await this.router.navigate(['/archive']);
      return;
    }

    this.loading.set(true);

    try {
      const memory = await this.memoriesService.getMemoryById(id);

      if (!memory) {
        this.toast.error(
          'Recuerdo no encontrado',
          'Puede que se haya borrado o que el enlace no exista.',
        );
        await this.navigateToFallbackArchive();
        return;
      }

      this.memory.set(memory);
      this.clearHeroDrag();
      this.currentPhotoIndex.set(0);
      this.detailsDialogOpen.set(false);
      this.deleteDialogOpen.set(false);
    } catch {
      this.toast.error(
        'No se pudo abrir el recuerdo',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
      await this.navigateToFallbackArchive();
    } finally {
      this.loading.set(false);
    }
  }

  private async navigateToFallbackArchive(memory: Memory | null = this.memory()): Promise<void> {
    const returnTo = this.returnTo();

    if (returnTo?.startsWith('/')) {
      await this.router.navigateByUrl(returnTo);
      return;
    }

    if (memory) {
      const [year, month] = memory.date.split('-');
      await this.router.navigate(['/archive', Number(year), Number(month)]);
      return;
    }

    await this.router.navigate(['/archive']);
  }

  private navigateToPhoto(index: number, direction: MemoryDetailSwipeDirection): void {
    const memory = this.memory();
    const targetPhoto = memory?.photos[index] ?? null;

    if (!memory || !targetPhoto || index === this.currentPhotoIndex()) {
      return;
    }

    this.clearHeroDrag();
    this.dragDirection.set(direction);
    this.dragPreviewIndex.set(index);
    this.dragOffsetX.set(0);
    this.startHeroDragSettle('commit', index);
  }

  private clampDragOffset(delta: number): number {
    const width = this.dragViewportWidth || window.innerWidth || 1;
    return Math.max(-width, Math.min(width, delta));
  }

  private resolvePreviewIndex(direction: MemoryDetailSwipeDirection | null): number | null {
    const memory = this.memory();
    const photoCount = memory?.photos.length ?? 0;

    if (!memory || photoCount <= 1 || !direction) {
      return null;
    }

    return direction === 'next'
      ? (this.currentPhotoIndex() + 1) % photoCount
      : (this.currentPhotoIndex() - 1 + photoCount) % photoCount;
  }

  private startHeroDragSettle(
    action: MemoryDetailSwipeSettleAction,
    previewIndex: number | null = this.dragPreviewIndex(),
  ): void {
    this.dragActive.set(false);
    this.dragSettleAction.set(action);
    this.dragCommitTargetIndex = action === 'commit' ? previewIndex : null;

    if (this.dragSettleTimeoutId !== null) {
      clearTimeout(this.dragSettleTimeoutId);
    }

    this.dragSettleTimeoutId = setTimeout(() => {
      if (this.dragSettleAction() === 'commit' && this.dragCommitTargetIndex !== null) {
        this.currentPhotoIndex.set(this.dragCommitTargetIndex);
      }

      this.clearHeroDrag();
    }, MEMORY_DETAIL_MEDIA_TRANSITION_MS);
  }

  private releasePointerCapture(event: PointerEvent): void {
    const hero = event.currentTarget;

    if (!(hero instanceof HTMLElement)) {
      return;
    }

    if (this.activePointerId !== null && hero.hasPointerCapture(this.activePointerId)) {
      hero.releasePointerCapture(this.activePointerId);
    }
  }

  private clearHeroDrag(): void {
    if (this.dragSettleTimeoutId !== null) {
      clearTimeout(this.dragSettleTimeoutId);
      this.dragSettleTimeoutId = null;
    }

    this.activePointerId = null;
    this.dragStartX = 0;
    this.dragViewportWidth = 0;
    this.dragCommitTargetIndex = null;
    this.dragActive.set(false);
    this.dragDirection.set(null);
    this.dragPreviewIndex.set(null);
    this.dragOffsetX.set(0);
    this.dragSettleAction.set(null);
  }
}
