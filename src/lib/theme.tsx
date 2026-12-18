import type { ReactNode } from "react";

// Colours live only in src/styles.css. These exports keep nav settings typed.
export type NavKey =
  | "home"
  | "search"
  | "categories"
  | "cart"
  | "account"
  | "favorites"
  | "products"
  | "contact"
  | "orders"
  | "compare";

export type Theme = {
  id: string;
  name: string;
  nav_position: "bottom" | "floating" | "top";
  nav_style: "pill" | "round" | "flat";
  show_labels: boolean;
  nav_items: NavKey[];
  radius: string;
  primary_color: string;
  background_color: string;
  card_color: string;
  thumbnail?: string | null;
};

export const DEFAULT_NAV: NavKey[] = ["home", "orders", "categories", "compare", "favorites"];

export function useActiveTheme(): Theme | null {
  return null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
