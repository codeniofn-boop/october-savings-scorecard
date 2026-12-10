export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      commitments: {
        Row: {
          active: boolean
          baseline_value: number
          category: string
          commitment_key: string
          confidence: string | null
          created_at: string
          currency: string
          description: string
          difficulty: string
          estimated_savings_cents: number
          goal_id: string
          id: string
          is_sample: boolean
          merchant: string | null
          metric: string
          started_month: string
          strategy: string | null
          target_value: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          baseline_value: number
          category: string
          commitment_key: string
          confidence?: string | null
          created_at?: string
          currency?: string
          description: string
          difficulty: string
          estimated_savings_cents: number
          goal_id: string
          id?: string
          is_sample?: boolean
          merchant?: string | null
          metric: string
          started_month: string
          strategy?: string | null
          target_value: number
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          baseline_value?: number
          category?: string
          commitment_key?: string
          confidence?: string | null
          created_at?: string
          currency?: string
          description?: string
          difficulty?: string
          estimated_savings_cents?: number
          goal_id?: string
          id?: string
          is_sample?: boolean
          merchant?: string | null
          metric?: string
          started_month?: string
          strategy?: string | null
          target_value?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commitments_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commitments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          created_at: string
          currency: string
          id: string
          income_override_cents: number | null
          name: string
          starting_savings_cents: number
          target_amount_cents: number
          target_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          income_override_cents?: number | null
          name: string
          starting_savings_cents?: number
          target_amount_cents: number
          target_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          income_override_cents?: number | null
          name?: string
          starting_savings_cents?: number
          target_amount_cents?: number
          target_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      imports: {
        Row: {
          created_at: string
          end_date: string
          id: string
          is_sample: boolean
          source_format: string
          start_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          is_sample?: boolean
          source_format: string
          start_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          is_sample?: boolean
          source_format?: string
          start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "imports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_rules: {
        Row: {
          category: string
          created_at: string
          id: string
          normalized_merchant: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          normalized_merchant: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          normalized_merchant?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_rules_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      money_profiles: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          habits: NonNullable<Json>
          home_area: string | null
          id: string
          rounded_location: Json | null
          second_area: string | null
          trips: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          created_at?: string
          habits?: NonNullable<Json>
          home_area?: string | null
          id?: string
          rounded_location?: Json | null
          second_area?: string | null
          trips?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          habits?: NonNullable<Json>
          home_area?: string | null
          id?: string
          rounded_location?: Json | null
          second_area?: string | null
          trips?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "money_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      quarterly_narratives: {
        Row: {
          created_at: string
          currency: string
          fallback_reason: string | null
          id: string
          input_data: NonNullable<Json>
          is_sample: boolean
          quarter_start: string
          report: NonNullable<Json>
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          fallback_reason?: string | null
          id?: string
          input_data: NonNullable<Json>
          is_sample?: boolean
          quarter_start: string
          report: NonNullable<Json>
          source: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          currency?: string
          fallback_reason?: string | null
          id?: string
          input_data?: NonNullable<Json>
          is_sample?: boolean
          quarter_start?: string
          report?: NonNullable<Json>
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quarterly_narratives_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      scorecards: {
        Row: {
          adjustment: string
          commitment_results: NonNullable<Json>
          created_at: string
          cumulative_savings_cents: number
          goal_id: string
          id: string
          is_sample: boolean
          month: string
          projected_date: string | null
          saved_cents: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment: string
          commitment_results?: NonNullable<Json>
          created_at?: string
          cumulative_savings_cents: number
          goal_id: string
          id?: string
          is_sample?: boolean
          month: string
          projected_date?: string | null
          saved_cents: number
          updated_at?: string
          user_id: string
        }
        Update: {
          adjustment?: string
          commitment_results?: NonNullable<Json>
          created_at?: string
          cumulative_savings_cents?: number
          goal_id?: string
          id?: string
          is_sample?: boolean
          month?: string
          projected_date?: string | null
          saved_cents?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scorecards_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scorecards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_reviews: {
        Row: {
          actual_price_cents: number | null
          created_at: string
          currency: string
          dismissed: boolean
          id: string
          quarter_start: string
          suggestion_key: string
          target_value: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actual_price_cents?: number | null
          created_at?: string
          currency: string
          dismissed?: boolean
          id?: string
          quarter_start: string
          suggestion_key: string
          target_value?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          actual_price_cents?: number | null
          created_at?: string
          currency?: string
          dismissed?: boolean
          id?: string
          quarter_start?: string
          suggestion_key?: string
          target_value?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount_cents: number
          category: string
          created_at: string
          currency: string
          description: string
          excluded: boolean
          fingerprint: string
          id: string
          is_sample: boolean
          merchant: string
          transaction_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category: string
          created_at?: string
          currency?: string
          description: string
          excluded?: boolean
          fingerprint: string
          id?: string
          is_sample?: boolean
          merchant: string
          transaction_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          category?: string
          created_at?: string
          currency?: string
          description?: string
          excluded?: boolean
          fingerprint?: string
          id?: string
          is_sample?: boolean
          merchant?: string
          transaction_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
