CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
CREATE OR REPLACE FUNCTION public.has_any_role(_uid uuid, _roles public.app_role[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL AND coalesce(auth.role(),'') <> 'service_role' THEN false
    WHEN _uid IS DISTINCT FROM auth.uid() AND coalesce(auth.role(),'') <> 'service_role'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','super_admin')) THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role = ANY(_roles)) END $$;
CREATE OR REPLACE FUNCTION public.is_staff(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin','editor','viewer','editor_add_only')) $$;
CREATE OR REPLACE FUNCTION public.is_admin(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin')) $$;
CREATE OR REPLACE FUNCTION public.can_edit(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role IN ('admin','super_admin','editor','editor_add_only')) $$;
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin(_user_id) OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role=ur.role WHERE ur.user_id=_user_id AND rp.permission_name=_permission) $$;
CREATE OR REPLACE FUNCTION public.my_permissions() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT rp.permission_name), '{}') FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role=ur.role WHERE ur.user_id=auth.uid() $$;
CREATE OR REPLACE FUNCTION public.admin_exists() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role IN ('admin','super_admin')) $$;
CREATE OR REPLACE FUNCTION public.claim_first_admin() RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$ SELECT false; $$;
REVOKE EXECUTE ON FUNCTION public.claim_first_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.has_any_role(uuid, public.app_role[]), public.is_staff(uuid), public.is_admin(uuid), public.can_edit(uuid), public.has_permission(uuid,text), public.my_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.has_any_role(uuid, public.app_role[]), public.is_staff(uuid), public.is_admin(uuid), public.can_edit(uuid), public.has_permission(uuid,text), public.my_permissions(), public.admin_exists() TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.product_rating_stats() RETURNS TABLE(product_id uuid, avg_rating numeric, review_count integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.product_id, round(avg(r.rating)::numeric,2), count(*)::int FROM public.product_reviews r WHERE r.is_approved GROUP BY r.product_id $$;
GRANT EXECUTE ON FUNCTION public.product_rating_stats() TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone) VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'phone') ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE OR REPLACE FUNCTION public.settle_influencer_order(_order uuid) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; total numeric := 0;
BEGIN
  FOR r IN SELECT * FROM public.affiliate_earnings WHERE order_id=_order AND status='pending' FOR UPDATE LOOP
    UPDATE public.affiliate_earnings SET status='settled' WHERE id=r.id;
    UPDATE public.influencers SET balance=balance+r.commission_amount, total_earned=total_earned+r.commission_amount, updated_at=now() WHERE id=r.influencer_id;
    total := total + r.commission_amount;
  END LOOP;
  RETURN total;
END $$;
CREATE OR REPLACE FUNCTION public.reverse_influencer_order(_order uuid, _fraction numeric DEFAULT 1) RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; amt numeric; total numeric := 0; f numeric := least(greatest(coalesce(_fraction,1),0),1);
BEGIN
  FOR r IN SELECT * FROM public.affiliate_earnings WHERE order_id=_order AND status IN ('pending','settled') FOR UPDATE LOOP
    amt := round(r.commission_amount * f, 2);
    IF r.status='settled' THEN
      UPDATE public.influencers SET balance=balance-amt, total_earned=greatest(total_earned-amt,0), updated_at=now() WHERE id=r.influencer_id;
    END IF;
    IF f >= 1 THEN UPDATE public.affiliate_earnings SET status='reversed' WHERE id=r.id;
    ELSE UPDATE public.affiliate_earnings SET commission_amount=commission_amount-amt WHERE id=r.id; END IF;
    total := total + amt;
  END LOOP;
  RETURN total;
