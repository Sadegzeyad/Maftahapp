import { createFileRoute } from "@tanstack/react-router";
import { buildPwaManifestResponse } from "@/lib/pwa-manifest.server";

export const Route = createFileRoute("/manifest.webmanifest")({
  server: {
    handlers: {
      GET: ({ request }) => buildPwaManifestResponse(request),
    },
  },
});
