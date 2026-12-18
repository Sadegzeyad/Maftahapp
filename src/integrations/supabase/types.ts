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
      abandoned_carts: {
        Row: {
          city: string | null
          contacted_at: string | null
          created_at: string
          customer_name: string
          id: string
          items: NonNullable<Json>
          last_updated: string
          notes: string | null
          phone: string
          session_id: string | null
          status: string
          total: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          contacted_at?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          items?: NonNullable<Json>
          last_updated?: string
          notes?: string | null
          phone?: string
          session_id?: string | null
          status?: string
          total?: number
          user_id?: string | null
        }
        Update: {
          city?: string | null
          contacted_at?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          items?: NonNullable<Json>
          last_updated?: string
          notes?: string | null
          phone?: string
          session_id?: string | null
          status?: string
          total?: number
          user_id?: string | null
        }
        Relationships: []
      }
      ad_drafts: {
        Row: {
          cities: string[]
          country: string
          created_at: string
          created_by: string | null
          daily_budget: number
          headline: string
          id: string
          image_url: string | null
          link_url: string | null
          message: string
          meta_ad_id: string | null
          meta_campaign_id: string | null
          name: string
          product_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cities?: string[]
          country?: string
          created_at?: string
          created_by?: string | null
          daily_budget?: number
          headline?: string
          id?: string
          image_url?: string | null
          link_url?: string | null
          message?: string
          meta_ad_id?: string | null
          meta_campaign_id?: string | null
          name: string
          product_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          cities?: string[]
          country?: string
          created_at?: string
          created_by?: string | null
          daily_budget?: number
          headline?: string
          id?: string
          image_url?: string | null
          link_url?: string | null
          message?: string
          meta_ad_id?: string | null
          meta_campaign_id?: string | null
          name?: string
          product_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      affiliate_earnings: {
        Row: {
          commission_amount: number
          commission_percent: number
          created_at: string
          currency: string
          id: string
          influencer_id: string
          order_id: string | null
          order_number: string | null
          order_total: number
          status: string
        }
        ComputedFields: never
        Insert: {
          commission_amount: number
          commission_percent: number
          created_at?: string
          currency?: string
          id?: string
          influencer_id: string
          order_id?: string | null
          order_number?: string | null
          order_total?: number
          status?: string
        }
        Update: {
          commission_amount?: number
          commission_percent?: number
          created_at?: string
          currency?: string
          id?: string
          influencer_id?: string
          order_id?: string | null
          order_number?: string | null
          order_total?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_earnings_influencer_id_fkey"
            columns: ["influencer_id"]
            isOneToOne: false
            referencedRelation: "influencers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_earnings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_withdrawals: {
        Row: {
          admin_notes: string | null
          amount: number
          created_at: string
          currency: string
          id: string
          influencer_id: string
          payout_details: string | null
          payout_method: string
          processed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          amount: number
          created_at?: string
          currency?: string
          id?: string
          influencer_id: string
          payout_details?: string | null
          payout_method?: string
          processed_at?: string | null
          status?: string
        }
        Update: {
          admin_notes?: string | null
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          influencer_id?: string
          payout_details?: string | null
          payout_method?: string
          processed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_withdrawals_influencer_id_fkey"
            columns: ["influencer_id"]
            isOneToOne: false
            referencedRelation: "influencers"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          connected_at: string | null
          connector_id: string | null
          key: string
          updated_at: string
          value: boolean
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          connector_id?: string | null
          key: string
          updated_at?: string
          value?: boolean
        }
        Update: {
          connected_at?: string | null
          connector_id?: string | null
          key?: string
          updated_at?: string
          value?: boolean
        }
        Relationships: []
      }
      banners: {
        Row: {
          badge: string | null
          category_id: string | null
          created_at: string
          cta_label: string | null
          cta_url: string | null
          id: string
          image: string | null
          is_active: boolean
          placement: string
          sort_order: number
          subtitle: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          badge?: string | null
          category_id?: string | null
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          placement?: string
          sort_order?: number
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          badge?: string | null
          category_id?: string | null
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          placement?: string
          sort_order?: number
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "banners_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image: string | null
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          color: string | null
          commission_percent: number | null
          cover_image: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          image: string | null
          is_active: boolean
          kind: string
          name: string
          parent_id: string | null
          seo_description: string | null
          seo_keywords: string | null
          seo_title: string | null
          slug: string
          smart_rule: Json | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          commission_percent?: number | null
          cover_image?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          kind?: string
          name: string
          parent_id?: string | null
          seo_description?: string | null
          seo_keywords?: string | null
          seo_title?: string | null
          slug: string
          smart_rule?: Json | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          commission_percent?: number | null
          cover_image?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          image?: string | null
          is_active?: boolean
          kind?: string
          name?: string
          parent_id?: string | null
          seo_description?: string | null
          seo_keywords?: string | null
          seo_title?: string | null
          slug?: string
          smart_rule?: Json | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      coupon_redemptions: {
        Row: {
          code: string
          coupon_id: string
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          discount_amount: number
          id: string
          order_id: string | null
          order_number: number | null
          order_total: number
        }
        ComputedFields: never
        Insert: {
          code: string
          coupon_id: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number
          id?: string
          order_id?: string | null
          order_number?: number | null
          order_total?: number
        }
        Update: {
          code?: string
          coupon_id?: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number
          id?: string
          order_id?: string | null
          order_number?: number | null
          order_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "discount_coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      currencies: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          rate: number
          sort_order: number
          symbol: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          rate?: number
          sort_order?: number
          symbol: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          rate?: number
          sort_order?: number
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      delivery_zones: {
        Row: {
          created_at: string
          fee: number
          governorate: string
          id: string
          is_active: boolean
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fee?: number
          governorate: string
          id?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          fee?: number
          governorate?: string
          id?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      developer_commissions: {
        Row: {
          account_id: string | null
          commission_points: number
          created_at: string
          destination: string | null
          id: string
          note: string | null
          points_used: number
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          commission_points?: number
          created_at?: string
          destination?: string | null
          id?: string
          note?: string | null
          points_used?: number
        }
        Update: {
          account_id?: string | null
          commission_points?: number
          created_at?: string
          destination?: string | null
          id?: string
          note?: string | null
          points_used?: number
        }
        Relationships: [
          {
            foreignKeyName: "developer_commissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_coupons: {
        Row: {
          code: string
          commission_percent: number
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          min_order: number
          owner_name: string | null
          owner_phone: string | null
          starts_at: string | null
          updated_at: string
          used_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          commission_percent?: number
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_order?: number
          owner_name?: string | null
          owner_phone?: string | null
          starts_at?: string | null
          updated_at?: string
          used_count?: number
        }
        Update: {
          code?: string
          commission_percent?: number
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_order?: number
          owner_name?: string | null
          owner_phone?: string | null
          starts_at?: string | null
          updated_at?: string
          used_count?: number
        }
        Relationships: []
      }
      drive_media_operations: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          kind: string
          owner_id: string
          state: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          kind: string
          owner_id: string
          state?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          owner_id?: string
          state?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      influencers: {
        Row: {
          balance: number
          code: string
          commission_percent: number
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          status: string
          total_earned: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          code: string
          commission_percent?: number
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          status?: string
          total_earned?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          balance?: number
          code?: string
          commission_percent?: number
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          status?: string
          total_earned?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      invoices: {
        Row: {
          created_at: string
          currency_label: string
          customer_name: string
          delivery_fee: number
          discount: number
          id: string
          invoice_number: number
          issued_at: string
          legacy_invoice_number: number | null
          order_id: string
          payment_method: string | null
          payment_status: string
          phone: string
          points_awarded: number
          subtotal: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_label?: string
          customer_name?: string
          delivery_fee?: number
          discount?: number
          id?: string
          invoice_number?: number
          issued_at?: string
          legacy_invoice_number?: number | null
          order_id: string
          payment_method?: string | null
          payment_status?: string
          phone?: string
          points_awarded?: number
          subtotal?: number
          total?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency_label?: string
          customer_name?: string
          delivery_fee?: number
          discount?: number
          id?: string
          invoice_number?: number
          issued_at?: string
          legacy_invoice_number?: number | null
          order_id?: string
          payment_method?: string | null
          payment_status?: string
          phone?: string
          points_awarded?: number
          subtotal?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_accounts: {
        Row: {
          created_at: string
          customer_name: string | null
          id: string
          pending_points: number
          phone: string
          points: number
          total_spent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_name?: string | null
          id?: string
          pending_points?: number
          phone: string
          points?: number
          total_spent?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          id?: string
          pending_points?: number
          phone?: string
          points?: number
          total_spent?: number
          updated_at?: string
        }
        Relationships: []
      }
      loyalty_balance_fixes: {
        Row: {
          account_id: string
          created_at: string
          id: string
          new_pending_points: number
          new_points: number
          old_pending_points: number
          old_points: number
          phone: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          new_pending_points: number
          new_points: number
          old_pending_points: number
          old_points: number
          phone: string
          reason?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          new_pending_points?: number
          new_points?: number
          old_pending_points?: number
          old_points?: number
          phone?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_balance_fixes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_checkins: {
        Row: {
          account_id: string
          created_at: string
          day: string
          id: string
          points: number
          streak: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          day: string
          id?: string
          points?: number
          streak?: number
        }
        Update: {
          account_id?: string
          created_at?: string
          day?: string
          id?: string
          points?: number
          streak?: number
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_checkins_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_coupons: {
        Row: {
          account_id: string
          code: string
          created_at: string
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          points_spent: number
          reward_id: string | null
          status: string
          updated_at: string
          used_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          code: string
          created_at?: string
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          points_spent?: number
          reward_id?: string | null
          status?: string
          updated_at?: string
          used_order_id?: string | null
        }
        Update: {
          account_id?: string
          code?: string
          created_at?: string
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          points_spent?: number
          reward_id?: string | null
          status?: string
          updated_at?: string
          used_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_coupons_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_coupons_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "loyalty_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_coupons_used_order_id_fkey"
            columns: ["used_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_rewards: {
        Row: {
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          id: string
          is_active: boolean
          name: string
          points_required: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          id?: string
          is_active?: boolean
          name: string
          points_required?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          id?: string
          is_active?: boolean
          name?: string
          points_required?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      loyalty_settings: {
        Row: {
          allow_partial_redeem: boolean
          amount_per_point: number
          base_currency: string
          coupon_expiry_days: number
          created_at: string
          daily_after_max: string
          daily_enabled: boolean
          daily_grace_days: number
          daily_max_points: number
          daily_start_points: number
          dev_commission_account: string | null
          dev_commission_enabled: boolean
          dev_commission_percent: number
          expiry_basis: string
          expiry_months: number
          expiry_notify: boolean
          id: string
          is_active: boolean
          max_points: number
          min_redeem_points: number
          point_value: number
          referral_commission_percent: number
          referral_enabled: boolean
          referral_invitee_points: number
          referral_referrer_points: number
          refund_policy: string
          unlock_min_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_partial_redeem?: boolean
          amount_per_point?: number
          base_currency?: string
          coupon_expiry_days?: number
          created_at?: string
          daily_after_max?: string
          daily_enabled?: boolean
          daily_grace_days?: number
          daily_max_points?: number
          daily_start_points?: number
          dev_commission_account?: string | null
          dev_commission_enabled?: boolean
          dev_commission_percent?: number
          expiry_basis?: string
          expiry_months?: number
          expiry_notify?: boolean
          id?: string
          is_active?: boolean
          max_points?: number
          min_redeem_points?: number
          point_value?: number
          referral_commission_percent?: number
          referral_enabled?: boolean
          referral_invitee_points?: number
          referral_referrer_points?: number
          refund_policy?: string
          unlock_min_order?: number
          updated_at?: string
        }
        Update: {
          allow_partial_redeem?: boolean
          amount_per_point?: number
          base_currency?: string
          coupon_expiry_days?: number
          created_at?: string
          daily_after_max?: string
          daily_enabled?: boolean
          daily_grace_days?: number
          daily_max_points?: number
          daily_start_points?: number
          dev_commission_account?: string | null
          dev_commission_enabled?: boolean
          dev_commission_percent?: number
          expiry_basis?: string
          expiry_months?: number
          expiry_notify?: boolean
          id?: string
          is_active?: boolean
          max_points?: number
          min_redeem_points?: number
          point_value?: number
          referral_commission_percent?: number
          referral_enabled?: boolean
          referral_invitee_points?: number
          referral_referrer_points?: number
          refund_policy?: string
          unlock_min_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      loyalty_transactions: {
        Row: {
          account_id: string
          created_at: string
          description: string | null
          expires_at: string | null
          id: string
          order_id: string | null
          order_number: number | null
          points: number
          type: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          order_id?: string | null
          order_number?: number | null
          points?: number
          type?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string | null
          expires_at?: string | null
          id?: string
          order_id?: string | null
          order_number?: number | null
          points?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          color_name: string | null
          created_at: string
          id: string
          image: string | null
          option_value_id: string | null
          order_id: string
          price: number
          product_id: string | null
          product_name: string
          quantity: number
          size_name: string | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          color_name?: string | null
          created_at?: string
          id?: string
          image?: string | null
          option_value_id?: string | null
          order_id: string
          price?: number
          product_id?: string | null
          product_name: string
          quantity?: number
          size_name?: string | null
          sku?: string | null
        }
        Update: {
          color_name?: string | null
          created_at?: string
          id?: string
          image?: string | null
          option_value_id?: string | null
          order_id?: string
          price?: number
          product_id?: string | null
          product_name?: string
          quantity?: number
          size_name?: string | null
          sku?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_option_value_id_fkey"
            columns: ["option_value_id"]
            isOneToOne: false
            referencedRelation: "product_option_values"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          advertising_consent: boolean
          advertising_consent_at: string | null
          advertising_consent_text: string | null
          archived_at: string | null
          archived_by: string | null
          city: string
          client_token: string | null
          created_at: string
          currency: string
          currency_label: string
          currency_rate: number
          customer_name: string
          delivery_fee: number
          discount: number
          district: string | null
          id: string
          last_contact_at: string | null
          latitude: number | null
          legacy_order_number: number | null
          legacy_user_id: string | null
          longitude: number | null
          meta_capi_sent_at: string | null
          notes: string | null
          order_number: number
          payment_method: string | null
          payment_status: string
          phone: string
          public_token: string | null
          receipt_url: string | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          advertising_consent?: boolean
          advertising_consent_at?: string | null
          advertising_consent_text?: string | null
          archived_at?: string | null
          archived_by?: string | null
          city: string
          client_token?: string | null
          created_at?: string
          currency?: string
          currency_label?: string
          currency_rate?: number
          customer_name: string
          delivery_fee?: number
          discount?: number
          district?: string | null
          id?: string
          last_contact_at?: string | null
          latitude?: number | null
          legacy_order_number?: number | null
          legacy_user_id?: string | null
          longitude?: number | null
          meta_capi_sent_at?: string | null
          notes?: string | null
          order_number?: number
          payment_method?: string | null
          payment_status?: string
          phone: string
          public_token?: string | null
          receipt_url?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          address?: string
          advertising_consent?: boolean
          advertising_consent_at?: string | null
          advertising_consent_text?: string | null
          archived_at?: string | null
          archived_by?: string | null
          city?: string
          client_token?: string | null
          created_at?: string
          currency?: string
          currency_label?: string
          currency_rate?: number
          customer_name?: string
          delivery_fee?: number
          discount?: number
          district?: string | null
          id?: string
          last_contact_at?: string | null
          latitude?: number | null
          legacy_order_number?: number | null
          legacy_user_id?: string | null
          longitude?: number | null
          meta_capi_sent_at?: string | null
          notes?: string | null
          order_number?: number
          payment_method?: string | null
          payment_status?: string
          phone?: string
          public_token?: string | null
          receipt_url?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      page_views: {
        Row: {
          country: string | null
          created_at: string
          device: string | null
          id: string
          path: string
          referrer: string | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          device?: string | null
          id?: string
          path: string
          referrer?: string | null
          session_id?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          device?: string | null
          id?: string
          path?: string
          referrer?: string | null
          session_id?: string | null
        }
        Relationships: []
      }
      payment_methods: {
        Row: {
          account_details: string | null
          created_at: string
          icon: string | null
          id: string
          instructions: string | null
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_details?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          account_details?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      permissions: {
        Row: {
          created_at: string
          description: string | null
          id: string
          label: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          label: string
          name: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          label?: string
          name?: string
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          category_id: string
          created_at: string
          id: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          product_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_colors: {
        Row: {
          created_at: string
          display_name: string
          family: string
          hex_code: string
          id: string
          name: string
          sort_order: number
          swatch_image_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          family?: string
          hex_code?: string
          id?: string
          name: string
          sort_order?: number
          swatch_image_url?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          family?: string
          hex_code?: string
          id?: string
          name?: string
          sort_order?: number
          swatch_image_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_option_values: {
        Row: {
          code: string | null
          color_id: string | null
          compare_at_price: number | null
          created_at: string
          id: string
          images: string[]
          is_available: boolean
          name: string
          option_id: string
          price: number | null
          product_id: string
          sku: string | null
          sort_order: number
          stock: number
          swatch: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          color_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          id?: string
          images?: string[]
          is_available?: boolean
          name: string
          option_id: string
          price?: number | null
          product_id: string
          sku?: string | null
          sort_order?: number
          stock?: number
          swatch?: string | null
          updated_at?: string
        }
        Update: {
          code?: string | null
          color_id?: string | null
          compare_at_price?: number | null
          created_at?: string
          id?: string
          images?: string[]
          is_available?: boolean
          name?: string
          option_id?: string
          price?: number | null
          product_id?: string
          sku?: string | null
          sort_order?: number
          stock?: number
          swatch?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_option_values_color_id_fkey"
            columns: ["color_id"]
            isOneToOne: false
            referencedRelation: "product_colors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_option_values_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "product_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_option_values_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_options: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          product_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name?: string
          product_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          product_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_options_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_prices: {
        Row: {
          created_at: string
          currency_code: string
          discount_price: number | null
          id: string
          price: number | null
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_code: string
          discount_price?: number | null
          id?: string
          price?: number | null
          product_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency_code?: string
          discount_price?: number | null
          id?: string
          price?: number | null
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reviews: {
        Row: {
          comment: string | null
          created_at: string
          customer_name: string
          id: string
          is_approved: boolean
          product_id: string
          rating: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          is_approved?: boolean
          product_id: string
          rating?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          customer_name?: string
          id?: string
          is_approved?: boolean
          product_id?: string
          rating?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand_id: string | null
          category_id: string | null
          cost_price: number | null
          created_at: string
          description: string | null
          discount_price: number | null
          id: string
          images: string[]
          ingredients: string | null
          is_bestseller: boolean
          is_featured: boolean
          name: string
          price: number
          sku: string | null
          slug: string
          status: boolean
          stock: number
          updated_at: string
          usage_instructions: string | null
        }
        ComputedFields: never
        Insert: {
          brand_id?: string | null
          category_id?: string | null
          cost_price?: number | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          id?: string
          images?: string[]
          ingredients?: string | null
          is_bestseller?: boolean
          is_featured?: boolean
          name: string
          price?: number
          sku?: string | null
          slug: string
          status?: boolean
          stock?: number
          updated_at?: string
          usage_instructions?: string | null
        }
        Update: {
          brand_id?: string | null
          category_id?: string | null
          cost_price?: number | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          id?: string
          images?: string[]
          ingredients?: string | null
          is_bestseller?: boolean
          is_featured?: boolean
          name?: string
          price?: number
          sku?: string | null
          slug?: string
          status?: boolean
          stock?: number
          updated_at?: string
          usage_instructions?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string | null
          addresses: NonNullable<Json>
          avatar_url: string | null
          created_at: string
          district: string | null
          force_password_change: boolean
          full_name: string | null
          governorate: string | null
          id: string
          latitude: number | null
          longitude: number | null
          phone: string | null
          referral_code: string | null
          referred_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          addresses?: NonNullable<Json>
          avatar_url?: string | null
          created_at?: string
          district?: string | null
          force_password_change?: boolean
          full_name?: string | null
          governorate?: string | null
          id: string
          latitude?: number | null
          longitude?: number | null
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          addresses?: NonNullable<Json>
          avatar_url?: string | null
          created_at?: string
          district?: string | null
          force_password_change?: boolean
          full_name?: string | null
          governorate?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          id: string
          permission_name: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          permission_name: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          id?: string
          permission_name?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_name_fkey"
            columns: ["permission_name"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["name"]
          },
        ]
      }
      site_settings: {
        Row: {
          created_at: string
          description: string | null
          group: string
          id: string
          key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          group?: string
          id?: string
          key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          group?: string
          id?: string
          key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: []
      }
      store_settings: {
        Row: {
          about: string | null
          about_content: string | null
          address: string | null
          android_badge_image: string | null
          app_download_url: string | null
          banner_lighting: number
          brand_text_color: string
          card_style: string
          color_families: string[]
          contact_content: string | null
          copyright_name: string | null
          copyright_url: string | null
          currency: string
          currency_label: string
          delivery_default_fee: number
          delivery_enabled: boolean
          description: string | null
          email: string | null
          fab_mode: string
          facebook: string | null
          footer_text: string | null
          free_delivery_until: string | null
          free_shipping_threshold: number
          grid_columns: number
          header_layout: string
          hero_image: string | null
          hero_subtitle: string | null
          hero_title: string | null
          hide_lovable_badge: boolean
          id: string
          instagram: string | null
          instagram_shop_url: string | null
          ios_app_url: string | null
          ios_badge_image: string | null
          logo: string | null
          meta_shop_url: string | null
          og_image: string | null
          phone: string | null
          require_email_confirm: boolean
          seo_description: string | null
          seo_keywords: string | null
          seo_title: string | null
          snapchat: string | null
          store_image: string | null
          store_name: string
          swatch_enabled: boolean
          swatch_shape: string
          swatch_size: string
          tiktok: string | null
          twitter: string | null
          updated_at: string
          wa_include_location: boolean
          watermark: NonNullable<Json>
          whatsapp_number: string
          working_hours: string | null
          youtube: string | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          about_content?: string | null
          address?: string | null
          android_badge_image?: string | null
          app_download_url?: string | null
          banner_lighting?: number
          brand_text_color?: string
          card_style?: string
          color_families?: string[]
          contact_content?: string | null
          copyright_name?: string | null
          copyright_url?: string | null
          currency?: string
          currency_label?: string
          delivery_default_fee?: number
          delivery_enabled?: boolean
          description?: string | null
          email?: string | null
          fab_mode?: string
          facebook?: string | null
          footer_text?: string | null
          free_delivery_until?: string | null
          free_shipping_threshold?: number
          grid_columns?: number
          header_layout?: string
          hero_image?: string | null
          hero_subtitle?: string | null
          hero_title?: string | null
          hide_lovable_badge?: boolean
          id?: string
          instagram?: string | null
          instagram_shop_url?: string | null
          ios_app_url?: string | null
          ios_badge_image?: string | null
          logo?: string | null
          meta_shop_url?: string | null
          og_image?: string | null
          phone?: string | null
          require_email_confirm?: boolean
          seo_description?: string | null
          seo_keywords?: string | null
          seo_title?: string | null
          snapchat?: string | null
          store_image?: string | null
          store_name?: string
          swatch_enabled?: boolean
          swatch_shape?: string
          swatch_size?: string
          tiktok?: string | null
          twitter?: string | null
          updated_at?: string
          wa_include_location?: boolean
          watermark?: NonNullable<Json>
          whatsapp_number?: string
          working_hours?: string | null
          youtube?: string | null
        }
        Update: {
          about?: string | null
          about_content?: string | null
          address?: string | null
          android_badge_image?: string | null
          app_download_url?: string | null
          banner_lighting?: number
          brand_text_color?: string
          card_style?: string
          color_families?: string[]
          contact_content?: string | null
          copyright_name?: string | null
          copyright_url?: string | null
          currency?: string
          currency_label?: string
          delivery_default_fee?: number
          delivery_enabled?: boolean
          description?: string | null
          email?: string | null
          fab_mode?: string
          facebook?: string | null
          footer_text?: string | null
          free_delivery_until?: string | null
          free_shipping_threshold?: number
          grid_columns?: number
          header_layout?: string
          hero_image?: string | null
          hero_subtitle?: string | null
          hero_title?: string | null
          hide_lovable_badge?: boolean
          id?: string
          instagram?: string | null
          instagram_shop_url?: string | null
          ios_app_url?: string | null
          ios_badge_image?: string | null
          logo?: string | null
          meta_shop_url?: string | null
          og_image?: string | null
          phone?: string | null
          require_email_confirm?: boolean
          seo_description?: string | null
          seo_keywords?: string | null
          seo_title?: string | null
          snapchat?: string | null
          store_image?: string | null
          store_name?: string
          swatch_enabled?: boolean
          swatch_shape?: string
          swatch_size?: string
          tiktok?: string | null
          twitter?: string | null
          updated_at?: string
          wa_include_location?: boolean
          watermark?: NonNullable<Json>
          whatsapp_number?: string
          working_hours?: string | null
          youtube?: string | null
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          address: string | null
          alt_phone: string | null
          balance: number
          city: string | null
          company_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          payment_terms: string | null
          phone: string
          status: string
          supplied_categories: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          alt_phone?: string | null
          balance?: number
          city?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string
          status?: string
          supplied_categories?: string[]
          updated_at?: string
        }
        Update: {
          address?: string | null
          alt_phone?: string | null
          balance?: number
          city?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          payment_terms?: string | null
          phone?: string
          status?: string
          supplied_categories?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      testimonials: {
        Row: {
          content: string
          created_at: string
          customer_name: string
          id: string
          is_visible: boolean
          rating: number
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          customer_name: string
          id?: string
          is_visible?: boolean
          rating?: number
        }
        Update: {
          content?: string
          created_at?: string
          customer_name?: string
          id?: string
          is_visible?: boolean
          rating?: number
        }
        Relationships: []
      }
      themes: {
        Row: {
          accent_color: string
          background_color: string
          card_color: string
          created_at: string
          foreground_color: string
          id: string
          is_default: boolean
          name: string
          nav_items: NonNullable<Json>
          nav_position: string
          nav_style: string
          primary_color: string
          radius: string
          show_labels: boolean
          sort_order: number
          thumbnail: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          background_color?: string
          card_color?: string
          created_at?: string
          foreground_color?: string
          id?: string
          is_default?: boolean
          name: string
          nav_items?: NonNullable<Json>
          nav_position?: string
          nav_style?: string
          primary_color?: string
          radius?: string
          show_labels?: boolean
          sort_order?: number
          thumbnail?: string | null
          updated_at?: string
        }
        Update: {
          accent_color?: string
          background_color?: string
          card_color?: string
          created_at?: string
          foreground_color?: string
          id?: string
          is_default?: boolean
          name?: string
          nav_items?: NonNullable<Json>
          nav_position?: string
          nav_style?: string
          primary_color?: string
          radius?: string
          show_labels?: boolean
          sort_order?: number
          thumbnail?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_message_statuses: {
        Row: {
          delivery_id: string
          errors: Json | null
          message_id: string
          provider_timestamp: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          errors?: Json | null
          message_id: string
          provider_timestamp?: string | null
          status: string
        }
        Update: {
          delivery_id?: string
          errors?: Json | null
          message_id?: string
          provider_timestamp?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_statuses_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_webhook_events"
            referencedColumns: ["delivery_id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          order_id: string | null
          phone: string
          template: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          order_id?: string | null
          phone: string
          template?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          order_id?: string | null
          phone?: string
          template?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_outbound_attempts: {
        Row: {
          body: string
          created_at: string
          error: Json | null
          id: string
          phone: string
          provider: string
          provider_message_id: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          error?: Json | null
          id?: string
          phone: string
          provider?: string
          provider_message_id?: string | null
          state?: string
        }
        Update: {
          body?: string
          created_at?: string
          error?: Json | null
          id?: string
          phone?: string
          provider?: string
          provider_message_id?: string | null
          state?: string
        }
        Relationships: []
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
          retry_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          event: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
        }
        Update: {
          delivery_id?: string
          event?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_edit: { Args: { _uid: string }; Returns: boolean }
      can_insert: { Args: { _uid: string }; Returns: boolean }
      can_modify: { Args: { _uid: string }; Returns: boolean }
      cancel_order_points: { Args: { _order_id: string }; Returns: number }
      claim_first_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      confirm_order_points: { Args: { _order_id: string }; Returns: number }
      dashboard_stats: { Args: { p_days?: number }; Returns: Json }
      export_auth_users_backup: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          email_confirmed_at: string
          encrypted_password: string
          id: string
          phone: string
          raw_app_meta_data: Json
          raw_user_meta_data: Json
        }[]
      }
      has_any_role: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _uid: string
        }
        Returns: boolean
      }
      has_permission: {
        Args: { _permission: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_auth_users_backup: {
        Args: { _overwrite_existing?: boolean; _users: Json }
        Returns: Json
      }
      import_rows_tx: {
        Args: { _on_conflict: string; _rows: Json; _table: string }
        Returns: number
      }
      import_table_columns: {
        Args: { _table: string }
        Returns: {
          column_name: string
        }[]
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_staff: { Args: { _uid: string }; Returns: boolean }
      my_permissions: { Args: Record<PropertyKey, never>; Returns: string[] }
      place_order_tx: { Args: { p: Json }; Returns: Json }
      process_influencer_withdrawal: {
        Args: { _id: string; _notes: string; _status: string }
        Returns: undefined
      }
      product_rating_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_rating: number
          product_id: string
          review_count: number
        }[]
      }
      request_influencer_withdrawal: {
        Args: {
          _amount: number
          _details: string
          _inf: string
          _method: string
        }
        Returns: string
      }
      reverse_influencer_order: {
        Args: { _fraction?: number; _order: string }
        Returns: number
      }
      settle_influencer_order: { Args: { _order: string }; Returns: number }
      whatsapp_process_event: {
        Args: { _delivery_id: string }
        Returns: boolean
      }
      whatsapp_reconcile_message: {
        Args: { _message_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "user"
        | "super_admin"
        | "editor"
        | "viewer"
        | "editor_add_only"
      order_status:
        | "new"
        | "reviewing"
        | "confirmed"
        | "processing"
        | "shipped"
        | "completed"
        | "cancelled"
        | "ready"
        | "delivered"
        | "returned"
        | "no_contact"
        | "on_hold"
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
    Enums: {
      app_role: [
        "admin",
        "user",
        "super_admin",
        "editor",
        "viewer",
        "editor_add_only",
      ],
      order_status: [
        "new",
        "reviewing",
        "confirmed",
        "processing",
        "shipped",
        "completed",
        "cancelled",
        "ready",
        "delivered",
        "returned",
        "no_contact",
        "on_hold",
      ],
    },
  },
} as const
