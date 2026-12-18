alter table public.orders
  add column if not exists advertising_consent boolean not null default false,
  add column if not exists advertising_consent_at timestamptz,
  add column if not exists advertising_consent_text text,
  add column if not exists meta_capi_sent_at timestamptz;
