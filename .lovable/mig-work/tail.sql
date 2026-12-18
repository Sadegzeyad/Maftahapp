CREATE POLICY "Public read store images" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id IN ('store-images','store-media','product-images'));
CREATE POLICY "Editors write store images" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('store-images','product-images') AND (select public.can_edit((select auth.uid()))));
CREATE POLICY "Editors update store images" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id IN ('store-images','product-images') AND (select public.can_edit((select auth.uid()))));
CREATE POLICY "Admins delete store files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id IN ('store-images','product-images','store-media','order-receipts') AND (select public.is_admin((select auth.uid()))));
INSERT INTO public.store_settings DEFAULT VALUES;
INSERT INTO public.loyalty_settings DEFAULT VALUES;
INSERT INTO public.currencies (code,name,symbol,rate,is_default,sort_order) VALUES ('YER','ريال يمني','ر.ي',1,true,1);
