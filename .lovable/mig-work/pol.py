import re
sql=open('tables.sql').read()
tabs=re.findall(r'CREATE TABLE public\.(\w+) \((.*?)\n\);',sql,re.S)
PUBLIC={'banners','brands','categories','currencies','delivery_zones','payment_methods','product_categories','product_colors','product_option_values','product_options','product_prices','products','store_settings','testimonials','themes','loyalty_settings','loyalty_rewards','permissions'}
S="(select public.is_staff((select auth.uid())))"; E="(select public.can_edit((select auth.uid())))"; A="(select public.is_admin((select auth.uid())))"
o=[]
def crud(t,ins,upd,dele):
    for cmd,cl in (('INSERT',f'WITH CHECK ({ins})'),('UPDATE',f'USING ({upd}) WITH CHECK ({upd})'),('DELETE',f'USING ({dele})')):
        o.append(f'CREATE POLICY "Staff {cmd.lower()} {t}" ON public.{t} FOR {cmd} TO authenticated {cl};')
for t,body in tabs:
    if 'updated_at timestamptz' in body: o.append(f"CREATE TRIGGER {t}_updated_at BEFORE UPDATE ON public.{t} FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();")
    o.append(f"GRANT SELECT, INSERT, UPDATE, DELETE ON public.{t} TO authenticated; GRANT ALL ON public.{t} TO service_role; ALTER TABLE public.{t} ENABLE ROW LEVEL SECURITY;")
    if t in PUBLIC:
        if t=='products': o.append("GRANT SELECT (id,brand_id,category_id,created_at,description,discount_price,images,ingredients,is_bestseller,is_featured,name,price,sku,slug,status,stock,updated_at,usage_instructions) ON public.products TO anon;")
        else: o.append(f"GRANT SELECT ON public.{t} TO anon;")
        o.append(f'CREATE POLICY "Anyone reads {t}" ON public.{t} FOR SELECT TO anon, authenticated USING (true);')
        w = A if t in ('permissions','loyalty_settings','store_settings','currencies','payment_methods') else E
        crud(t,w,w,w)
    elif t=='profiles':
        o.append(f'CREATE POLICY "Own or staff read profile" ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()) OR {S});')
        o.append('CREATE POLICY "Own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = (select auth.uid()));')
        o.append(f'CREATE POLICY "Own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid()) OR {A}) WITH CHECK (id = (select auth.uid()) OR {A});')
    elif t=='user_roles':
        SA="(select public.has_role((select auth.uid()),'super_admin'))"
        o.append(f'CREATE POLICY "Own or admin read roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR {A});')
        o.append(f'CREATE POLICY "Super admins add roles" ON public.user_roles FOR INSERT TO authenticated WITH CHECK ({SA});')
        o.append(f'CREATE POLICY "Super admins remove roles" ON public.user_roles FOR DELETE TO authenticated USING ({SA});')
    elif t=='product_reviews':
        o.append("GRANT SELECT ON public.product_reviews TO anon;")
        o.append('CREATE POLICY "Anyone reads approved reviews" ON public.product_reviews FOR SELECT TO anon USING (is_approved);')
        o.append(f'CREATE POLICY "Read approved or own reviews" ON public.product_reviews FOR SELECT TO authenticated USING (is_approved OR user_id = (select auth.uid()) OR {S});')
        o.append('CREATE POLICY "Signed in write review" ON public.product_reviews FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND is_approved = false);')
        o.append(f'CREATE POLICY "Own or staff update review" ON public.product_reviews FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) OR {E}) WITH CHECK ({E} OR (user_id = (select auth.uid()) AND is_approved = false));')
        o.append(f'CREATE POLICY "Own or staff delete review" ON public.product_reviews FOR DELETE TO authenticated USING (user_id = (select auth.uid()) OR {E});')
    elif t=='orders':
        o.append(f'CREATE POLICY "Own or staff read orders" ON public.orders FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR {S});')
        o.append(f'CREATE POLICY "Staff update orders" ON public.orders FOR UPDATE TO authenticated USING ({E}) WITH CHECK ({E});')
        o.append(f'CREATE POLICY "Admins delete orders" ON public.orders FOR DELETE TO authenticated USING ({A});')
    elif t=='order_items':
        o.append(f'CREATE POLICY "Own or staff read items" ON public.order_items FOR SELECT TO authenticated USING ({S} OR order_id IN (select id from public.orders where user_id = (select auth.uid())));')
        o.append(f'CREATE POLICY "Staff update items" ON public.order_items FOR UPDATE TO authenticated USING ({E}) WITH CHECK ({E});')
        o.append(f'CREATE POLICY "Admins delete items" ON public.order_items FOR DELETE TO authenticated USING ({A});')
    elif t=='influencers':
        o.append(f'CREATE POLICY "Own or staff read influencer" ON public.influencers FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR {S});')
        crud(t,A,A,A)
    elif t in ('affiliate_earnings','affiliate_withdrawals'):
        o.append(f'CREATE POLICY "Own or staff read {t}" ON public.{t} FOR SELECT TO authenticated USING ({S} OR influencer_id IN (select id from public.influencers where user_id = (select auth.uid())));')
        o.append(f'CREATE POLICY "Admins update {t}" ON public.{t} FOR UPDATE TO authenticated USING ({A}) WITH CHECK ({A});')
    elif t=='site_settings':
        o.append("GRANT SELECT ON public.site_settings TO anon;")
        o.append('''CREATE POLICY "Anyone reads public settings" ON public.site_settings FOR SELECT TO anon USING ("group" NOT IN ('meta','backup','internal','notifications','secrets') AND key NOT ILIKE '%token%' AND key NOT ILIKE '%secret%');''')
        o.append(f'''CREATE POLICY "Read public settings or staff" ON public.site_settings FOR SELECT TO authenticated USING (("group" NOT IN ('meta','backup','internal','notifications','secrets') AND key NOT ILIKE '%token%' AND key NOT ILIKE '%secret%') OR {S});''')
        crud(t,E,E,A)
    else:
        o.append(f'CREATE POLICY "Staff read {t}" ON public.{t} FOR SELECT TO authenticated USING ({S});')
        crud(t,E,E,A)
open('policies.sql','w').write("\n".join(o)+"\n")
