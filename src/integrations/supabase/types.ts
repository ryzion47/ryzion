export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      org_invitations: {
        Row: {
          id: string;
          email: string;
          organization_id: string;
          role: string;
          token: string;
          invited_by: string | null;
          accepted_at: string | null;
          created_at: string;
          updated_at: string | null;
          organizations?: { name: string } | null;
        };
        Insert: {
          id?: string;
          email: string;
          organization_id: string;
          role: string;
          token: string;
          invited_by?: string | null;
          accepted_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          email?: string;
          organization_id?: string;
          role?: string;
          token?: string;
          invited_by?: string | null;
          accepted_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      audit_events: {
        Row: {
          id: string;
          user_id: string | null;
          event_type: string;
          ip_address: string | null;
          user_agent: string | null;
          details: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          event_type: string;
          ip_address?: string | null;
          user_agent?: string | null;
          details?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          event_type?: string;
          ip_address?: string | null;
          user_agent?: string | null;
          details?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      invitation_accounts: {
        Row: {
          id: string;
          user_id: string;
          bride_name: string;
          groom_name: string;
          event_date: string;
          slug: string;
          public_slug: string | null;
          website_name: string | null;
          story: string | null;
          venue_address: string | null;
          template_id: string | null;
          builder_document: Json | null;
          status: string;
          payment_status: string;
          selected_plan: string | null;
          slug_status: string | null;
          slug_reserved_at: string | null;
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          bride_name?: string;
          groom_name?: string;
          event_date?: string;
          slug?: string;
          public_slug?: string | null;
          website_name?: string | null;
          story?: string | null;
          venue_address?: string | null;
          template_id?: string | null;
          builder_document?: Json | null;
          status?: string;
          payment_status?: string;
          selected_plan?: string | null;
          slug_status?: string | null;
          slug_reserved_at?: string | null;
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          bride_name?: string;
          groom_name?: string;
          event_date?: string;
          slug?: string;
          public_slug?: string | null;
          website_name?: string | null;
          story?: string | null;
          venue_address?: string | null;
          template_id?: string | null;
          builder_document?: Json | null;
          status?: string;
          payment_status?: string;
          selected_plan?: string | null;
          slug_status?: string | null;
          slug_reserved_at?: string | null;
          published_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      invitation_orders: {
        Row: {
          id: string;
          invitation_account_id: string;
          plan: string;
          amount: number;
          payment_status: string;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          paid_at: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          invitation_account_id: string;
          plan: string;
          amount: number;
          payment_status?: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          paid_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          invitation_account_id?: string;
          plan?: string;
          amount?: number;
          payment_status?: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          paid_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      user_sessions: {
        Row: {
          id: string;
          user_id: string;
          session_id: string;
          device_name: string | null;
          browser: string | null;
          os: string | null;
          ip_address: string | null;
          location: string | null;
          revoked: boolean;
          last_activity: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          session_id: string;
          device_name?: string | null;
          browser?: string | null;
          os?: string | null;
          ip_address?: string | null;
          location?: string | null;
          revoked?: boolean;
          last_activity?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          session_id?: string;
          device_name?: string | null;
          browser?: string | null;
          os?: string | null;
          ip_address?: string | null;
          location?: string | null;
          revoked?: boolean;
          last_activity?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      builder_ai_generations: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          organization_id: string | null;
          output: Json;
          owner_id: string;
          prompt: string;
          site_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          organization_id?: string | null;
          output: Json;
          owner_id: string;
          prompt: string;
          site_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          organization_id?: string | null;
          output?: Json;
          owner_id?: string;
          prompt?: string;
          site_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "builder_ai_generations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "builder_ai_generations_site_id_fkey";
            columns: ["site_id"];
            isOneToOne: false;
            referencedRelation: "builder_sites";
            referencedColumns: ["id"];
          },
        ];
      };
      builder_sites: {
        Row: {
          body_font: string | null;
          content: Json;
          created_at: string;
          id: string;
          organization_id: string | null;
          owner_id: string;
          palette: Json;
          primary_font: string | null;
          published: boolean;
          published_at: string | null;
          seo_description: string | null;
          seo_og_image: string | null;
          seo_title: string | null;
          slug: string;
          template_code: string | null;
          tenant_id: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          body_font?: string | null;
          content?: Json;
          created_at?: string;
          id?: string;
          organization_id?: string | null;
          owner_id: string;
          palette?: Json;
          primary_font?: string | null;
          published?: boolean;
          published_at?: string | null;
          seo_description?: string | null;
          seo_og_image?: string | null;
          seo_title?: string | null;
          slug: string;
          template_code?: string | null;
          tenant_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Update: {
          body_font?: string | null;
          content?: Json;
          created_at?: string;
          id?: string;
          organization_id?: string | null;
          owner_id?: string;
          palette?: Json;
          primary_font?: string | null;
          published?: boolean;
          published_at?: string | null;
          seo_description?: string | null;
          seo_og_image?: string | null;
          seo_title?: string | null;
          slug?: string;
          template_code?: string | null;
          tenant_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "builder_sites_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      builder_templates: {
        Row: {
          active: boolean;
          category: string;
          code: string;
          created_at: string;
          id: string;
          name: string;
          sections: Json;
          tint: string | null;
        };
        Insert: {
          active?: boolean;
          category?: string;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          sections?: Json;
          tint?: string | null;
        };
        Update: {
          active?: boolean;
          category?: string;
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sections?: Json;
          tint?: string | null;
        };
        Relationships: [];
      };
      builder_versions: {
        Row: {
          content: Json;
          created_at: string;
          id: string;
          label: string | null;
          organization_id: string | null;
          owner_id: string;
          site_id: string;
        };
        Insert: {
          content: Json;
          created_at?: string;
          id?: string;
          label?: string | null;
          organization_id?: string | null;
          owner_id: string;
          site_id: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          id?: string;
          label?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "builder_versions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "builder_versions_site_id_fkey";
            columns: ["site_id"];
            isOneToOne: false;
            referencedRelation: "builder_sites";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_events: {
        Row: {
          all_day: boolean;
          color: string;
          created_at: string;
          description: string | null;
          ends_at: string | null;
          event_type: string;
          id: string;
          location: string | null;
          organization_id: string | null;
          owner_id: string;
          project_id: string | null;
          starts_at: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          description?: string | null;
          ends_at?: string | null;
          event_type?: string;
          id?: string;
          location?: string | null;
          organization_id?: string | null;
          owner_id: string;
          project_id?: string | null;
          starts_at: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          description?: string | null;
          ends_at?: string | null;
          event_type?: string;
          id?: string;
          location?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          project_id?: string | null;
          starts_at?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "calendar_events_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          percent_off: number;
          redemptions: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          percent_off?: number;
          redemptions?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          percent_off?: number;
          redemptions?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      crm_leads: {
        Row: {
          budget_amount: number | null;
          city: string | null;
          client_user_id: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          couple_name: string;
          created_at: string;
          currency: string;
          event_type: string | null;
          id: string;
          is_album_submitted: boolean | null;
          is_converted: boolean | null;
          is_features_unlocked: boolean | null;
          last_activity_at: string | null;
          notes: string | null;
          organization_id: string | null;
          owner_id: string;
          pipeline_id: string;
          position: number;
          score: number;
          source: string | null;
          stage_id: string;
          status: string;
          updated_at: string;
          wedding_date: string | null;
        };
        Insert: {
          budget_amount?: number | null;
          city?: string | null;
          client_user_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          couple_name: string;
          created_at?: string;
          currency?: string;
          event_type?: string | null;
          id?: string;
          is_album_submitted?: boolean | null;
          is_converted?: boolean | null;
          is_features_unlocked?: boolean | null;
          last_activity_at?: string | null;
          notes?: string | null;
          organization_id?: string | null;
          owner_id: string;
          pipeline_id: string;
          position?: number;
          score?: number;
          source?: string | null;
          stage_id: string;
          status?: string;
          updated_at?: string;
          wedding_date?: string | null;
        };
        Update: {
          budget_amount?: number | null;
          city?: string | null;
          client_user_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          couple_name?: string;
          created_at?: string;
          currency?: string;
          event_type?: string | null;
          id?: string;
          is_album_submitted?: boolean | null;
          is_converted?: boolean | null;
          is_features_unlocked?: boolean | null;
          last_activity_at?: string | null;
          notes?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          pipeline_id?: string;
          position?: number;
          score?: number;
          source?: string | null;
          stage_id?: string;
          status?: string;
          updated_at?: string;
          wedding_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "crm_leads_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_leads_pipeline_id_fkey";
            columns: ["pipeline_id"];
            isOneToOne: false;
            referencedRelation: "crm_pipelines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_leads_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "crm_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_pipelines: {
        Row: {
          created_at: string;
          id: string;
          is_default: boolean;
          name: string;
          organization_id: string | null;
          owner_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name: string;
          organization_id?: string | null;
          owner_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
          organization_id?: string | null;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_pipelines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_stages: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          is_lost: boolean;
          is_won: boolean;
          name: string;
          organization_id: string | null;
          owner_id: string;
          pipeline_id: string;
          position: number;
          updated_at: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          id?: string;
          is_lost?: boolean;
          is_won?: boolean;
          name: string;
          organization_id?: string | null;
          owner_id: string;
          pipeline_id: string;
          position?: number;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          is_lost?: boolean;
          is_won?: boolean;
          name?: string;
          organization_id?: string | null;
          owner_id?: string;
          pipeline_id?: string;
          position?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_stages_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_stages_pipeline_id_fkey";
            columns: ["pipeline_id"];
            isOneToOne: false;
            referencedRelation: "crm_pipelines";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_tasks: {
        Row: {
          assignee: string | null;
          completed_at: string | null;
          created_at: string;
          due_date: string | null;
          id: string;
          lead_id: string | null;
          notes: string | null;
          organization_id: string | null;
          owner_id: string;
          position: number;
          priority: string;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          assignee?: string | null;
          completed_at?: string | null;
          created_at?: string;
          due_date?: string | null;
          id?: string;
          lead_id?: string | null;
          notes?: string | null;
          organization_id?: string | null;
          owner_id: string;
          position?: number;
          priority?: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          assignee?: string | null;
          completed_at?: string | null;
          created_at?: string;
          due_date?: string | null;
          id?: string;
          lead_id?: string | null;
          notes?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          position?: number;
          priority?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_tasks_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "crm_leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_tasks_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      domains: {
        Row: {
          created_at: string;
          domain: string;
          id: string;
          ssl: boolean;
          studio_id: string | null;
          updated_at: string;
          verified: boolean;
        };
        Insert: {
          created_at?: string;
          domain: string;
          id?: string;
          ssl?: boolean;
          studio_id?: string | null;
          updated_at?: string;
          verified?: boolean;
        };
        Update: {
          created_at?: string;
          domain?: string;
          id?: string;
          ssl?: boolean;
          studio_id?: string | null;
          updated_at?: string;
          verified?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "domains_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
            referencedColumns: ["id"];
          },
        ];
      };
      gallery_albums: {
        Row: {
          cover_tint: string;
          created_at: string;
          id: string;
          name: string;
          organization_id: string | null;
          owner_id: string;
          project_id: string | null;
          updated_at: string;
        };
        Insert: {
          cover_tint?: string;
          created_at?: string;
          id?: string;
          name: string;
          organization_id?: string | null;
          owner_id: string;
          project_id?: string | null;
          updated_at?: string;
        };
        Update: {
          cover_tint?: string;
          created_at?: string;
          id?: string;
          name?: string;
          organization_id?: string | null;
          owner_id?: string;
          project_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gallery_albums_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_albums_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount: number;
          client_name: string;
          created_at: string;
          currency: string;
          due_date: string | null;
          id: string;
          issued_at: string;
          lead_id: string | null;
          metadata: Json;
          notes: string | null;
          number: string;
          organization_id: string | null;
          owner_id: string;
          paid_at: string | null;
          status: string;
          tax_amount: number;
          updated_at: string;
        };
        Insert: {
          amount?: number;
          client_name: string;
          created_at?: string;
          currency?: string;
          due_date?: string | null;
          id?: string;
          issued_at?: string;
          lead_id?: string | null;
          metadata?: Json;
          notes?: string | null;
          number: string;
          organization_id?: string | null;
          owner_id: string;
          paid_at?: string | null;
          status?: string;
          tax_amount?: number;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          client_name?: string;
          created_at?: string;
          currency?: string;
          due_date?: string | null;
          id?: string;
          issued_at?: string;
          lead_id?: string | null;
          metadata?: Json;
          notes?: string | null;
          number?: string;
          organization_id?: string | null;
          owner_id?: string;
          paid_at?: string | null;
          status?: string;
          tax_amount?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "crm_leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      jobs: {
        Row: {
          attempts: number;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          locked_until: string | null;
          max_attempts: number;
          organization_id: string | null;
          owner_id: string | null;
          payload: Json;
          run_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind: string;
          locked_until?: string | null;
          max_attempts?: number;
          organization_id?: string | null;
          owner_id?: string | null;
          payload?: Json;
          run_at?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: string;
          locked_until?: string | null;
          max_attempts?: number;
          organization_id?: string | null;
          owner_id?: string | null;
          payload?: Json;
          run_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      marketplace_vendors: {
        Row: {
          category: string;
          city: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          cover_tint: string | null;
          created_at: string;
          description: string | null;
          id: string;
          is_pro: boolean;
          is_verified: boolean;
          jobs_completed: number;
          name: string;
          organization_id: string | null;
          owner_id: string;
          price_unit: string | null;
          rating: number | null;
          starting_price: number | null;
          status: string;
          tags: string[];
          updated_at: string;
        };
        Insert: {
          category: string;
          city?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          cover_tint?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_pro?: boolean;
          is_verified?: boolean;
          jobs_completed?: number;
          name: string;
          organization_id?: string | null;
          owner_id: string;
          price_unit?: string | null;
          rating?: number | null;
          starting_price?: number | null;
          status?: string;
          tags?: string[];
          updated_at?: string;
        };
        Update: {
          category?: string;
          city?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          cover_tint?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_pro?: boolean;
          is_verified?: boolean;
          jobs_completed?: number;
          name?: string;
          organization_id?: string | null;
          owner_id?: string;
          price_unit?: string | null;
          rating?: number | null;
          starting_price?: number | null;
          status?: string;
          tags?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketplace_vendors_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_members: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          id: string;
          invited_at: string | null;
          invited_by: string | null;
          organization_id: string;
          role: Database["public"]["Enums"]["org_role_enum"];
          user_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          id?: string;
          invited_at?: string | null;
          invited_by?: string | null;
          organization_id: string;
          role?: Database["public"]["Enums"]["org_role_enum"];
          user_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          id?: string;
          invited_at?: string | null;
          invited_by?: string | null;
          organization_id?: string;
          role?: Database["public"]["Enums"]["org_role_enum"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          company_type: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          plan: string;
          settings: Json;
          slug: string;
          status: string;
          storage_config: Json;
          storage_provider: string;
          updated_at: string;
        };
        Insert: {
          company_type?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          plan?: string;
          settings?: Json;
          slug: string;
          status?: string;
          storage_config?: Json;
          storage_provider?: string;
          updated_at?: string;
        };
        Update: {
          company_type?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          plan?: string;
          settings?: Json;
          slug?: string;
          status?: string;
          storage_config?: Json;
          storage_provider?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount: number;
          client_name: string | null;
          created_at: string;
          currency: string;
          id: string;
          invoice_id: string | null;
          metadata: Json;
          method: string;
          organization_id: string | null;
          owner_id: string;
          received_at: string;
          reference: string | null;
        };
        Insert: {
          amount: number;
          client_name?: string | null;
          created_at?: string;
          currency?: string;
          id?: string;
          invoice_id?: string | null;
          metadata?: Json;
          method: string;
          organization_id?: string | null;
          owner_id: string;
          received_at?: string;
          reference?: string | null;
        };
        Update: {
          amount?: number;
          client_name?: string | null;
          created_at?: string;
          currency?: string;
          id?: string;
          invoice_id?: string | null;
          metadata?: Json;
          method?: string;
          organization_id?: string | null;
          owner_id?: string;
          received_at?: string;
          reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          address: string | null;
          avatar_url: string | null;
          categories: Json;
          company_type: string | null;
          created_at: string;
          current_organization_id: string | null;
          deleted_at: string | null;
          disabled_modules: Json;
          email: string;
          full_name: string | null;
          gstin: string | null;
          id: string;
          legal_name: string | null;
          onboarded_at: string | null;
          phone: string | null;
          preferences: Json;
          recommended_plan: string | null;
          status: string;
          studio: string | null;
          team_size: number | null;
          user_type: string | null;
          website: string | null;
          weddings_per_month: number | null;
        };
        Insert: {
          address?: string | null;
          avatar_url?: string | null;
          categories?: Json;
          company_type?: string | null;
          created_at?: string;
          current_organization_id?: string | null;
          deleted_at?: string | null;
          disabled_modules?: Json;
          email: string;
          full_name?: string | null;
          gstin?: string | null;
          id: string;
          legal_name?: string | null;
          onboarded_at?: string | null;
          phone?: string | null;
          preferences?: Json;
          recommended_plan?: string | null;
          status?: string;
          studio?: string | null;
          team_size?: number | null;
          user_type?: string | null;
          website?: string | null;
          weddings_per_month?: number | null;
        };
        Update: {
          address?: string | null;
          avatar_url?: string | null;
          categories?: Json;
          company_type?: string | null;
          created_at?: string;
          current_organization_id?: string | null;
          deleted_at?: string | null;
          disabled_modules?: Json;
          email?: string;
          full_name?: string | null;
          gstin?: string | null;
          id?: string;
          legal_name?: string | null;
          onboarded_at?: string | null;
          phone?: string | null;
          preferences?: Json;
          recommended_plan?: string | null;
          status?: string;
          studio?: string | null;
          team_size?: number | null;
          user_type?: string | null;
          website?: string | null;
          weddings_per_month?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_current_organization_id_fkey";
            columns: ["current_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          accent: string;
          budget_inr: number;
          created_at: string;
          event_date: string | null;
          event_type: Database["public"]["Enums"]["event_type_enum"];
          id: string;
          name: string;
          notes: string | null;
          organization_id: string | null;
          owner_id: string;
          progress: number;
          status: string;
          team_size: number;
          type: string;
          updated_at: string;
        };
        Insert: {
          accent?: string;
          budget_inr?: number;
          created_at?: string;
          event_date?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          name: string;
          notes?: string | null;
          organization_id?: string | null;
          owner_id: string;
          progress?: number;
          status?: string;
          team_size?: number;
          type?: string;
          updated_at?: string;
        };
        Update: {
          accent?: string;
          budget_inr?: number;
          created_at?: string;
          event_date?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          name?: string;
          notes?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          progress?: number;
          status?: string;
          team_size?: number;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limits: {
        Row: {
          bucket: string;
          count: number;
          expires_at: string;
          key: string;
          window_start: string;
        };
        Insert: {
          bucket: string;
          count?: number;
          expires_at: string;
          key: string;
          window_start: string;
        };
        Update: {
          bucket?: string;
          count?: number;
          expires_at?: string;
          key?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      security_events: {
        Row: {
          bucket: string | null;
          created_at: string;
          detail: Json;
          email: string | null;
          event_type: string;
          id: string;
          ip: string | null;
          route: string | null;
          severity: string;
          user_id: string | null;
        };
        Insert: {
          bucket?: string | null;
          created_at?: string;
          detail?: Json;
          email?: string | null;
          event_type: string;
          id?: string;
          ip?: string | null;
          route?: string | null;
          severity?: string;
          user_id?: string | null;
        };
        Update: {
          bucket?: string | null;
          created_at?: string;
          detail?: Json;
          email?: string | null;
          event_type?: string;
          id?: string;
          ip?: string | null;
          route?: string | null;
          severity?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      storage_assets: {
        Row: {
          album_id: string | null;
          avif_status: string;
          bucket_id: string | null;
          bytes: number;
          checksum: string | null;
          created_at: string;
          derivatives: Json;
          duration_seconds: number | null;
          entity: string | null;
          entity_id: string | null;
          etag: string | null;
          height: number | null;
          id: string;
          last_accessed_at: string | null;
          metadata: Json;
          mime: string | null;
          module: string | null;
          organization_id: string | null;
          original_name: string | null;
          owner_id: string | null;
          path: string;
          signed_url_ttl_seconds: number;
          starred: boolean;
          tenant_id: string | null;
          thumb_status: string;
          tier: string;
          updated_at: string;
          webp_status: string;
          width: number | null;
        };
        Insert: {
          album_id?: string | null;
          avif_status?: string;
          bucket_id?: string | null;
          bytes?: number;
          checksum?: string | null;
          created_at?: string;
          derivatives?: Json;
          duration_seconds?: number | null;
          entity?: string | null;
          entity_id?: string | null;
          etag?: string | null;
          height?: number | null;
          id?: string;
          last_accessed_at?: string | null;
          metadata?: Json;
          mime?: string | null;
          module?: string | null;
          organization_id?: string | null;
          original_name?: string | null;
          owner_id?: string | null;
          path: string;
          signed_url_ttl_seconds?: number;
          starred?: boolean;
          tenant_id?: string | null;
          thumb_status?: string;
          tier?: string;
          updated_at?: string;
          webp_status?: string;
          width?: number | null;
        };
        Update: {
          album_id?: string | null;
          avif_status?: string;
          bucket_id?: string | null;
          bytes?: number;
          checksum?: string | null;
          created_at?: string;
          derivatives?: Json;
          duration_seconds?: number | null;
          entity?: string | null;
          entity_id?: string | null;
          etag?: string | null;
          height?: number | null;
          id?: string;
          last_accessed_at?: string | null;
          metadata?: Json;
          mime?: string | null;
          module?: string | null;
          organization_id?: string | null;
          original_name?: string | null;
          owner_id?: string | null;
          path?: string;
          signed_url_ttl_seconds?: number;
          starred?: boolean;
          tenant_id?: string | null;
          thumb_status?: string;
          tier?: string;
          updated_at?: string;
          webp_status?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "storage_assets_album_id_fkey";
            columns: ["album_id"];
            isOneToOne: false;
            referencedRelation: "gallery_albums";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "storage_assets_bucket_id_fkey";
            columns: ["bucket_id"];
            isOneToOne: false;
            referencedRelation: "storage_buckets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "storage_assets_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      storage_audit_events: {
        Row: {
          action: string;
          actor_id: string | null;
          asset_id: string | null;
          bytes: number | null;
          created_at: string;
          detail: Json;
          id: string;
          ip: unknown;
          object_key: string | null;
          organization_id: string | null;
          user_agent: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          asset_id?: string | null;
          bytes?: number | null;
          created_at?: string;
          detail?: Json;
          id?: string;
          ip?: unknown;
          object_key?: string | null;
          organization_id?: string | null;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          asset_id?: string | null;
          bytes?: number | null;
          created_at?: string;
          detail?: Json;
          id?: string;
          ip?: unknown;
          object_key?: string | null;
          organization_id?: string | null;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      storage_buckets: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          id: string;
          name: string;
          price_per_gb_egress: number;
          price_per_gb_month: number;
          provider: string;
          region: string | null;
          tier: string;
        };
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          price_per_gb_egress?: number;
          price_per_gb_month?: number;
          provider: string;
          region?: string | null;
          tier: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          price_per_gb_egress?: number;
          price_per_gb_month?: number;
          provider?: string;
          region?: string | null;
          tier?: string;
        };
        Relationships: [];
      };
      storage_pipeline_jobs: {
        Row: {
          asset_id: string;
          attempts: number;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          organization_id: string | null;
          output_path: string | null;
          owner_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          asset_id: string;
          attempts?: number;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind: string;
          organization_id?: string | null;
          output_path?: string | null;
          owner_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          asset_id?: string;
          attempts?: number;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: string;
          organization_id?: string | null;
          output_path?: string | null;
          owner_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "storage_pipeline_jobs_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "storage_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "storage_pipeline_jobs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      storage_tier_rules: {
        Row: {
          created_at: string;
          enabled: boolean;
          from_tier: string;
          id: string;
          mime_prefix: string | null;
          name: string;
          older_than_days: number;
          tenant_id: string | null;
          to_tier: string;
        };
        Insert: {
          created_at?: string;
          enabled?: boolean;
          from_tier: string;
          id?: string;
          mime_prefix?: string | null;
          name: string;
          older_than_days: number;
          tenant_id?: string | null;
          to_tier: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          from_tier?: string;
          id?: string;
          mime_prefix?: string | null;
          name?: string;
          older_than_days?: number;
          tenant_id?: string | null;
          to_tier?: string;
        };
        Relationships: [];
      };
      storage_usage_daily: {
        Row: {
          bucket_id: string | null;
          bytes_egress: number;
          bytes_stored: number;
          cost_estimate: number;
          day: string;
          id: string;
          requests_get: number;
          requests_put: number;
          tenant_id: string | null;
        };
        Insert: {
          bucket_id?: string | null;
          bytes_egress?: number;
          bytes_stored?: number;
          cost_estimate?: number;
          day: string;
          id?: string;
          requests_get?: number;
          requests_put?: number;
          tenant_id?: string | null;
        };
        Update: {
          bucket_id?: string | null;
          bytes_egress?: number;
          bytes_stored?: number;
          cost_estimate?: number;
          day?: string;
          id?: string;
          requests_get?: number;
          requests_put?: number;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "storage_usage_daily_bucket_id_fkey";
            columns: ["bucket_id"];
            isOneToOne: false;
            referencedRelation: "storage_buckets";
            referencedColumns: ["id"];
          },
        ];
      };
      studios: {
        Row: {
          created_at: string;
          health: number;
          id: string;
          mrr: number;
          name: string;
          owner_email: string | null;
          plan: string;
          status: string;
          storage_gb: number;
          updated_at: string;
          users_count: number;
        };
        Insert: {
          created_at?: string;
          health?: number;
          id?: string;
          mrr?: number;
          name: string;
          owner_email?: string | null;
          plan?: string;
          status?: string;
          storage_gb?: number;
          updated_at?: string;
          users_count?: number;
        };
        Update: {
          created_at?: string;
          health?: number;
          id?: string;
          mrr?: number;
          name?: string;
          owner_email?: string | null;
          plan?: string;
          status?: string;
          storage_gb?: number;
          updated_at?: string;
          users_count?: number;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          plan: string;
          renews_at: string | null;
          status: string;
          studio_id: string | null;
          updated_at: string;
          promotion_id: string | null;
          original_price: number | null;
          discount: number | null;
          final_price: number | null;
          founder_status: boolean | null;
          subscription_date: string | null;
          price_lock_expiry: string | null;
        };
        Insert: {
          amount?: number;
          created_at?: string;
          id?: string;
          plan: string;
          renews_at?: string | null;
          status?: string;
          studio_id?: string | null;
          updated_at?: string;
          promotion_id?: string | null;
          original_price?: number | null;
          discount?: number | null;
          final_price?: number | null;
          founder_status?: boolean | null;
          subscription_date?: string | null;
          price_lock_expiry?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          plan?: string;
          renews_at?: string | null;
          status?: string;
          studio_id?: string | null;
          updated_at?: string;
          promotion_id?: string | null;
          original_price?: number | null;
          discount?: number | null;
          final_price?: number | null;
          founder_status?: boolean | null;
          subscription_date?: string | null;
          price_lock_expiry?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
            referencedColumns: ["id"];
          },
        ];
      };
      wedding_guests: {
        Row: {
          id: string;
          invitation_account_id: string;
          name: string;
          email: string | null;
          side: "Bride" | "Groom" | "Both";
          rsvp_status: "Pending" | "Going" | "Not Going" | "Maybe";
          food_preference: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          invitation_account_id: string;
          name: string;
          email?: string | null;
          side?: "Bride" | "Groom" | "Both";
          rsvp_status?: "Pending" | "Going" | "Not Going" | "Maybe";
          food_preference?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          invitation_account_id?: string;
          name?: string;
          email?: string | null;
          side?: "Bride" | "Groom" | "Both";
          rsvp_status?: "Pending" | "Going" | "Not Going" | "Maybe";
          food_preference?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wedding_guests_invitation_account_id_fkey";
            columns: ["invitation_account_id"];
            isOneToOne: false;
            referencedRelation: "invitation_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          body: string | null;
          created_at: string;
          id: string;
          priority: string;
          requester_email: string | null;
          status: string;
          studio_id: string | null;
          subject: string;
          updated_at: string;
        };
        Insert: {
          body?: string | null;
          created_at?: string;
          id?: string;
          priority?: string;
          requester_email?: string | null;
          status?: string;
          studio_id?: string | null;
          subject: string;
          updated_at?: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          id?: string;
          priority?: string;
          requester_email?: string | null;
          status?: string;
          studio_id?: string | null;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
            referencedColumns: ["id"];
          },
        ];
      };
      team_attendance: {
        Row: {
          created_at: string;
          day: string;
          id: string;
          member_id: string;
          note: string | null;
          organization_id: string | null;
          owner_id: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          day?: string;
          id?: string;
          member_id: string;
          note?: string | null;
          organization_id?: string | null;
          owner_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          id?: string;
          member_id?: string;
          note?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "team_attendance_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "team_attendance_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      team_members: {
        Row: {
          base_salary: number | null;
          city: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          jobs_count: number;
          load_pct: number;
          notes: string | null;
          organization_id: string | null;
          owner_id: string;
          phone: string | null;
          rating: number | null;
          role: string;
          status: string;
          tint: string | null;
          updated_at: string;
        };
        Insert: {
          base_salary?: number | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          full_name: string;
          id?: string;
          jobs_count?: number;
          load_pct?: number;
          notes?: string | null;
          organization_id?: string | null;
          owner_id: string;
          phone?: string | null;
          rating?: number | null;
          role?: string;
          status?: string;
          tint?: string | null;
          updated_at?: string;
        };
        Update: {
          base_salary?: number | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          jobs_count?: number;
          load_pct?: number;
          notes?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          phone?: string | null;
          rating?: number | null;
          role?: string;
          status?: string;
          tint?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "team_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      templates: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          name: string;
          preview_url: string | null;
          published: boolean;
          updated_at: string;
          uses: number;
        };
        Insert: {
          category?: string;
          created_at?: string;
          id?: string;
          name: string;
          preview_url?: string | null;
          published?: boolean;
          updated_at?: string;
          uses?: number;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          name?: string;
          preview_url?: string | null;
          published?: boolean;
          updated_at?: string;
          uses?: number;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      vendor_quotes: {
        Row: {
          budget: number | null;
          created_at: string;
          event_date: string | null;
          id: string;
          message: string | null;
          requester_id: string;
          status: string;
          vendor_id: string;
        };
        Insert: {
          budget?: number | null;
          created_at?: string;
          event_date?: string | null;
          id?: string;
          message?: string | null;
          requester_id: string;
          status?: string;
          vendor_id: string;
        };
        Update: {
          budget?: number | null;
          created_at?: string;
          event_date?: string | null;
          id?: string;
          message?: string | null;
          requester_id?: string;
          status?: string;
          vendor_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vendor_quotes_vendor_id_fkey";
            columns: ["vendor_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_vendors";
            referencedColumns: ["id"];
          },
        ];
      };
      wedding_invites: {
        Row: {
          channels: Json;
          couple_a: string;
          couple_b: string;
          created_at: string;
          event_type: Database["public"]["Enums"]["event_type_enum"];
          id: string;
          organization_id: string | null;
          owner_id: string;
          primary_client_name: string | null;
          recipient_count: number;
          rsvp_slug: string;
          secondary_client_name: string | null;
          status: string;
          template: string;
          updated_at: string;
          venue: string;
          version: number;
          wedding_date: string | null;
        };
        Insert: {
          channels?: Json;
          couple_a?: string;
          couple_b?: string;
          created_at?: string;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          organization_id?: string | null;
          owner_id: string;
          primary_client_name?: string | null;
          recipient_count?: number;
          rsvp_slug?: string;
          secondary_client_name?: string | null;
          status?: string;
          template?: string;
          updated_at?: string;
          venue?: string;
          version?: number;
          wedding_date?: string | null;
        };
        Update: {
          channels?: Json;
          couple_a?: string;
          couple_b?: string;
          created_at?: string;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          organization_id?: string | null;
          owner_id?: string;
          primary_client_name?: string | null;
          recipient_count?: number;
          rsvp_slug?: string;
          secondary_client_name?: string | null;
          status?: string;
          template?: string;
          updated_at?: string;
          venue?: string;
          version?: number;
          wedding_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "wedding_invites_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      job_stats: {
        Row: {
          done: number | null;
          failed: number | null;
          kind: string | null;
          pending: number | null;
          running: number | null;
        };
        Relationships: [];
      };
      storage_usage_by_org: {
        Row: {
          bytes_total: number | null;
          document_bytes: number | null;
          document_count: number | null;
          file_count: number | null;
          image_bytes: number | null;
          image_count: number | null;
          last_upload_at: string | null;
          organization_id: string | null;
          video_bytes: number | null;
          video_count: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "storage_assets_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pricing_rules: {
        Row: {
          id: string;
          plan_code: string;
          billing_period: string;
          price: number;
          currency: string;
          country: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          plan_code: string;
          billing_period: string;
          price: number;
          currency?: string;
          country?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          plan_code?: string;
          billing_period?: string;
          price?: number;
          currency?: string;
          country?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      feature_flags: {
        Row: {
          id: string;
          flag_name: string;
          is_enabled: boolean;
          description: string | null;
          applies_to_plans: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          flag_name: string;
          is_enabled?: boolean;
          description?: string | null;
          applies_to_plans?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          flag_name?: string;
          is_enabled?: boolean;
          description?: string | null;
          applies_to_plans?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscription_limits: {
        Row: {
          id: string;
          plan_code: string;
          max_organizations: number;
          max_team_members: number;
          max_clients: number;
          max_events: number;
          max_storage_mb: number;
          max_invitations: number;
          max_automation_runs: number;
          max_api_requests: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          plan_code: string;
          max_organizations?: number;
          max_team_members?: number;
          max_clients?: number;
          max_events?: number;
          max_storage_mb?: number;
          max_invitations?: number;
          max_automation_runs?: number;
          max_api_requests?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          plan_code?: string;
          max_organizations?: number;
          max_team_members?: number;
          max_clients?: number;
          max_events?: number;
          max_storage_mb?: number;
          max_invitations?: number;
          max_automation_runs?: number;
          max_api_requests?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      storage_plans: {
        Row: {
          id: string;
          tier_id: string;
          size_gb: number;
          price_monthly: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tier_id: string;
          size_gb: number;
          price_monthly: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tier_id?: string;
          size_gb?: number;
          price_monthly?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      coupon_codes: {
        Row: {
          id: string;
          code: string;
          discount_type: string;
          discount_value: number;
          max_redemptions: number | null;
          redemptions_count: number;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          discount_type: string;
          discount_value: number;
          max_redemptions?: number | null;
          redemptions_count?: number;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          discount_type?: string;
          discount_value?: number;
          max_redemptions?: number | null;
          redemptions_count?: number;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      usage_tracking: {
        Row: {
          id: string;
          organization_id: string;
          month: string;
          automation_runs: number;
          api_requests: number;
          invitations_created: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          month: string;
          automation_runs?: number;
          api_requests?: number;
          invitations_created?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          month?: string;
          automation_runs?: number;
          api_requests?: number;
          invitations_created?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      claim_jobs: {
        Args: { _kinds: string[]; _lease_seconds?: number; _limit: number };
        Returns: {
          attempts: number;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          locked_until: string | null;
          max_attempts: number;
          organization_id: string | null;
          owner_id: string | null;
          payload: Json;
          run_at: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      current_org: { Args: never; Returns: string };
      enqueue_derivative_jobs: {
        Args: { _asset: string };
        Returns: {
          asset_id: string;
          attempts: number;
          created_at: string;
          error: string | null;
          id: string;
          kind: string;
          organization_id: string | null;
          output_path: string | null;
          owner_id: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "storage_pipeline_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      ensure_default_pipeline: { Args: { _user: string }; Returns: string };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_org_member: { Args: { _org: string; _user: string }; Returns: boolean };
      org_has_role: {
        Args: {
          _org: string;
          _roles: Database["public"]["Enums"]["org_role_enum"][];
          _user: string;
        };
        Returns: boolean;
      };
      rl_hit: {
        Args: {
          _bucket: string;
          _key: string;
          _limit: number;
          _window_seconds: number;
        };
        Returns: {
          allowed: boolean;
          remaining: number;
          reset_at: string;
          retry_after: number;
        }[];
      };
      rl_prune: { Args: never; Returns: number };
    };
    Enums: {
      app_role: "superadmin" | "admin" | "staff" | "photographer" | "client" | "vendor";
      event_type_enum:
        | "wedding"
        | "engagement"
        | "birthday"
        | "anniversary"
        | "corporate"
        | "conference"
        | "festival"
        | "concert"
        | "exhibition"
        | "tradeshow"
        | "product_launch"
        | "brand_activation"
        | "gala"
        | "fundraiser"
        | "sports"
        | "religious"
        | "cultural"
        | "graduation"
        | "baby_shower"
        | "reunion"
        | "retreat"
        | "workshop"
        | "photoshoot"
        | "film_production"
        | "other";
      org_role_enum:
        | "owner"
        | "admin"
        | "manager"
        | "sales"
        | "marketing"
        | "finance"
        | "support"
        | "photographer"
        | "videographer"
        | "editor"
        | "freelancer"
        | "employee"
        | "client"
        | "guest";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["superadmin", "admin", "staff", "photographer", "client", "vendor"],
      event_type_enum: [
        "wedding",
        "engagement",
        "birthday",
        "anniversary",
        "corporate",
        "conference",
        "festival",
        "concert",
        "exhibition",
        "tradeshow",
        "product_launch",
        "brand_activation",
        "gala",
        "fundraiser",
        "sports",
        "religious",
        "cultural",
        "graduation",
        "baby_shower",
        "reunion",
        "retreat",
        "workshop",
        "photoshoot",
        "film_production",
        "other",
      ],
      org_role_enum: [
        "owner",
        "admin",
        "manager",
        "sales",
        "marketing",
        "finance",
        "support",
        "photographer",
        "videographer",
        "editor",
        "freelancer",
        "employee",
        "client",
        "guest",
      ],
    },
  },
} as const;
