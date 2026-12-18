/** Shared semantic states; actual colors are defined in styles.css. */
export const uiTones = {
  primary: "bg-primary/10 text-primary border-primary/20",
  success: "bg-success-subtle text-success border-success/20",
  warning: "bg-warning-subtle text-warning border-warning/20",
  danger: "bg-destructive/10 text-destructive border-destructive/20",
  neutral: "bg-muted text-muted-foreground border-border",
} as const;