
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "chore": {
                  Row: {
                    "created_at": string,"due_on": string | null,"household_id": string,"id": string,"interval_count": number | null,"interval_unit": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"due_on"?: string | null,"household_id": string,"id"?: string,"interval_count"?: number | null,"interval_unit"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"due_on"?: string | null,"household_id"?: string,"id"?: string,"interval_count"?: number | null,"interval_unit"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chore_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"chore_log": {
                  Row: {
                    "chore_id": string,"created_at": string,"done_on": string,"household_id": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chore_id": string,"created_at"?: string,"done_on": string,"household_id": string,"id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "chore_id"?: string,"created_at"?: string,"done_on"?: string,"household_id"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chore_log_household_id_chore_id_fkey"
      columns: ["household_id","chore_id"]
isOneToOne: false
      referencedRelation: "chore"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "chore_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"genre": {
                  Row: {
                    "created_at": string,"default_location_id": string | null,"household_id": string,"id": string,"is_supply": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_location_id"?: string | null,"household_id": string,"id"?: string,"is_supply"?: boolean,"name": string,"sort_order": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"default_location_id"?: string | null,"household_id"?: string,"id"?: string,"is_supply"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "genre_household_id_default_location_id_fkey"
      columns: ["household_id","default_location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "genre_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"goal_calendar": {
                  Row: {
                    "archived_at": string | null,"celebrated_month": string | null,"created_at": string,"household_id": string,"id": string,"name": string,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"celebrated_month"?: string | null,"created_at"?: string,"household_id": string,"id"?: string,"name": string,"owner_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"celebrated_month"?: string | null,"created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goal_calendar_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"household": {
                  Row: {
                    "created_at": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"item": {
                  Row: {
                    "created_at": string,"genre_id": string | null,"household_id": string,"id": string,"is_regular": boolean,"item_kind": string,"last_expiry_days": number | null,"location_id": string | null,"name": string,"note": string | null,"purchased_on": string | null,"restock_at_count": number | null,"restock_at_level": string | null,"stock_level": string | null,"supply_genre": string | null,"tracking": string,"unit_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"genre_id"?: string | null,"household_id": string,"id"?: string,"is_regular"?: boolean,"item_kind": string,"last_expiry_days"?: number | null,"location_id"?: string | null,"name": string,"note"?: string | null,"purchased_on"?: string | null,"restock_at_count"?: number | null,"restock_at_level"?: string | null,"stock_level"?: string | null,"supply_genre"?: string | null,"tracking": string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"genre_id"?: string | null,"household_id"?: string,"id"?: string,"is_regular"?: boolean,"item_kind"?: string,"last_expiry_days"?: number | null,"location_id"?: string | null,"name"?: string,"note"?: string | null,"purchased_on"?: string | null,"restock_at_count"?: number | null,"restock_at_level"?: string | null,"stock_level"?: string | null,"supply_genre"?: string | null,"tracking"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_household_id_genre_id_fkey"
      columns: ["household_id","genre_id"]
isOneToOne: false
      referencedRelation: "genre"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "item_household_id_location_id_fkey"
      columns: ["household_id","location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "item_household_id_unit_id_fkey"
      columns: ["household_id","unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"item_stock": {
                  Row: {
                    "created_at": string,"expires_on": string | null,"household_id": string,"id": string,"item_id": string,"location_id": string | null,"purchased_on": string,"quantity": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_on"?: string | null,"household_id": string,"id"?: string,"item_id": string,"location_id"?: string | null,"purchased_on"?: string,"quantity": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"expires_on"?: string | null,"household_id"?: string,"id"?: string,"item_id"?: string,"location_id"?: string | null,"purchased_on"?: string,"quantity"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_stock_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_stock_household_id_item_id_fkey"
      columns: ["household_id","item_id"]
isOneToOne: false
      referencedRelation: "item"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "item_stock_household_id_location_id_fkey"
      columns: ["household_id","location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"location": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"name": string,"sort_order": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "location_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_plan_item": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"recipe_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"recipe_id": string,"sort_order": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"recipe_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_plan_item_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_plan_item_household_id_recipe_id_fkey"
      columns: ["household_id","recipe_id"]
isOneToOne: true
      referencedRelation: "recipe"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"member": {
                  Row: {
                    "created_at": string,"household_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"monthly_target": {
                  Row: {
                    "calendar_id": string,"created_at": string,"household_id": string,"month": string,"owner_id": string,"points": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id": string,"created_at"?: string,"household_id": string,"month": string,"owner_id"?: string,"points": number,"updated_at"?: string
                  }
                  Update: {
                    "calendar_id"?: string,"created_at"?: string,"household_id"?: string,"month"?: string,"owner_id"?: string,"points"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "monthly_target_household_id_calendar_id_owner_id_fkey"
      columns: ["household_id","calendar_id","owner_id"]
isOneToOne: false
      referencedRelation: "goal_calendar"
      referencedColumns: ["household_id","id","owner_id"]
    },{
      foreignKeyName: "monthly_target_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"note": {
                  Row: {
                    "archived_at": string | null,"body": string,"created_at": string,"household_id": string,"id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"body"?: string,"created_at"?: string,"household_id": string,"id"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"body"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"message": string,"ok": boolean,"sent_for": string,"status": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"message": string,"ok": boolean,"sent_for": string,"status"?: number | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"message"?: string,"ok"?: boolean,"sent_for"?: string,"status"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_targets": {
                  Row: {
                    "created_at": string,"household_id": string,"line_user_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"line_user_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"line_user_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_targets_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_targets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "member"
      referencedColumns: ["user_id"]
    }
                  ]
                },"recipe": {
                  Row: {
                    "active_minutes": number | null,"category_id": string | null,"created_at": string,"deleted_at": string | null,"genre_id": string | null,"household_id": string,"id": string,"name": string,"steps": string,"total_minutes": number | null,"updated_at": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_minutes"?: number | null,"category_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"genre_id"?: string | null,"household_id": string,"id"?: string,"name": string,"steps"?: string,"total_minutes"?: number | null,"updated_at"?: string,"url"?: string
                  }
                  Update: {
                    "active_minutes"?: number | null,"category_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"genre_id"?: string | null,"household_id"?: string,"id"?: string,"name"?: string,"steps"?: string,"total_minutes"?: number | null,"updated_at"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "recipe_category"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recipe_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_household_id_genre_id_fkey"
      columns: ["household_id","genre_id"]
isOneToOne: false
      referencedRelation: "recipe_genre"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recipe_category": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_category_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"recipe_cook": {
                  Row: {
                    "cooked_on": string,"created_at": string,"deleted_at": string | null,"household_id": string,"id": string,"meal_plan_item_id": string | null,"recipe_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cooked_on"?: string,"created_at"?: string,"deleted_at"?: string | null,"household_id": string,"id"?: string,"meal_plan_item_id"?: string | null,"recipe_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cooked_on"?: string,"created_at"?: string,"deleted_at"?: string | null,"household_id"?: string,"id"?: string,"meal_plan_item_id"?: string | null,"recipe_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_cook_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_cook_household_id_meal_plan_item_id_fkey"
      columns: ["household_id","meal_plan_item_id"]
isOneToOne: false
      referencedRelation: "meal_plan_item"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recipe_cook_household_id_recipe_id_fkey"
      columns: ["household_id","recipe_id"]
isOneToOne: false
      referencedRelation: "recipe"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recipe_genre": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_genre_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"recipe_ingredient": {
                  Row: {
                    "amount": string,"created_at": string,"household_id": string,"id": string,"name": string,"recipe_id": string,"sort_order": number,"unit": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: string,"created_at"?: string,"household_id": string,"id"?: string,"name": string,"recipe_id": string,"sort_order": number,"unit"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"recipe_id"?: string,"sort_order"?: number,"unit"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_ingredient_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_ingredient_household_id_recipe_id_fkey"
      columns: ["household_id","recipe_id"]
isOneToOne: false
      referencedRelation: "recipe"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recipe_note": {
                  Row: {
                    "body": string,"created_at": string,"deleted_at": string | null,"household_id": string,"id": string,"noted_on": string,"recipe_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"deleted_at"?: string | null,"household_id": string,"id"?: string,"noted_on"?: string,"recipe_id": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"deleted_at"?: string | null,"household_id"?: string,"id"?: string,"noted_on"?: string,"recipe_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_note_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_note_household_id_recipe_id_fkey"
      columns: ["household_id","recipe_id"]
isOneToOne: false
      referencedRelation: "recipe"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recipe_tag": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"is_protected": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"is_protected"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"is_protected"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_tag_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"recipe_tag_link": {
                  Row: {
                    "household_id": string,"recipe_id": string,"tag_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"recipe_id": string,"tag_id": string
                  }
                  Update: {
                    "household_id"?: string,"recipe_id"?: string,"tag_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_tag_link_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_tag_link_household_id_recipe_id_fkey"
      columns: ["household_id","recipe_id"]
isOneToOne: false
      referencedRelation: "recipe"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recipe_tag_link_household_id_tag_id_fkey"
      columns: ["household_id","tag_id"]
isOneToOne: false
      referencedRelation: "recipe_tag"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"shopping_list": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"household_id": string,"id": string,"is_checked": boolean,"is_dismissed": boolean,"item_id": string | null,"name": string,"prev_stock_level": string | null,"quantity": number,"sort_order": number,"source": string,"tab_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"household_id": string,"id"?: string,"is_checked"?: boolean,"is_dismissed"?: boolean,"item_id"?: string | null,"name": string,"prev_stock_level"?: string | null,"quantity"?: number,"sort_order": number,"source": string,"tab_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"household_id"?: string,"id"?: string,"is_checked"?: boolean,"is_dismissed"?: boolean,"item_id"?: string | null,"name"?: string,"prev_stock_level"?: string | null,"quantity"?: number,"sort_order"?: number,"source"?: string,"tab_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_list_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shopping_list_household_id_item_id_fkey"
      columns: ["household_id","item_id"]
isOneToOne: false
      referencedRelation: "item"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "shopping_list_household_id_tab_id_fkey"
      columns: ["household_id","tab_id"]
isOneToOne: false
      referencedRelation: "shopping_tab"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"shopping_memo": {
                  Row: {
                    "body": string,"created_at": string,"household_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"household_id": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"household_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_memo_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"shopping_tab": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"household_id": string,"id": string,"memo": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"household_id": string,"id"?: string,"memo"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"household_id"?: string,"id"?: string,"memo"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_tab_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"stamp": {
                  Row: {
                    "calendar_id": string,"created_at": string,"deleted_at": string | null,"emoji": string,"household_id": string,"id": string,"name": string,"owner_id": string,"points": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id": string,"created_at"?: string,"deleted_at"?: string | null,"emoji": string,"household_id": string,"id"?: string,"name": string,"owner_id"?: string,"points": number,"updated_at"?: string
                  }
                  Update: {
                    "calendar_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"emoji"?: string,"household_id"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"points"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stamp_household_id_calendar_id_owner_id_fkey"
      columns: ["household_id","calendar_id","owner_id"]
isOneToOne: false
      referencedRelation: "goal_calendar"
      referencedColumns: ["household_id","id","owner_id"]
    },{
      foreignKeyName: "stamp_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                },"stamp_log": {
                  Row: {
                    "calendar_id": string,"created_at": string,"deleted_at": string | null,"household_id": string,"id": string,"logged_on": string,"memo": string,"owner_id": string,"points": number,"stamp_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id": string,"created_at"?: string,"deleted_at"?: string | null,"household_id": string,"id"?: string,"logged_on": string,"memo"?: string,"owner_id"?: string,"points": number,"stamp_id": string,"updated_at"?: string
                  }
                  Update: {
                    "calendar_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"household_id"?: string,"id"?: string,"logged_on"?: string,"memo"?: string,"owner_id"?: string,"points"?: number,"stamp_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stamp_log_household_id_calendar_id_owner_id_fkey"
      columns: ["household_id","calendar_id","owner_id"]
isOneToOne: false
      referencedRelation: "goal_calendar"
      referencedColumns: ["household_id","id","owner_id"]
    },{
      foreignKeyName: "stamp_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stamp_log_household_id_stamp_id_calendar_id_fkey"
      columns: ["household_id","stamp_id","calendar_id"]
isOneToOne: false
      referencedRelation: "stamp"
      referencedColumns: ["household_id","id","calendar_id"]
    }
                  ]
                },"unit": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"is_countable": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"is_countable"?: boolean,"name": string,"sort_order": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"is_countable"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "goal_month_total": {
                  Row: {
                    "calendar_id": string,"household_id": string,"month": string | null,"records": number,"total": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "stamp_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "household"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "create_goal_calendar":
{ Args: { "p_household_id": string,"p_id": string,"p_name": string,"p_stamps": Json,"p_target": number }; Returns: undefined
                           },
"save_recipe":
{ Args: { "p_household_id": string,"p_id": string,"p_ingredients": Json,"p_recipe": Json,"p_tag_ids": (string)[] }; Returns: undefined
                           },
"set_goal_target":
{ Args: { "p_calendar_id": string,"p_points": number }; Returns: undefined
                           },
"set_meal_plan":
{ Args: { "p_household_id": string,"p_keep": boolean,"p_recipe_ids": (string)[] }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
