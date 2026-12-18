CREATE UNIQUE INDEX IF NOT EXISTS invoices_order_id_key ON public.invoices(order_id);

CREATE OR REPLACE FUNCTION public.invoices_skip_duplicate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.invoices WHERE order_id = NEW.order_id AND id <> NEW.id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_invoices_skip_duplicate ON public.invoices;
CREATE TRIGGER trg_invoices_skip_duplicate BEFORE INSERT ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_skip_duplicate();

CREATE OR REPLACE FUNCTION public.orders_create_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.invoices(order_id, customer_name, phone, subtotal, delivery_fee, discount, total, currency_label, payment_method, payment_status, issued_at)
  VALUES (NEW.id, NEW.customer_name, NEW.phone, NEW.subtotal, NEW.delivery_fee, NEW.discount, NEW.total, NEW.currency_label, NEW.payment_method, COALESCE(NEW.payment_status,'unpaid'), NEW.created_at)
  ON CONFLICT (order_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_create_invoice() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.invoices_skip_duplicate() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_orders_create_invoice ON public.orders;
CREATE TRIGGER trg_orders_create_invoice AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_create_invoice();

INSERT INTO public.invoices(order_id, customer_name, phone, subtotal, delivery_fee, discount, total, currency_label, payment_method, payment_status, issued_at)
SELECT o.id, o.customer_name, o.phone, o.subtotal, o.delivery_fee, o.discount, o.total, o.currency_label, o.payment_method, COALESCE(o.payment_status,'unpaid'), o.created_at
FROM public.orders o WHERE NOT EXISTS (SELECT 1 FROM public.invoices v WHERE v.order_id = o.id);