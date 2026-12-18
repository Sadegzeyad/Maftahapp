import defaultLogo from "@/assets/logo.png";

export const defaultProductImage: string = defaultLogo;

export function fallbackFor(_slug?: string | null) {
  return defaultProductImage;
}
