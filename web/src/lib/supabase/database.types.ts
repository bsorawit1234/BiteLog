export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      diary_days: {
        Row: {
          carbs_target_g: number;
          created_at: string;
          day: string;
          day_type: Database["public"]["Enums"]["day_type"];
          fat_target_g: number;
          kcal_target: number;
          owner_id: string;
          protein_target_g: number;
          reference_tdee_kcal: number;
          target_snapshot_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          carbs_target_g: number;
          created_at?: string;
          day: string;
          day_type: Database["public"]["Enums"]["day_type"];
          fat_target_g: number;
          kcal_target: number;
          owner_id: string;
          protein_target_g: number;
          reference_tdee_kcal: number;
          target_snapshot_at: string;
          updated_at?: string;
        };
        Update: {
          carbs_target_g?: number;
          created_at?: string;
          day?: string;
          day_type?: Database["public"]["Enums"]["day_type"];
          fat_target_g?: number;
          kcal_target?: number;
          owner_id?: string;
          protein_target_g?: number;
          reference_tdee_kcal?: number;
          target_snapshot_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      diary_entries: {
        Row: {
          basis_amount: number;
          basis_unit: Database["public"]["Enums"]["quantity_unit"];
          brand: string | null;
          carbs_g_per_basis: number;
          carbs_g_total: number;
          created_at: string;
          day: string;
          entry_kind: Database["public"]["Enums"]["entry_origin"];
          fat_g_per_basis: number;
          fat_g_total: number;
          food_id: string | null;
          grams_per_piece: number | null;
          grams_per_serving: number | null;
          id: string;
          kcal_per_basis: number;
          kcal_total: number;
          meal_category: Database["public"]["Enums"]["meal_category"];
          name: string;
          owner_id: string;
          protein_g_per_basis: number;
          protein_g_total: number;
          quantity_amount: number;
          quantity_unit: Database["public"]["Enums"]["quantity_unit"];
          source: string;
          updated_at: string;
          weight_state: Database["public"]["Enums"]["weight_state"] | null;
        };
        ComputedFields: never;
        Insert: {
          basis_amount: number;
          basis_unit: Database["public"]["Enums"]["quantity_unit"];
          brand?: string | null;
          carbs_g_per_basis: number;
          carbs_g_total: number;
          created_at?: string;
          day: string;
          entry_kind?: Database["public"]["Enums"]["entry_origin"];
          fat_g_per_basis: number;
          fat_g_total: number;
          food_id?: string | null;
          grams_per_piece?: number | null;
          grams_per_serving?: number | null;
          id?: string;
          kcal_per_basis: number;
          kcal_total: number;
          meal_category?: Database["public"]["Enums"]["meal_category"];
          name: string;
          owner_id: string;
          protein_g_per_basis: number;
          protein_g_total: number;
          quantity_amount: number;
          quantity_unit: Database["public"]["Enums"]["quantity_unit"];
          source: string;
          updated_at?: string;
          weight_state?: Database["public"]["Enums"]["weight_state"] | null;
        };
        Update: {
          basis_amount?: number;
          basis_unit?: Database["public"]["Enums"]["quantity_unit"];
          brand?: string | null;
          carbs_g_per_basis?: number;
          carbs_g_total?: number;
          created_at?: string;
          day?: string;
          entry_kind?: Database["public"]["Enums"]["entry_origin"];
          fat_g_per_basis?: number;
          fat_g_total?: number;
          food_id?: string | null;
          grams_per_piece?: number | null;
          grams_per_serving?: number | null;
          id?: string;
          kcal_per_basis?: number;
          kcal_total?: number;
          meal_category?: Database["public"]["Enums"]["meal_category"];
          name?: string;
          owner_id?: string;
          protein_g_per_basis?: number;
          protein_g_total?: number;
          quantity_amount?: number;
          quantity_unit?: Database["public"]["Enums"]["quantity_unit"];
          source?: string;
          updated_at?: string;
          weight_state?: Database["public"]["Enums"]["weight_state"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "diary_entries_owner_id_day_fkey";
            columns: ["owner_id", "day"];
            isOneToOne: false;
            referencedRelation: "diary_days";
            referencedColumns: ["owner_id", "day"];
          },
          {
            foreignKeyName: "diary_entries_owner_id_food_id_fkey";
            columns: ["owner_id", "food_id"];
            isOneToOne: false;
            referencedRelation: "foods";
            referencedColumns: ["owner_id", "id"];
          },
        ];
      };
      foods: {
        Row: {
          aliases: string[];
          basis_amount: number;
          basis_unit: Database["public"]["Enums"]["quantity_unit"];
          brand: string | null;
          carbs_g_per_basis: number;
          created_at: string;
          fat_g_per_basis: number;
          grams_per_piece: number | null;
          grams_per_serving: number | null;
          id: string;
          kcal_per_basis: number;
          name: string;
          owner_id: string;
          preparation: string | null;
          protein_g_per_basis: number;
          source: string;
          updated_at: string;
          weight_state: Database["public"]["Enums"]["weight_state"];
        };
        ComputedFields: never;
        Insert: {
          aliases?: string[];
          basis_amount: number;
          basis_unit: Database["public"]["Enums"]["quantity_unit"];
          brand?: string | null;
          carbs_g_per_basis: number;
          created_at?: string;
          fat_g_per_basis: number;
          grams_per_piece?: number | null;
          grams_per_serving?: number | null;
          id?: string;
          kcal_per_basis: number;
          name: string;
          owner_id: string;
          preparation?: string | null;
          protein_g_per_basis: number;
          source: string;
          updated_at?: string;
          weight_state?: Database["public"]["Enums"]["weight_state"];
        };
        Update: {
          aliases?: string[];
          basis_amount?: number;
          basis_unit?: Database["public"]["Enums"]["quantity_unit"];
          brand?: string | null;
          carbs_g_per_basis?: number;
          created_at?: string;
          fat_g_per_basis?: number;
          grams_per_piece?: number | null;
          grams_per_serving?: number | null;
          id?: string;
          kcal_per_basis?: number;
          name?: string;
          owner_id?: string;
          preparation?: string | null;
          protein_g_per_basis?: number;
          source?: string;
          updated_at?: string;
          weight_state?: Database["public"]["Enums"]["weight_state"];
        };
        Relationships: [];
      };
      nutrition_settings: {
        Row: {
          baseline_steps: number;
          estimated_bmr_kcal: number;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          baseline_steps?: number;
          estimated_bmr_kcal?: number;
          owner_id: string;
          updated_at?: string;
        };
        Update: {
          baseline_steps?: number;
          estimated_bmr_kcal?: number;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      target_profiles: {
        Row: {
          carbs_target_g: number;
          day_type: Database["public"]["Enums"]["day_type"];
          fat_target_g: number;
          kcal_target: number;
          owner_id: string;
          protein_target_g: number;
          reference_tdee_kcal: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          carbs_target_g: number;
          day_type: Database["public"]["Enums"]["day_type"];
          fat_target_g: number;
          kcal_target: number;
          owner_id: string;
          protein_target_g: number;
          reference_tdee_kcal: number;
          updated_at?: string;
        };
        Update: {
          carbs_target_g?: number;
          day_type?: Database["public"]["Enums"]["day_type"];
          fat_target_g?: number;
          kcal_target?: number;
          owner_id?: string;
          protein_target_g?: number;
          reference_tdee_kcal?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      patch_user_settings: {
        Args: { p_rest?: Json; p_settings?: Json; p_training?: Json };
        Returns: Json;
      };
    };
    Enums: {
      day_type: "training" | "rest";
      entry_origin: "food" | "manual";
      meal_category: "Breakfast" | "Lunch" | "Dinner" | "Snack";
      quantity_unit: "g" | "piece" | "serving";
      weight_state: "raw" | "cooked" | "not-applicable";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      day_type: ["training", "rest"],
      entry_origin: ["food", "manual"],
      meal_category: ["Breakfast", "Lunch", "Dinner", "Snack"],
      quantity_unit: ["g", "piece", "serving"],
      weight_state: ["raw", "cooked", "not-applicable"],
    },
  },
} as const;
