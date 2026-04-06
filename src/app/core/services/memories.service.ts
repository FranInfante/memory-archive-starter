import { computed, inject, Injectable, signal } from '@angular/core';
import { Database } from '../models/database.types';
import {
  Memory,
  MemoryDraftPhoto,
  MemoryPhoto,
  MemoryRow,
  MemorySaveInput,
} from '../models/memory.models';
import { getFileExtensionFromMimeType } from '../utils/media.utils';
import { SupabaseService } from './supabase.service';

type MemoryRowWithPhotos = MemoryRow & {
  memory_photos: Database['public']['Tables']['memory_photos']['Row'][] | null;
};

const BUCKET_NAME = 'memory-photos';

@Injectable({
  providedIn: 'root',
})
export class MemoriesService {
  private readonly supabase = inject(SupabaseService).client;

  readonly memories = signal<Memory[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loaded = signal(false);
  readonly lastError = signal<string | null>(null);
  readonly hasMemories = computed(() => this.memories().length > 0);

  async ensureLoaded(): Promise<void> {
    if (this.loaded()) {
      return;
    }

    await this.refresh();
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.lastError.set(null);

    try {
      const { data, error } = await this.supabase
        .from('memories')
        .select(
          `
            id,
            title,
            description,
            date,
            end_date,
            location,
            cover_photo_path,
            created_by,
            created_at,
            updated_at,
            memory_photos (
              id,
              memory_id,
              storage_path,
              file_name,
              mime_type,
              width,
              height,
              bytes,
              position,
              created_at
            )
          `,
        )
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      const rows = (data ?? []) as MemoryRowWithPhotos[];
      const signedUrlMap = await this.createSignedUrlMap(
        rows.flatMap((memory) => [
          ...(memory.cover_photo_path ? [memory.cover_photo_path] : []),
          ...((memory.memory_photos ?? []).map((photo) => photo.storage_path)),
        ]),
      );

      this.memories.set(rows.map((row) => this.mapMemory(row, signedUrlMap)));
      this.loaded.set(true);
    } catch (error) {
      this.lastError.set(this.getErrorMessage(error, 'No se pudo cargar el archivo.'));
      throw error;
    } finally {
      this.loading.set(false);
    }
  }

  async saveMemory(input: MemorySaveInput): Promise<Memory> {
    this.saving.set(true);
    this.lastError.set(null);

    try {
      const normalizedInput = {
        title: input.title.trim(),
        description: input.description.trim(),
        date: input.date,
        end_date: input.endDate,
        location: input.location.trim(),
      };

      let memoryId = input.id;

      if (memoryId) {
        const { error } = await this.supabase
          .from('memories')
          .update({
            ...normalizedInput,
            description: normalizedInput.description || null,
            location: normalizedInput.location || null,
          })
          .eq('id', memoryId);

        if (error) {
          throw error;
        }
      } else {
        const { data, error } = await this.supabase
          .from('memories')
          .insert({
            ...normalizedInput,
            description: normalizedInput.description || null,
            location: normalizedInput.location || null,
          })
          .select('id')
          .single();

        if (error || !data) {
          throw error ?? new Error('No se pudo crear el recuerdo.');
        }

        memoryId = data.id;
      }

      if (!memoryId) {
        throw new Error('No se pudo resolver el identificador del recuerdo.');
      }

      const existingMemory =
        input.id ? this.memories().find((memory) => memory.id === input.id) ?? null : null;
      const removedPhotos =
        existingMemory?.photos.filter(
          (photo) =>
            !input.photos.some(
              (draftPhoto) => draftPhoto.kind === 'existing' && draftPhoto.id === photo.id,
            ),
        ) ?? [];

      if (removedPhotos.length) {
        const { error: storageError } = await this.supabase.storage
          .from(BUCKET_NAME)
          .remove(removedPhotos.map((photo) => photo.storagePath));

        if (storageError) {
          throw storageError;
        }

        const { error: deleteError } = await this.supabase
          .from('memory_photos')
          .delete()
          .in(
            'id',
            removedPhotos.map((photo) => photo.id),
          );

        if (deleteError) {
          throw deleteError;
        }
      }

      const uploadedPathsByDraftId = new Map<string, string>();
      const newPhotoRows: Database['public']['Tables']['memory_photos']['Insert'][] = [];

      for (const [position, photo] of input.photos.entries()) {
        if (photo.kind === 'existing') {
          const { error } = await this.supabase
            .from('memory_photos')
            .update({ position })
            .eq('id', photo.id);

          if (error) {
            throw error;
          }

          continue;
        }

        const storagePath = `${memoryId}/${Date.now()}-${crypto.randomUUID()}.${getFileExtensionFromMimeType(photo.mimeType)}`;
        const { error: uploadError } = await this.supabase.storage
          .from(BUCKET_NAME)
          .upload(storagePath, photo.file, {
            contentType: photo.mimeType,
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) {
          throw uploadError;
        }

        uploadedPathsByDraftId.set(photo.draftId, storagePath);
        newPhotoRows.push({
          memory_id: memoryId,
          storage_path: storagePath,
          file_name: photo.fileName,
          mime_type: photo.mimeType,
          width: photo.width,
          height: photo.height,
          bytes: photo.bytes,
          position,
        });
      }

      if (newPhotoRows.length) {
        const { error } = await this.supabase.from('memory_photos').insert(newPhotoRows);

        if (error) {
          throw error;
        }
      }

      const coverDraft = input.photos[0];
      const coverPhotoPath = coverDraft
        ? this.resolveDraftStoragePath(coverDraft, uploadedPathsByDraftId)
        : null;

      const { error: coverError } = await this.supabase
        .from('memories')
        .update({ cover_photo_path: coverPhotoPath })
        .eq('id', memoryId);

      if (coverError) {
        throw coverError;
      }

      await this.refresh();

      const savedMemory = this.memories().find((memory) => memory.id === memoryId);

      if (!savedMemory) {
        throw new Error('El recuerdo se guardó, pero no se pudo recuperar su estado final.');
      }

      return savedMemory;
    } catch (error) {
      this.lastError.set(this.getErrorMessage(error, 'No se pudo guardar el recuerdo.'));
      throw error;
    } finally {
      this.saving.set(false);
    }
  }

  async deleteMemory(id: string): Promise<void> {
    this.saving.set(true);

    try {
      const memory = this.memories().find((entry) => entry.id === id);

      if (!memory) {
        throw new Error('El recuerdo ya no existe o no se pudo cargar.');
      }

      const paths = memory.photos.map((photo) => photo.storagePath);

      if (paths.length) {
        const { error: storageError } = await this.supabase.storage.from(BUCKET_NAME).remove(paths);

        if (storageError) {
          throw storageError;
        }
      }

      const { error } = await this.supabase.from('memories').delete().eq('id', id);

      if (error) {
        throw error;
      }

      await this.refresh();
    } finally {
      this.saving.set(false);
    }
  }

  async getMemoryById(id: string): Promise<Memory | undefined> {
    await this.ensureLoaded();
    return this.memories().find((memory) => memory.id === id);
  }

  private mapMemory(row: MemoryRowWithPhotos, signedUrlMap: Map<string, string>): Memory {
    const photos = [...(row.memory_photos ?? [])]
      .sort((left, right) => left.position - right.position)
      .map((photo): MemoryPhoto => ({
        id: photo.id,
        memoryId: photo.memory_id,
        storagePath: photo.storage_path,
        fileName: photo.file_name,
        mimeType: photo.mime_type,
        width: photo.width,
        height: photo.height,
        bytes: photo.bytes,
        position: photo.position,
        createdAt: photo.created_at,
        signedUrl: signedUrlMap.get(photo.storage_path) ?? null,
      }));

    const coverUrl =
      (row.cover_photo_path ? signedUrlMap.get(row.cover_photo_path) : null) ??
      photos[0]?.signedUrl ??
      null;
    const coverMimeType =
      photos.find((photo) => photo.storagePath === row.cover_photo_path)?.mimeType ??
      photos[0]?.mimeType ??
      null;

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      date: row.date,
      endDate: row.end_date ?? row.date,
      location: row.location ?? '',
      coverPhotoPath: row.cover_photo_path,
      coverUrl,
      coverMimeType,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
      photos,
    };
  }

  private resolveDraftStoragePath(
    photo: MemoryDraftPhoto,
    uploadedPathsByDraftId: Map<string, string>,
  ): string | null {
    return photo.kind === 'existing'
      ? photo.storagePath
      : uploadedPathsByDraftId.get(photo.draftId) ?? null;
  }

  private async createSignedUrlMap(paths: string[]): Promise<Map<string, string>> {
    const uniquePaths = [...new Set(paths.filter(Boolean))];
    const signedUrlMap = new Map<string, string>();

    if (!uniquePaths.length) {
      return signedUrlMap;
    }

    for (let index = 0; index < uniquePaths.length; index += 50) {
      const chunk = uniquePaths.slice(index, index + 50);
      const { data, error } = await this.supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrls(chunk, 60 * 60 * 24 * 7);

      if (error) {
        throw error;
      }

      for (const entry of data ?? []) {
        if (entry.path && entry.signedUrl) {
          signedUrlMap.set(entry.path, entry.signedUrl);
        }
      }
    }

    return signedUrlMap;
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error && typeof error === 'object') {
      const candidate = error as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
        error_description?: string;
      };
      const parts = [
        candidate.message,
        candidate.details,
        candidate.hint,
        candidate.error_description,
      ].filter((value): value is string => Boolean(value?.trim()));

      if (parts.length) {
        return parts.join(' ');
      }
    }

    if (error instanceof Error && error.message) {
      return error.message;
    }

    return fallback;
  }
}
