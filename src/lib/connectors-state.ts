import { z } from "zod";

export const connectorKey = "lovable_connector_enabled";
export const connectorToggleSchema = z.object({ enabled: z.boolean() });
export const initialConnectorState = { enabled: false };
export function canManageConnector(roles: readonly string[]) {
  return roles.includes("admin") || roles.includes("super_admin");
}