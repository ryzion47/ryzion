export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      audit_events: {
        Row: {
          created_at: string;
          details: Json | null;
          event_type: string;
          id: string;
          ip_address: string | null;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          details?: Json | null;
          event_type: string;
          id?: string;
          ip_address?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          details?: Json | null;
          event_type?: string;
          id?: string;
          ip_address?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      billing_ledgers: {
        Row: {
          amount: number;
          created_at: string;
          description: string;
          id: string;
          purchase_id: string | null;
          studio_id: string | null;
          type: string;
          user_id: string | null;
        };
        Insert: {
          amount: number;
          created_at?: string;
          description: string;
          id?: string;
          purchase_id?: string | null;
          studio_id?: string | null;
          type?: string;
          user_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          description?: string;
          id?: string;
          purchase_id?: string | null;
          studio_id?: string | null;
          type?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "billing_ledgers_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "billing_ledgers_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
            referencedColumns: ["id"];
          },
        ];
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
      business_types: {
        Row: {
          active: boolean;
          category: string;
          code: string;
          created_at: string;
          default_modules: Json;
          description: string | null;
          id: string;
          name: string;
        };
        Insert: {
          active?: boolean;
          category?: string;
          code: string;
          created_at?: string;
          default_modules?: Json;
          description?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          active?: boolean;
          category?: string;
          code?: string;
          created_at?: string;
          default_modules?: Json;
          description?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [];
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
      client_album_selections: {
        Row: {
          client_user_id: string;
          file_name: string;
          id: string;
          is_selected: boolean;
          lead_id: string;
          organization_id: string;
          photo_url: string;
          selected_at: string | null;
        };
        Insert: {
          client_user_id: string;
          file_name: string;
          id?: string;
          is_selected?: boolean;
          lead_id: string;
          organization_id: string;
          photo_url: string;
          selected_at?: string | null;
        };
        Update: {
          client_user_id?: string;
          file_name?: string;
          id?: string;
          is_selected?: boolean;
          lead_id?: string;
          organization_id?: string;
          photo_url?: string;
          selected_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "client_album_selections_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "crm_leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_album_selections_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      client_portal_invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          id: string;
          invited_by: string;
          organization_id: string;
          token: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          invited_by: string;
          organization_id: string;
          token: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          invited_by?: string;
          organization_id?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_portal_invitations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: {
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          notes: string | null;
          organization_id: string;
          phone: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          full_name: string;
          id?: string;
          notes?: string | null;
          organization_id: string;
          phone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          notes?: string | null;
          organization_id?: string;
          phone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clients_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      consent_records: {
        Row: {
          collection_point: string;
          created_at: string;
          granted: boolean;
          id: string;
          ip_hash: string | null;
          notice_version: string;
          organization_id: string | null;
          purpose: string;
          subject_email: string | null;
          subject_kind: string;
          subject_phone: string | null;
          subject_ref: string | null;
          user_agent: string | null;
          user_id: string | null;
          withdrawn_at: string | null;
        };
        Insert: {
          collection_point: string;
          created_at?: string;
          granted: boolean;
          id?: string;
          ip_hash?: string | null;
          notice_version: string;
          organization_id?: string | null;
          purpose: string;
          subject_email?: string | null;
          subject_kind: string;
          subject_phone?: string | null;
          subject_ref?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
          withdrawn_at?: string | null;
        };
        Update: {
          collection_point?: string;
          created_at?: string;
          granted?: boolean;
          id?: string;
          ip_hash?: string | null;
          notice_version?: string;
          organization_id?: string | null;
          purpose?: string;
          subject_email?: string | null;
          subject_kind?: string;
          subject_phone?: string | null;
          subject_ref?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "consent_records_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      coupon_codes: {
        Row: {
          code: string;
          created_at: string;
          discount_type: string;
          discount_value: number;
          expires_at: string | null;
          id: string;
          max_redemptions: number | null;
          redemptions_count: number;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          discount_type: string;
          discount_value: number;
          expires_at?: string | null;
          id?: string;
          max_redemptions?: number | null;
          redemptions_count?: number;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          discount_type?: string;
          discount_value?: number;
          expires_at?: string | null;
          id?: string;
          max_redemptions?: number | null;
          redemptions_count?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      coupon_redemptions: {
        Row: {
          billing: string;
          coupon_id: string;
          created_at: string;
          final_price: number;
          free_months_awarded: number;
          id: string;
          order_id: string | null;
          org_id: string;
          original_price: number;
          plan: string;
          user_id: string;
        };
        Insert: {
          billing: string;
          coupon_id: string;
          created_at?: string;
          final_price: number;
          free_months_awarded?: number;
          id?: string;
          order_id?: string | null;
          org_id: string;
          original_price: number;
          plan: string;
          user_id: string;
        };
        Update: {
          billing?: string;
          coupon_id?: string;
          created_at?: string;
          final_price?: number;
          free_months_awarded?: number;
          id?: string;
          order_id?: string | null;
          org_id?: string;
          original_price?: number;
          plan?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_redemptions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          applicable_plans: string[];
          billing_scope: string;
          campaign_name: string;
          code: string;
          created_at: string;
          created_by: string | null;
          current_claims: number;
          discount_type: string;
          discount_value: number;
          end_date: string | null;
          free_months: number | null;
          id: string;
          influencer_name: string | null;
          is_active: boolean;
          max_claims: number | null;
          start_date: string | null;
          total_revenue_generated: number;
          updated_at: string;
        };
        Insert: {
          applicable_plans?: string[];
          billing_scope?: string;
          campaign_name: string;
          code: string;
          created_at?: string;
          created_by?: string | null;
          current_claims?: number;
          discount_type: string;
          discount_value?: number;
          end_date?: string | null;
          free_months?: number | null;
          id?: string;
          influencer_name?: string | null;
          is_active?: boolean;
          max_claims?: number | null;
          start_date?: string | null;
          total_revenue_generated?: number;
          updated_at?: string;
        };
        Update: {
          applicable_plans?: string[];
          billing_scope?: string;
          campaign_name?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          current_claims?: number;
          discount_type?: string;
          discount_value?: number;
          end_date?: string | null;
          free_months?: number | null;
          id?: string;
          influencer_name?: string | null;
          is_active?: boolean;
          max_claims?: number | null;
          start_date?: string | null;
          total_revenue_generated?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      crm_leads: {
        Row: {
          budget_amount: number | null;
          city: string | null;
          client_id: string | null;
          client_user_id: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          couple_name: string;
          created_at: string;
          currency: string;
          event_id: string | null;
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
          client_id?: string | null;
          client_user_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          couple_name: string;
          created_at?: string;
          currency?: string;
          event_id?: string | null;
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
          client_id?: string | null;
          client_user_id?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          couple_name?: string;
          created_at?: string;
          currency?: string;
          event_id?: string | null;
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
            foreignKeyName: "crm_leads_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_leads_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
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
      crm_packages: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          items: Json;
          name: string;
          organization_id: string;
          price: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          items?: Json;
          name: string;
          organization_id: string;
          price?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          items?: Json;
          name?: string;
          organization_id?: string;
          price?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_packages_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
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
      crm_proposal_comments: {
        Row: {
          author_role: string;
          content: string;
          created_at: string;
          id: string;
          proposal_id: string;
        };
        Insert: {
          author_role: string;
          content: string;
          created_at?: string;
          id?: string;
          proposal_id: string;
        };
        Update: {
          author_role?: string;
          content?: string;
          created_at?: string;
          id?: string;
          proposal_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_proposal_comments_proposal_id_fkey";
            columns: ["proposal_id"];
            isOneToOne: false;
            referencedRelation: "crm_proposals";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_proposals: {
        Row: {
          client_email: string;
          client_name: string;
          client_phone: string | null;
          company_address: string | null;
          company_gstin: string | null;
          company_name: string | null;
          created_at: string;
          gst_amount: number;
          gst_enabled: boolean;
          gst_rate: number;
          id: string;
          is_current: boolean;
          items: Json;
          lead_id: string;
          milestones: Json;
          notes: string | null;
          organization_id: string;
          parent_id: string | null;
          pdf_generated_at: string | null;
          pdf_object_key: string | null;
          public_token: string;
          quote_number: string | null;
          signature_name: string | null;
          signed_at: string | null;
          status: string;
          subtotal: number;
          terms_conditions: string | null;
          title: string;
          total_amount: number;
          updated_at: string;
          valid_until: string | null;
          version: number;
        };
        Insert: {
          client_email: string;
          client_name: string;
          client_phone?: string | null;
          company_address?: string | null;
          company_gstin?: string | null;
          company_name?: string | null;
          created_at?: string;
          gst_amount?: number;
          gst_enabled?: boolean;
          gst_rate?: number;
          id?: string;
          is_current?: boolean;
          items?: Json;
          lead_id: string;
          milestones?: Json;
          notes?: string | null;
          organization_id: string;
          parent_id?: string | null;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
          public_token?: string;
          quote_number?: string | null;
          signature_name?: string | null;
          signed_at?: string | null;
          status?: string;
          subtotal?: number;
          terms_conditions?: string | null;
          title?: string;
          total_amount?: number;
          updated_at?: string;
          valid_until?: string | null;
          version?: number;
        };
        Update: {
          client_email?: string;
          client_name?: string;
          client_phone?: string | null;
          company_address?: string | null;
          company_gstin?: string | null;
          company_name?: string | null;
          created_at?: string;
          gst_amount?: number;
          gst_enabled?: boolean;
          gst_rate?: number;
          id?: string;
          is_current?: boolean;
          items?: Json;
          lead_id?: string;
          milestones?: Json;
          notes?: string | null;
          organization_id?: string;
          parent_id?: string | null;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
          public_token?: string;
          quote_number?: string | null;
          signature_name?: string | null;
          signed_at?: string | null;
          status?: string;
          subtotal?: number;
          terms_conditions?: string | null;
          title?: string;
          total_amount?: number;
          updated_at?: string;
          valid_until?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "crm_proposals_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "crm_leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_proposals_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_proposals_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "crm_proposals";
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
      data_rights_requests: {
        Row: {
          created_at: string;
          details: string | null;
          due_at: string;
          email: string;
          full_name: string;
          id: string;
          organization_id: string | null;
          phone: string | null;
          relates_to: string | null;
          request_type: string;
          resolution_notes: string | null;
          resolved_at: string | null;
          status: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          due_at?: string;
          email: string;
          full_name: string;
          id?: string;
          organization_id?: string | null;
          phone?: string | null;
          relates_to?: string | null;
          request_type: string;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          due_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          organization_id?: string | null;
          phone?: string | null;
          relates_to?: string | null;
          request_type?: string;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "data_rights_requests_organization_id_fkey";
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
      events: {
        Row: {
          budget_amount: number | null;
          client_id: string | null;
          created_at: string;
          currency: string;
          event_date: string | null;
          event_type: Database["public"]["Enums"]["event_type_enum"];
          id: string;
          organization_id: string;
          status: string;
          title: string;
          updated_at: string;
          venue_address: string | null;
        };
        Insert: {
          budget_amount?: number | null;
          client_id?: string | null;
          created_at?: string;
          currency?: string;
          event_date?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          organization_id: string;
          status?: string;
          title: string;
          updated_at?: string;
          venue_address?: string | null;
        };
        Update: {
          budget_amount?: number | null;
          client_id?: string | null;
          created_at?: string;
          currency?: string;
          event_date?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          organization_id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          venue_address?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "events_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_flags: {
        Row: {
          applies_to_plans: string[];
          created_at: string;
          description: string | null;
          flag_name: string;
          id: string;
          is_enabled: boolean;
          updated_at: string;
        };
        Insert: {
          applies_to_plans?: string[];
          created_at?: string;
          description?: string | null;
          flag_name: string;
          id?: string;
          is_enabled?: boolean;
          updated_at?: string;
        };
        Update: {
          applies_to_plans?: string[];
          created_at?: string;
          description?: string | null;
          flag_name?: string;
          id?: string;
          is_enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      gallery_albums: {
        Row: {
          ai_indexed_photos_count: number | null;
          ai_indexing_status: string | null;
          ai_last_scanned_at: string | null;
          ai_total_faces_count: number | null;
          cover_tint: string;
          created_at: string;
          event_id: string | null;
          id: string;
          name: string;
          organization_id: string | null;
          owner_id: string;
          project_id: string | null;
          updated_at: string;
        };
        Insert: {
          ai_indexed_photos_count?: number | null;
          ai_indexing_status?: string | null;
          ai_last_scanned_at?: string | null;
          ai_total_faces_count?: number | null;
          cover_tint?: string;
          created_at?: string;
          event_id?: string | null;
          id?: string;
          name: string;
          organization_id?: string | null;
          owner_id: string;
          project_id?: string | null;
          updated_at?: string;
        };
        Update: {
          ai_indexed_photos_count?: number | null;
          ai_indexing_status?: string | null;
          ai_last_scanned_at?: string | null;
          ai_total_faces_count?: number | null;
          cover_tint?: string;
          created_at?: string;
          event_id?: string | null;
          id?: string;
          name?: string;
          organization_id?: string | null;
          owner_id?: string;
          project_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gallery_albums_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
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
      gallery_face_embeddings: {
        Row: {
          album_id: string;
          asset_id: string;
          bounding_box: Json;
          confidence: number;
          created_at: string;
          embedding: string;
          id: string;
          organization_id: string;
        };
        Insert: {
          album_id: string;
          asset_id: string;
          bounding_box: Json;
          confidence?: number;
          created_at?: string;
          embedding: string;
          id?: string;
          organization_id: string;
        };
        Update: {
          album_id?: string;
          asset_id?: string;
          bounding_box?: Json;
          confidence?: number;
          created_at?: string;
          embedding?: string;
          id?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gallery_face_embeddings_album_id_fkey";
            columns: ["album_id"];
            isOneToOne: false;
            referencedRelation: "gallery_albums";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_face_embeddings_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "storage_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_face_embeddings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      gallery_face_index_jobs: {
        Row: {
          album_id: string;
          asset_id: string;
          attempts: number;
          created_at: string;
          error: string | null;
          faces_count: number;
          id: string;
          organization_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          album_id: string;
          asset_id: string;
          attempts?: number;
          created_at?: string;
          error?: string | null;
          faces_count?: number;
          id?: string;
          organization_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          album_id?: string;
          asset_id?: string;
          attempts?: number;
          created_at?: string;
          error?: string | null;
          faces_count?: number;
          id?: string;
          organization_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gallery_face_index_jobs_album_id_fkey";
            columns: ["album_id"];
            isOneToOne: false;
            referencedRelation: "gallery_albums";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_face_index_jobs_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "storage_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_face_index_jobs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      gallery_face_scans_log: {
        Row: {
          album_id: string;
          created_at: string;
          id: string;
          ip_hash: string | null;
          matched_photos_count: number;
          organization_id: string;
          search_duration_ms: number;
        };
        Insert: {
          album_id: string;
          created_at?: string;
          id?: string;
          ip_hash?: string | null;
          matched_photos_count?: number;
          organization_id: string;
          search_duration_ms?: number;
        };
        Update: {
          album_id?: string;
          created_at?: string;
          id?: string;
          ip_hash?: string | null;
          matched_photos_count?: number;
          organization_id?: string;
          search_duration_ms?: number;
        };
        Relationships: [
          {
            foreignKeyName: "gallery_face_scans_log_album_id_fkey";
            columns: ["album_id"];
            isOneToOne: false;
            referencedRelation: "gallery_albums";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gallery_face_scans_log_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      impersonation_logs: {
        Row: {
          ended_at: string | null;
          id: string;
          impersonator_id: string;
          ip_address: string | null;
          reason: string;
          started_at: string;
          target_user_id: string;
          user_agent: string | null;
        };
        Insert: {
          ended_at?: string | null;
          id?: string;
          impersonator_id: string;
          ip_address?: string | null;
          reason: string;
          started_at?: string;
          target_user_id: string;
          user_agent?: string | null;
        };
        Update: {
          ended_at?: string | null;
          id?: string;
          impersonator_id?: string;
          ip_address?: string | null;
          reason?: string;
          started_at?: string;
          target_user_id?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      influencer_coupon_redemptions: {
        Row: {
          billing: string | null;
          coupon_id: string;
          created_at: string;
          discount_amount: number;
          id: string;
          months_granted: number;
          plan: string | null;
          plan_amount_charged: number;
          redeemer_org_id: string | null;
          redeemer_user_id: string;
        };
        Insert: {
          billing?: string | null;
          coupon_id: string;
          created_at?: string;
          discount_amount?: number;
          id?: string;
          months_granted?: number;
          plan?: string | null;
          plan_amount_charged?: number;
          redeemer_org_id?: string | null;
          redeemer_user_id: string;
        };
        Update: {
          billing?: string | null;
          coupon_id?: string;
          created_at?: string;
          discount_amount?: number;
          id?: string;
          months_granted?: number;
          plan?: string | null;
          plan_amount_charged?: number;
          redeemer_org_id?: string | null;
          redeemer_user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "influencer_coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "influencer_coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "influencer_coupon_redemptions_redeemer_org_id_fkey";
            columns: ["redeemer_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      influencer_coupons: {
        Row: {
          clicks_count: number;
          code: string;
          created_at: string;
          created_by: string | null;
          current_redemptions: number;
          discount_percent: number;
          ends_at: string | null;
          fixed_price_inr: number | null;
          id: string;
          influencer_handle: string | null;
          is_active: boolean;
          label: string;
          max_redemptions: number | null;
          notes: string | null;
          reward_months: number;
          reward_type: string;
          starts_at: string | null;
          updated_at: string;
        };
        Insert: {
          clicks_count?: number;
          code: string;
          created_at?: string;
          created_by?: string | null;
          current_redemptions?: number;
          discount_percent?: number;
          ends_at?: string | null;
          fixed_price_inr?: number | null;
          id?: string;
          influencer_handle?: string | null;
          is_active?: boolean;
          label: string;
          max_redemptions?: number | null;
          notes?: string | null;
          reward_months?: number;
          reward_type: string;
          starts_at?: string | null;
          updated_at?: string;
        };
        Update: {
          clicks_count?: number;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          current_redemptions?: number;
          discount_percent?: number;
          ends_at?: string | null;
          fixed_price_inr?: number | null;
          id?: string;
          influencer_handle?: string | null;
          is_active?: boolean;
          label?: string;
          max_redemptions?: number | null;
          notes?: string | null;
          reward_months?: number;
          reward_type?: string;
          starts_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      invitation_accounts: {
        Row: {
          bride_name: string;
          builder_document: Json | null;
          created_at: string;
          event_date: string;
          groom_name: string;
          id: string;
          initial_password: string | null;
          organization_id: string | null;
          password_changed_by_client: boolean | null;
          payment_status: string;
          public_slug: string | null;
          published_at: string | null;
          selected_plan: string | null;
          slug: string;
          slug_reserved_at: string | null;
          slug_status: string | null;
          status: string;
          story: string | null;
          template_id: string | null;
          updated_at: string;
          user_id: string;
          venue_address: string | null;
          website_name: string | null;
        };
        Insert: {
          bride_name: string;
          builder_document?: Json | null;
          created_at?: string;
          event_date: string;
          groom_name: string;
          id?: string;
          initial_password?: string | null;
          organization_id?: string | null;
          password_changed_by_client?: boolean | null;
          payment_status?: string;
          public_slug?: string | null;
          published_at?: string | null;
          selected_plan?: string | null;
          slug: string;
          slug_reserved_at?: string | null;
          slug_status?: string | null;
          status?: string;
          story?: string | null;
          template_id?: string | null;
          updated_at?: string;
          user_id: string;
          venue_address?: string | null;
          website_name?: string | null;
        };
        Update: {
          bride_name?: string;
          builder_document?: Json | null;
          created_at?: string;
          event_date?: string;
          groom_name?: string;
          id?: string;
          initial_password?: string | null;
          organization_id?: string | null;
          password_changed_by_client?: boolean | null;
          payment_status?: string;
          public_slug?: string | null;
          published_at?: string | null;
          selected_plan?: string | null;
          slug?: string;
          slug_reserved_at?: string | null;
          slug_status?: string | null;
          status?: string;
          story?: string | null;
          template_id?: string | null;
          updated_at?: string;
          user_id?: string;
          venue_address?: string | null;
          website_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invitation_accounts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      invitation_orders: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          invitation_account_id: string;
          organization_id: string | null;
          paid_at: string | null;
          payment_status: string;
          plan: string;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
        };
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          invitation_account_id: string;
          organization_id?: string | null;
          paid_at?: string | null;
          payment_status?: string;
          plan: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          invitation_account_id?: string;
          organization_id?: string | null;
          paid_at?: string | null;
          payment_status?: string;
          plan?: string;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invitation_orders_invitation_account_id_fkey";
            columns: ["invitation_account_id"];
            isOneToOne: false;
            referencedRelation: "invitation_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitation_orders_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount: number;
          client_id: string | null;
          client_name: string;
          created_at: string;
          currency: string;
          due_date: string | null;
          event_id: string | null;
          id: string;
          issued_at: string;
          lead_id: string | null;
          metadata: Json;
          notes: string | null;
          number: string;
          organization_id: string | null;
          owner_id: string;
          paid_at: string | null;
          pdf_generated_at: string | null;
          pdf_object_key: string | null;
          project_id: string | null;
          status: string;
          tax_amount: number;
          updated_at: string;
        };
        Insert: {
          amount?: number;
          client_id?: string | null;
          client_name: string;
          created_at?: string;
          currency?: string;
          due_date?: string | null;
          event_id?: string | null;
          id?: string;
          issued_at?: string;
          lead_id?: string | null;
          metadata?: Json;
          notes?: string | null;
          number: string;
          organization_id?: string | null;
          owner_id: string;
          paid_at?: string | null;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
          project_id?: string | null;
          status?: string;
          tax_amount?: number;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          client_id?: string | null;
          client_name?: string;
          created_at?: string;
          currency?: string;
          due_date?: string | null;
          event_id?: string | null;
          id?: string;
          issued_at?: string;
          lead_id?: string | null;
          metadata?: Json;
          notes?: string | null;
          number?: string;
          organization_id?: string | null;
          owner_id?: string;
          paid_at?: string | null;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
          project_id?: string | null;
          status?: string;
          tax_amount?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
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
          {
            foreignKeyName: "invoices_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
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
      manual_module_overrides: {
        Row: {
          id: string;
          is_forced: boolean;
          locked: boolean;
          module_code: string;
          reason: string;
          state: string;
          target_id: string;
          target_type: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          is_forced?: boolean;
          locked?: boolean;
          module_code: string;
          reason: string;
          state: string;
          target_id: string;
          target_type?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          is_forced?: boolean;
          locked?: boolean;
          module_code?: string;
          reason?: string;
          state?: string;
          target_id?: string;
          target_type?: string;
          updated_at?: string;
          updated_by?: string | null;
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
      module_audit_events: {
        Row: {
          admin_id: string | null;
          created_at: string;
          id: string;
          ip_address: string | null;
          module_code: string;
          new_state: string;
          old_state: string | null;
          reason: string;
          target_id: string | null;
          user_agent: string | null;
        };
        Insert: {
          admin_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          module_code: string;
          new_state: string;
          old_state?: string | null;
          reason: string;
          target_id?: string | null;
          user_agent?: string | null;
        };
        Update: {
          admin_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          module_code?: string;
          new_state?: string;
          old_state?: string | null;
          reason?: string;
          target_id?: string | null;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          message: string;
          read: boolean;
          title: string;
          type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          message: string;
          read?: boolean;
          title: string;
          type?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: string;
          read?: boolean;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      org_invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          email: string;
          id: string;
          invited_by: string;
          organization_id: string;
          role: Database["public"]["Enums"]["org_role_enum"];
          token: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          invited_by: string;
          organization_id: string;
          role?: Database["public"]["Enums"]["org_role_enum"];
          token: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          invited_by?: string;
          organization_id?: string;
          role?: Database["public"]["Enums"]["org_role_enum"];
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_invitations_organization_id_fkey";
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
          business_type: string;
          company_type: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          logo_url: string | null;
          name: string;
          plan: string;
          settings: Json;
          slug: string;
          status: string;
          storage_config: Json;
          storage_provider: string;
          trial_ends_at: string | null;
          updated_at: string;
        };
        Insert: {
          business_type?: string;
          company_type?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          logo_url?: string | null;
          name: string;
          plan?: string;
          settings?: Json;
          slug: string;
          status?: string;
          storage_config?: Json;
          storage_provider?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          business_type?: string;
          company_type?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          logo_url?: string | null;
          name?: string;
          plan?: string;
          settings?: Json;
          slug?: string;
          status?: string;
          storage_config?: Json;
          storage_provider?: string;
          trial_ends_at?: string | null;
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
      permissions: {
        Row: {
          category: string;
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
        };
        Insert: {
          category?: string;
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          category?: string;
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      plan_module_defaults: {
        Row: {
          created_at: string;
          id: string;
          module_code: string;
          plan: string;
          state: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          module_code: string;
          plan: string;
          state?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          module_code?: string;
          plan?: string;
          state?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          active: boolean;
          badge_color: string | null;
          code: string;
          created_at: string;
          features: Json;
          headline: string | null;
          id: string;
          max_clients: number;
          max_events: number;
          max_storage_mb: number;
          max_team_members: number;
          name: string;
          offer_badge: string | null;
          offer_price_monthly: number | null;
          offer_price_yearly: number | null;
          price_monthly: number;
          price_yearly: number | null;
          storage_included_gb: number | null;
        };
        Insert: {
          active?: boolean;
          badge_color?: string | null;
          code: string;
          created_at?: string;
          features?: Json;
          headline?: string | null;
          id?: string;
          max_clients?: number;
          max_events?: number;
          max_storage_mb?: number;
          max_team_members?: number;
          name: string;
          offer_badge?: string | null;
          offer_price_monthly?: number | null;
          offer_price_yearly?: number | null;
          price_monthly?: number;
          price_yearly?: number | null;
          storage_included_gb?: number | null;
        };
        Update: {
          active?: boolean;
          badge_color?: string | null;
          code?: string;
          created_at?: string;
          features?: Json;
          headline?: string | null;
          id?: string;
          max_clients?: number;
          max_events?: number;
          max_storage_mb?: number;
          max_team_members?: number;
          name?: string;
          offer_badge?: string | null;
          offer_price_monthly?: number | null;
          offer_price_yearly?: number | null;
          price_monthly?: number;
          price_yearly?: number | null;
          storage_included_gb?: number | null;
        };
        Relationships: [];
      };
      portfolio_sites: {
        Row: {
          about_md: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          created_at: string;
          custom_domain: string | null;
          custom_domain_verified: boolean;
          custom_domain_verify_token: string | null;
          display_name: string | null;
          id: string;
          is_published: boolean;
          organization_id: string;
          sections: Json;
          slug: string | null;
          socials: Json;
          tagline: string | null;
          theme: Json;
          updated_at: string;
        };
        Insert: {
          about_md?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          custom_domain?: string | null;
          custom_domain_verified?: boolean;
          custom_domain_verify_token?: string | null;
          display_name?: string | null;
          id?: string;
          is_published?: boolean;
          organization_id: string;
          sections?: Json;
          slug?: string | null;
          socials?: Json;
          tagline?: string | null;
          theme?: Json;
          updated_at?: string;
        };
        Update: {
          about_md?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          custom_domain?: string | null;
          custom_domain_verified?: boolean;
          custom_domain_verify_token?: string | null;
          display_name?: string | null;
          id?: string;
          is_published?: boolean;
          organization_id?: string;
          sections?: Json;
          slug?: string | null;
          socials?: Json;
          tagline?: string | null;
          theme?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portfolio_sites_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pricing_cms: {
        Row: {
          data: Json;
          id: string;
          key: string;
          updated_at: string;
        };
        Insert: {
          data?: Json;
          id?: string;
          key: string;
          updated_at?: string;
        };
        Update: {
          data?: Json;
          id?: string;
          key?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pricing_offers: {
        Row: {
          active: boolean;
          badge_label: string;
          banner_text: string;
          code: string;
          countdown_end_at: string | null;
          created_at: string;
          discount_percent: number;
          id: string;
        };
        Insert: {
          active?: boolean;
          badge_label?: string;
          banner_text: string;
          code: string;
          countdown_end_at?: string | null;
          created_at?: string;
          discount_percent?: number;
          id?: string;
        };
        Update: {
          active?: boolean;
          badge_label?: string;
          banner_text?: string;
          code?: string;
          countdown_end_at?: string | null;
          created_at?: string;
          discount_percent?: number;
          id?: string;
        };
        Relationships: [];
      };
      pricing_rules: {
        Row: {
          billing_period: string;
          country: string;
          created_at: string;
          currency: string;
          id: string;
          plan_code: string;
          price: number;
          updated_at: string;
        };
        Insert: {
          billing_period: string;
          country?: string;
          created_at?: string;
          currency?: string;
          id?: string;
          plan_code: string;
          price: number;
          updated_at?: string;
        };
        Update: {
          billing_period?: string;
          country?: string;
          created_at?: string;
          currency?: string;
          id?: string;
          plan_code?: string;
          price?: number;
          updated_at?: string;
        };
        Relationships: [];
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
      project_team_members: {
        Row: {
          created_at: string;
          id: string;
          member_id: string;
          project_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          member_id: string;
          project_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string;
          project_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_team_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "team_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_team_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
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
          event_id: string | null;
          event_type: Database["public"]["Enums"]["event_type_enum"];
          id: string;
          lead_id: string | null;
          name: string;
          notes: string | null;
          organization_id: string | null;
          owner_id: string;
          pdf_generated_at: string | null;
          pdf_object_key: string | null;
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
          event_id?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          lead_id?: string | null;
          name: string;
          notes?: string | null;
          organization_id?: string | null;
          owner_id: string;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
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
          event_id?: string | null;
          event_type?: Database["public"]["Enums"]["event_type_enum"];
          id?: string;
          lead_id?: string | null;
          name?: string;
          notes?: string | null;
          organization_id?: string | null;
          owner_id?: string;
          pdf_generated_at?: string | null;
          pdf_object_key?: string | null;
          progress?: number;
          status?: string;
          team_size?: number;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "crm_leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      promotions: {
        Row: {
          allow_price_lock: boolean;
          annual_discount: number | null;
          applies_to: string[];
          campaign_name: string;
          created_at: string;
          current_claims: number | null;
          custom_price: Json | null;
          discount_type: string;
          discount_value: number;
          end_date: string | null;
          founder_limit: number | null;
          id: string;
          price_lock_months: number | null;
          pricing_scope: string[];
          priority: number;
          show_badge: boolean;
          show_banner: boolean;
          show_countdown: boolean;
          slug: string;
          start_date: string | null;
          status: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          allow_price_lock?: boolean;
          annual_discount?: number | null;
          applies_to: string[];
          campaign_name: string;
          created_at?: string;
          current_claims?: number | null;
          custom_price?: Json | null;
          discount_type: string;
          discount_value?: number;
          end_date?: string | null;
          founder_limit?: number | null;
          id?: string;
          price_lock_months?: number | null;
          pricing_scope: string[];
          priority?: number;
          show_badge?: boolean;
          show_banner?: boolean;
          show_countdown?: boolean;
          slug: string;
          start_date?: string | null;
          status?: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          allow_price_lock?: boolean;
          annual_discount?: number | null;
          applies_to?: string[];
          campaign_name?: string;
          created_at?: string;
          current_claims?: number | null;
          custom_price?: Json | null;
          discount_type?: string;
          discount_value?: number;
          end_date?: string | null;
          founder_limit?: number | null;
          id?: string;
          price_lock_months?: number | null;
          pricing_scope?: string[];
          priority?: number;
          show_badge?: boolean;
          show_banner?: boolean;
          show_countdown?: boolean;
          slug?: string;
          start_date?: string | null;
          status?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      purchases: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          granted_by: string | null;
          id: string;
          invoice_id: string | null;
          item_type: string;
          payment_method: string;
          reason: string;
          reference_number: string;
          status: string;
          studio_id: string | null;
          user_id: string | null;
        };
        Insert: {
          amount?: number;
          created_at?: string;
          currency?: string;
          granted_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          item_type: string;
          payment_method: string;
          reason: string;
          reference_number: string;
          status?: string;
          studio_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          granted_by?: string | null;
          id?: string;
          invoice_id?: string | null;
          item_type?: string;
          payment_method?: string;
          reason?: string;
          reference_number?: string;
          status?: string;
          studio_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchases_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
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
      referral_codes: {
        Row: {
          clicks_count: number;
          code: string;
          conversions_count: number;
          created_at: string;
          id: string;
          is_active: boolean;
          org_id: string;
          signups_count: number;
          total_months_earned: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          clicks_count?: number;
          code: string;
          conversions_count?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          org_id: string;
          signups_count?: number;
          total_months_earned?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          clicks_count?: number;
          code?: string;
          conversions_count?: number;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          org_id?: string;
          signups_count?: number;
          total_months_earned?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referral_codes_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      referral_rewards_log: {
        Row: {
          created_at: string;
          id: string;
          months_added: number;
          new_renews_at: string;
          old_renews_at: string;
          plan_at_reward: string;
          recipient_org_id: string;
          recipient_role: string;
          recipient_user_id: string;
          referral_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          months_added: number;
          new_renews_at: string;
          old_renews_at: string;
          plan_at_reward: string;
          recipient_org_id: string;
          recipient_role: string;
          recipient_user_id: string;
          referral_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          months_added?: number;
          new_renews_at?: string;
          old_renews_at?: string;
          plan_at_reward?: string;
          recipient_org_id?: string;
          recipient_role?: string;
          recipient_user_id?: string;
          referral_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "referral_rewards_log_recipient_org_id_fkey";
            columns: ["recipient_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_rewards_log_referral_id_fkey";
            columns: ["referral_id"];
            isOneToOne: false;
            referencedRelation: "referrals";
            referencedColumns: ["id"];
          },
        ];
      };
      referrals: {
        Row: {
          converted_at: string | null;
          created_at: string;
          id: string;
          referee_billing: string | null;
          referee_org_id: string | null;
          referee_paid_amount: number | null;
          referee_plan: string | null;
          referee_user_id: string;
          referral_code_id: string;
          referrer_org_id: string | null;
          referrer_user_id: string;
          reward_months_referee: number | null;
          reward_months_referrer: number | null;
          reward_notes: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          converted_at?: string | null;
          created_at?: string;
          id?: string;
          referee_billing?: string | null;
          referee_org_id?: string | null;
          referee_paid_amount?: number | null;
          referee_plan?: string | null;
          referee_user_id: string;
          referral_code_id: string;
          referrer_org_id?: string | null;
          referrer_user_id: string;
          reward_months_referee?: number | null;
          reward_months_referrer?: number | null;
          reward_notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          converted_at?: string | null;
          created_at?: string;
          id?: string;
          referee_billing?: string | null;
          referee_org_id?: string | null;
          referee_paid_amount?: number | null;
          referee_plan?: string | null;
          referee_user_id?: string;
          referral_code_id?: string;
          referrer_org_id?: string | null;
          referrer_user_id?: string;
          reward_months_referee?: number | null;
          reward_months_referrer?: number | null;
          reward_notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referrals_referee_org_id_fkey";
            columns: ["referee_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referrals_referral_code_id_fkey";
            columns: ["referral_code_id"];
            isOneToOne: false;
            referencedRelation: "referral_codes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referrals_referrer_org_id_fkey";
            columns: ["referrer_org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      role_module_overrides: {
        Row: {
          id: string;
          module_code: string;
          role: string;
          state: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          module_code: string;
          role: string;
          state: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          module_code?: string;
          role?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          created_at: string;
          id: string;
          permission_id: string;
          role_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          permission_id: string;
          role_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          permission_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey";
            columns: ["permission_id"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          is_system: boolean;
          name: string;
          organization_id: string | null;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          name: string;
          organization_id?: string | null;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          name?: string;
          organization_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "roles_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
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
          face_index_status: string;
          face_indexed_at: string | null;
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
          face_index_status?: string;
          face_indexed_at?: string | null;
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
          face_index_status?: string;
          face_indexed_at?: string | null;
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
      storage_plans: {
        Row: {
          created_at: string;
          id: string;
          price_monthly: number;
          size_gb: number;
          tier_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          price_monthly: number;
          size_gb: number;
          tier_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          price_monthly?: number;
          size_gb?: number;
          tier_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      storage_pricing_packs: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          id: string;
          name: string;
          price_monthly: number;
          price_yearly: number;
          size_gb: number;
        };
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          price_monthly: number;
          price_yearly: number;
          size_gb: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          price_monthly?: number;
          price_yearly?: number;
          size_gb?: number;
        };
        Relationships: [];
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
      studio_module_overrides: {
        Row: {
          id: string;
          module_code: string;
          state: string;
          studio_id: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          module_code: string;
          state: string;
          studio_id: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          module_code?: string;
          state?: string;
          studio_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "studio_module_overrides_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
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
          storage_expires_at: string | null;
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
          storage_expires_at?: string | null;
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
          storage_expires_at?: string | null;
          storage_gb?: number;
          updated_at?: string;
          users_count?: number;
        };
        Relationships: [];
      };
      subscription_history: {
        Row: {
          action: string;
          created_at: string;
          id: string;
          new_plan: string;
          performed_by: string | null;
          previous_plan: string | null;
          reason: string;
          studio_id: string | null;
          user_id: string | null;
        };
        Insert: {
          action: string;
          created_at?: string;
          id?: string;
          new_plan: string;
          performed_by?: string | null;
          previous_plan?: string | null;
          reason: string;
          studio_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: string;
          new_plan?: string;
          performed_by?: string | null;
          previous_plan?: string | null;
          reason?: string;
          studio_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_history_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_limits: {
        Row: {
          created_at: string;
          id: string;
          max_api_requests: number;
          max_automation_runs: number;
          max_clients: number;
          max_events: number;
          max_invitations: number;
          max_organizations: number;
          max_storage_mb: number;
          max_team_members: number;
          plan_code: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          max_api_requests?: number;
          max_automation_runs?: number;
          max_clients?: number;
          max_events?: number;
          max_invitations?: number;
          max_organizations?: number;
          max_storage_mb?: number;
          max_team_members?: number;
          plan_code: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          max_api_requests?: number;
          max_automation_runs?: number;
          max_clients?: number;
          max_events?: number;
          max_invitations?: number;
          max_organizations?: number;
          max_storage_mb?: number;
          max_team_members?: number;
          plan_code?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          amount: number;
          created_at: string;
          discount: number | null;
          final_price: number | null;
          founder_status: boolean | null;
          id: string;
          original_price: number | null;
          plan: string;
          price_lock_expiry: string | null;
          promotion_id: string | null;
          renews_at: string | null;
          status: string;
          studio_id: string | null;
          subscription_date: string | null;
          updated_at: string;
        };
        Insert: {
          amount?: number;
          created_at?: string;
          discount?: number | null;
          final_price?: number | null;
          founder_status?: boolean | null;
          id?: string;
          original_price?: number | null;
          plan: string;
          price_lock_expiry?: string | null;
          promotion_id?: string | null;
          renews_at?: string | null;
          status?: string;
          studio_id?: string | null;
          subscription_date?: string | null;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          discount?: number | null;
          final_price?: number | null;
          founder_status?: boolean | null;
          id?: string;
          original_price?: number | null;
          plan?: string;
          price_lock_expiry?: string | null;
          promotion_id?: string | null;
          renews_at?: string | null;
          status?: string;
          studio_id?: string | null;
          subscription_date?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "promotions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_studio_id_fkey";
            columns: ["studio_id"];
            isOneToOne: false;
            referencedRelation: "studios";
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
          check_in_at: string | null;
          check_out_at: string | null;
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
          check_in_at?: string | null;
          check_out_at?: string | null;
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
          check_in_at?: string | null;
          check_out_at?: string | null;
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
          access_role: string | null;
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
          user_id: string | null;
        };
        Insert: {
          access_role?: string | null;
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
          user_id?: string | null;
        };
        Update: {
          access_role?: string | null;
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
          user_id?: string | null;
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
      trusted_devices: {
        Row: {
          created_at: string;
          device_key: string;
          device_name: string | null;
          id: string;
          last_used_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          device_key: string;
          device_name?: string | null;
          id?: string;
          last_used_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          device_key?: string;
          device_name?: string | null;
          id?: string;
          last_used_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      usage_tracking: {
        Row: {
          api_requests: number;
          automation_runs: number;
          created_at: string;
          id: string;
          invitations_created: number;
          month: string;
          organization_id: string;
          updated_at: string;
        };
        Insert: {
          api_requests?: number;
          automation_runs?: number;
          created_at?: string;
          id?: string;
          invitations_created?: number;
          month: string;
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          api_requests?: number;
          automation_runs?: number;
          created_at?: string;
          id?: string;
          invitations_created?: number;
          month?: string;
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_module_overrides: {
        Row: {
          id: string;
          module_code: string;
          state: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          id?: string;
          module_code: string;
          state: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          id?: string;
          module_code?: string;
          state?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_module_permissions: {
        Row: {
          created_at: string;
          enabled: boolean;
          id: string;
          module_code: string;
          organization_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          enabled?: boolean;
          id?: string;
          module_code: string;
          organization_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          id?: string;
          module_code?: string;
          organization_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_module_permissions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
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
      user_sessions: {
        Row: {
          browser: string | null;
          created_at: string;
          device_name: string | null;
          id: string;
          ip_address: string | null;
          last_activity: string;
          location: string | null;
          os: string | null;
          revoked: boolean;
          session_id: string;
          user_id: string;
        };
        Insert: {
          browser?: string | null;
          created_at?: string;
          device_name?: string | null;
          id?: string;
          ip_address?: string | null;
          last_activity?: string;
          location?: string | null;
          os?: string | null;
          revoked?: boolean;
          session_id: string;
          user_id: string;
        };
        Update: {
          browser?: string | null;
          created_at?: string;
          device_name?: string | null;
          id?: string;
          ip_address?: string | null;
          last_activity?: string;
          location?: string | null;
          os?: string | null;
          revoked?: boolean;
          session_id?: string;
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
      waitlist_signups: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          source: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          source?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          source?: string | null;
        };
        Relationships: [];
      };
      wedding_guests: {
        Row: {
          created_at: string;
          email: string | null;
          food_preference: string | null;
          id: string;
          invitation_account_id: string;
          name: string;
          notes: string | null;
          rsvp_status: string;
          side: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          food_preference?: string | null;
          id?: string;
          invitation_account_id: string;
          name: string;
          notes?: string | null;
          rsvp_status?: string;
          side?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          food_preference?: string | null;
          id?: string;
          invitation_account_id?: string;
          name?: string;
          notes?: string | null;
          rsvp_status?: string;
          side?: string | null;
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
    };
    Functions: {
      acting_uid: { Args: never; Returns: string };
      bump_founder_claim: {
        Args: { promo_slug: string };
        Returns: {
          cap_reached: boolean;
          current_claims: number;
          founder_limit: number;
        }[];
      };
      bump_share_code_click: {
        Args: { p_code: string };
        Returns: {
          kind: string;
        }[];
      };
      claim_derivative_jobs: {
        Args: { _limit?: number };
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
      claim_face_index_jobs: {
        Args: { _limit?: number };
        Returns: {
          album_id: string;
          asset_id: string;
          attempts: number;
          created_at: string;
          error: string | null;
          faces_count: number;
          id: string;
          organization_id: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "gallery_face_index_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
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
      enqueue_face_index_job: {
        Args: { _asset: string };
        Returns: {
          album_id: string;
          asset_id: string;
          attempts: number;
          created_at: string;
          error: string | null;
          faces_count: number;
          id: string;
          organization_id: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "gallery_face_index_jobs";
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
      match_guest_album_faces: {
        Args: {
          p_album_id: string;
          p_match_limit?: number;
          p_match_threshold?: number;
          p_query_embedding: string;
        };
        Returns: {
          asset_id: string;
          bounding_box: Json;
          original_path: string;
          similarity: number;
        }[];
      };
      org_has_role: {
        Args: {
          _org: string;
          _roles: Database["public"]["Enums"]["org_role_enum"][];
          _user: string;
        };
        Returns: boolean;
      };
      process_referral_rewards: {
        Args: never;
        Returns: {
          rewarded: number;
          skipped_cap: number;
          skipped_not_paying: number;
        }[];
      };
      redeem_influencer_coupon: {
        Args: {
          p_amount: number;
          p_billing: string;
          p_code: string;
          p_org_id: string;
          p_plan: string;
          p_user_id: string;
        };
        Returns: {
          discount_percent: number;
          out_coupon_id: string;
          reason: string;
          redeemed: boolean;
          reward_months: number;
          reward_type: string;
        }[];
      };
      requeue_stalled_derivative_jobs: { Args: never; Returns: number };
      requeue_stalled_face_index_jobs: { Args: never; Returns: number };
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
      slugify: { Args: { value: string }; Returns: string };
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
  graphql_public: {
    Enums: {},
  },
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