END $$;
CREATE OR REPLACE FUNCTION public.request_influencer_withdrawal(_inf uuid, _amount numeric, _method text, _details text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal numeric; nid uuid;
BEGIN
  SELECT balance INTO bal FROM public.influencers WHERE id=_inf FOR UPDATE;
  IF bal IS NULL OR _amount <= 0 OR bal < _amount THEN RAISE EXCEPTION 'insufficient_balance'; END IF;
  UPDATE public.influencers SET balance=balance-_amount, updated_at=now() WHERE id=_inf;
  INSERT INTO public.affiliate_withdrawals (influencer_id, amount, payout_method, payout_details) VALUES (_inf, _amount, coalesce(_method,'bank'), _details) RETURNING id INTO nid;
  RETURN nid;
END $$;
CREATE OR REPLACE FUNCTION public.process_influencer_withdrawal(_id uuid, _status text, _notes text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record;
BEGIN
  SELECT * INTO w FROM public.affiliate_withdrawals WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR w.status <> 'pending' THEN RAISE EXCEPTION 'already_processed'; END IF;
  IF _status='rejected' THEN UPDATE public.influencers SET balance=balance+w.amount, updated_at=now() WHERE id=w.influencer_id; END IF;
  UPDATE public.affiliate_withdrawals SET status=_status, admin_notes=_notes, processed_at=now() WHERE id=_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.reverse_influencer_order(uuid, numeric), public.settle_influencer_order(uuid), public.process_influencer_withdrawal(uuid,text,text), public.request_influencer_withdrawal(uuid,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_influencer_order(uuid, numeric), public.settle_influencer_order(uuid), public.process_influencer_withdrawal(uuid,text,text), public.request_influencer_withdrawal(uuid,numeric,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.place_order_tx(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; l jsonb; acct uuid; bal integer := 0; n integer;
BEGIN
  IF p->>'client_token' IS NOT NULL THEN
    SELECT id, order_number INTO o FROM public.orders WHERE client_token = p->>'client_token';
    IF FOUND THEN RETURN jsonb_build_object('id',o.id,'order_number',o.order_number,'duplicate',true,'points_balance',0); END IF;
  END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(p->'lines') LOOP
    IF nullif(l->>'size_value_id','') IS NOT NULL THEN
      UPDATE public.product_option_values SET stock = stock - (l->>'quantity')::int WHERE id=(l->>'size_value_id')::uuid AND stock >= (l->>'quantity')::int;
      GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'OUT_OF_STOCK:%', l->>'product_name'; END IF;
    END IF;
    UPDATE public.products SET stock = stock - (l->>'quantity')::int WHERE id=(l->>'product_id')::uuid AND stock >= (l->>'quantity')::int;
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'OUT_OF_STOCK:%', l->>'product_name'; END IF;
  END LOOP;
  IF nullif(p->>'discount_coupon_id','') IS NOT NULL THEN
    UPDATE public.discount_coupons SET used_count=used_count+1 WHERE id=(p->>'discount_coupon_id')::uuid AND (max_uses IS NULL OR used_count < max_uses);
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'COUPON_EXHAUSTED'; END IF;
  END IF;
  INSERT INTO public.orders (client_token, customer_name, phone, city, district, address, notes, total, delivery_fee, subtotal, discount, payment_status, currency, currency_label, currency_rate, payment_method, receipt_url)
  VALUES (p->>'client_token', p->>'customer_name', p->>'phone', p->>'city', p->>'district', p->>'address', p->>'notes', (p->>'total')::numeric, (p->>'delivery_fee')::numeric, (p->>'subtotal')::numeric, (p->>'discount')::numeric, coalesce(p->>'payment_status','unpaid'), coalesce(p->>'currency','YER'), coalesce(p->>'currency_label',''), coalesce((p->>'currency_rate')::numeric,1), p->>'payment_method', p->>'receipt_url')
  RETURNING id, order_number INTO o;
  INSERT INTO public.order_items (order_id, product_id, product_name, price, quantity, color_name, size_name, option_value_id, sku, image)
  SELECT o.id, (x->>'product_id')::uuid, x->>'product_name', (x->>'price')::numeric, (x->>'quantity')::int, x->>'color_name', x->>'size_name', nullif(x->>'size_value_id','')::uuid, x->>'sku', x->>'image' FROM jsonb_array_elements(p->'lines') x;
  IF nullif(p->>'loyalty_coupon_id','') IS NOT NULL THEN
    UPDATE public.loyalty_coupons SET status='used', used_order_id=o.id, updated_at=now() WHERE id=(p->>'loyalty_coupon_id')::uuid AND status='available';
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN RAISE EXCEPTION 'COUPON_USED'; END IF;
  END IF;
  IF nullif(p->>'discount_coupon_id','') IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (coupon_id, code, order_id, order_number, order_total, discount_amount, customer_name, customer_phone)
    VALUES ((p->>'discount_coupon_id')::uuid, p->>'coupon_code', o.id, o.order_number, (p->>'total')::numeric, (p->>'discount')::numeric, p->>'customer_name', p->>'phone');
  END IF;
  IF coalesce((p->>'loyalty_active')::boolean,false) AND coalesce((p->>'loyalty_points')::int,0) > 0 AND p->>'loyalty_phone' IS NOT NULL THEN
    INSERT INTO public.loyalty_accounts (phone, customer_name) VALUES (p->>'loyalty_phone', p->>'customer_name') ON CONFLICT (phone) DO UPDATE SET updated_at=now() RETURNING id INTO acct;
    UPDATE public.loyalty_accounts SET pending_points=pending_points+(p->>'loyalty_points')::int WHERE id=acct RETURNING points INTO bal;
    INSERT INTO public.loyalty_transactions (account_id, order_id, order_number, points, type, description) VALUES (acct, o.id, o.order_number, (p->>'loyalty_points')::int, 'pending', 'نقاط طلب');
  END IF;
  RETURN jsonb_build_object('id',o.id,'order_number',o.order_number,'duplicate',false,'points_balance',coalesce(bal,0));
END $$;
REVOKE ALL ON FUNCTION public.place_order_tx(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_tx(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.orders_commission_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('cancelled','returned') THEN PERFORM public.reverse_influencer_order(NEW.id, 1);
    ELSIF NEW.status IN ('delivered','completed') THEN PERFORM public.settle_influencer_order(NEW.id); END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_commission_sync() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_orders_commission_sync AFTER UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_commission_sync();
CREATE OR REPLACE FUNCTION public.guard_category_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.commission_percent IS DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.commission_percent ELSE NULL END)
     AND coalesce(auth.role(),'') <> 'service_role' AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only administrators can change commission rates';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_category_commission() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guard_category_commission BEFORE INSERT OR UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.guard_category_commission();
