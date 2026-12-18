ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS watermark jsonb NOT NULL DEFAULT '{"enabled":false,"type":"text","text":"إيهاب ستور","opacity":25,"position":"bottom-right","scope":"product"}'::jsonb;
GRANT SELECT (watermark) ON public.store_settings TO anon, authenticated;
GRANT UPDATE (watermark) ON public.store_settings TO authenticated;