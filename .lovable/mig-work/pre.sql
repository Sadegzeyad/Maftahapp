CREATE TYPE public.app_role AS ENUM ('admin','user','super_admin','editor','viewer','editor_add_only');
CREATE TYPE public.order_status AS ENUM ('new','reviewing','confirmed','processing','shipped','completed','cancelled','ready','delivered','returned','no_contact','on_hold');
CREATE SEQUENCE public.orders_order_number_seq START 1001;
CREATE SEQUENCE public.invoices_invoice_number_seq START 1001;
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
