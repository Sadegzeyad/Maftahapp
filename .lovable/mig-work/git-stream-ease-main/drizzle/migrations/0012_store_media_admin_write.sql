CREATE POLICY "store media admin insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "store media admin update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'store-media' AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (bucket_id = 'store-media' AND (storage.foldername(name))[1] <> 'receipts' AND public.has_role(auth.uid(), 'admin'::public.app_role));