export interface Database {
  public: {
    Tables: {
      allowed_users: {
        Row: {
          created_at: string;
          email: string;
          id: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
        };
        Relationships: [];
      };
      memories: {
        Row: {
          cover_photo_path: string | null;
          created_at: string;
          created_by: string | null;
          date: string;
          end_date: string;
          description: string | null;
          id: string;
          location: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          cover_photo_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          date: string;
          end_date: string;
          description?: string | null;
          id?: string;
          location?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          cover_photo_path?: string | null;
          created_at?: string;
          created_by?: string | null;
          date?: string;
          end_date?: string;
          description?: string | null;
          id?: string;
          location?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      memory_photos: {
        Row: {
          bytes: number | null;
          created_at: string;
          file_name: string;
          height: number | null;
          id: string;
          memory_id: string;
          mime_type: string;
          position: number;
          storage_path: string;
          width: number | null;
        };
        Insert: {
          bytes?: number | null;
          created_at?: string;
          file_name: string;
          height?: number | null;
          id?: string;
          memory_id: string;
          mime_type: string;
          position?: number;
          storage_path: string;
          width?: number | null;
        };
        Update: {
          bytes?: number | null;
          created_at?: string;
          file_name?: string;
          height?: number | null;
          id?: string;
          memory_id?: string;
          mime_type?: string;
          position?: number;
          storage_path?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'memory_photos_memory_id_fkey';
            columns: ['memory_id'];
            isOneToOne: false;
            referencedRelation: 'memories';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      is_allowed_user: {
        Args: {
          user_email?: string | null;
        };
        Returns: boolean;
      };
    };
    Views: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
