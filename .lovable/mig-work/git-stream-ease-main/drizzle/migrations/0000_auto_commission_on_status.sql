CREATE OR REPLACE FUNCTION public.orders_commission_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('cancelled','returned') THEN
      PERFORM public.reverse_influencer_order(NEW.id, 1);
    ELSIF NEW.status IN ('delivered','completed') THEN
      PERFORM public.settle_influencer_order(NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.orders_commission_sync() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_orders_commission_sync ON public.orders;
CREATE TRIGGER trg_orders_commission_sync AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_commission_sync();
REVOKE EXECUTE ON FUNCTION public.reverse_influencer_order(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.settle_influencer_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_influencer_withdrawal(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.request_influencer_withdrawal(uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_first_admin() FROM PUBLIC, anon;