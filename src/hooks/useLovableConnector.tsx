import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { setConnectorEnabled } from "@/lib/connectors.functions";
import { connectorKey, initialConnectorState } from "@/lib/connectors-state";

const queryKey = ["lovable-connector-preference"];
function useConnectorState() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const qc = useQueryClient();
  const save = useServerFn(setConnectorEnabled);
  const lock = useRef(false);
  const query = useQuery({
    queryKey,
    enabled: hydrated,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings")
        .select("key,value").eq("key", connectorKey).maybeSingle();
      if (error) throw new Error(error.message);
      return { enabled: data?.value ?? false };
    },
  });
  const mutation = useMutation({
    mutationFn: (enabled: boolean) => save({ data: { enabled } }),
    onMutate: async (enabled) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<{ enabled: boolean }>(queryKey);
      qc.setQueryData(queryKey, { enabled });
      return { previous };
    },
    onError: (error, _value, context) => {
      qc.setQueryData(queryKey, context?.previous ?? initialConnectorState);
      toast.error(error instanceof Error ? error.message : "تعذّر حفظ الحالة");
    },
    onSuccess: (state) => {
      qc.setQueryData(queryKey, state);
      toast.success(state.enabled ? "تم تفعيل الربط المحلي" : "تم إيقاف الربط المحلي");
    },
    onSettled: () => qc.invalidateQueries({ queryKey }),
  });
  return {
    enabled: query.data?.enabled ?? false,
    loading: !hydrated || query.isLoading,
    busy: mutation.isPending,
    error: query.error,
    refresh: () => query.refetch(),
    toggleConnection: async () => {
      if (lock.current || !query.data || query.isError) return;
      lock.current = true;
      try { await mutation.mutateAsync(!query.data.enabled); }
      catch { /* notification and rollback handled by mutation */ }
      finally { lock.current = false; }
    },
  };
}
const ConnectorContext = createContext<ReturnType<typeof useConnectorState> | null>(null);
export function LovableConnectorProvider({ children }: { children: ReactNode }) {
  const state = useConnectorState();
  return <ConnectorContext.Provider value={state}>{children}</ConnectorContext.Provider>;
}
export function useLovableConnector() {
  const state = useContext(ConnectorContext);
  if (!state) throw new Error("Connector provider is missing");
  return state;
}