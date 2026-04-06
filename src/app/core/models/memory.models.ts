import { Database } from './database.types';

export type MemoryRow = Database['public']['Tables']['memories']['Row'];
export type MemoryPhotoRow = Database['public']['Tables']['memory_photos']['Row'];

export interface MemoryPhoto {
  id: string;
  memoryId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  position: number;
  createdAt: string;
  signedUrl: string | null;
}

export interface Memory {
  id: string;
  title: string;
  description: string;
  date: string;
  endDate: string;
  location: string;
  coverPhotoPath: string | null;
  coverUrl: string | null;
  coverMimeType: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  photos: MemoryPhoto[];
}

export interface ExistingDraftPhoto {
  draftId: string;
  kind: 'existing';
  id: string;
  previewUrl: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

export interface NewDraftPhoto {
  draftId: string;
  kind: 'new';
  previewUrl: string;
  file: File;
  fileName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

export type MemoryDraftPhoto = ExistingDraftPhoto | NewDraftPhoto;

export interface MemorySaveInput {
  id?: string;
  title: string;
  description: string;
  date: string;
  endDate: string;
  location: string;
  photos: MemoryDraftPhoto[];
}

export interface ArchiveDay {
  date: string;
  day: number;
  memories: Memory[];
}

export interface ArchiveMonth {
  month: number;
  label: string;
  coverUrl: string | null;
  coverMimeType: string | null;
  count: number;
  days: ArchiveDay[];
}

export interface ArchiveYear {
  year: number;
  totalCount: number;
  months: ArchiveMonth[];
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'neutral' | 'success' | 'error';
}
