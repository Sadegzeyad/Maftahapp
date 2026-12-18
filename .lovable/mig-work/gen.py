import re
t=open('git-stream-ease-main/src/integrations/supabase/types.ts').read()
pub=t[t.find('  public: {'):]
tables=pub[pub.find('Tables: {'):pub.find('    Views: {')]
SKIP={'whatsapp_outbound_attempts','whatsapp_webhook_events','whatsapp_message_statuses','suppliers','abandoned_carts','ad_drafts','app_settings','drive_media_operations'}
UUIDCOLS={'user_id','account_id','owner_id','created_by','actor_id','product_id','order_id','used_order_id','option_value_id','color_id','option_id','influencer_id','coupon_id','reward_id','category_id','brand_id','parent_id'}
INT={'sort_order','stock','quantity','points','order_number','invoice_number','rating','streak','pending_points','max_points','min_redeem_points','points_required','points_spent','points_awarded','points_used','commission_points','grid_columns','banner_lighting','max_uses','used_count','coupon_expiry_days','daily_grace_days','daily_max_points','daily_start_points','expiry_months','referral_invitee_points','referral_referrer_points'}
BOOLDEF={'is_active':'true','is_visible':'true','status':'true','delivery_enabled':'true','swatch_enabled':'true','wa_include_location':'true','show_labels':'true','is_available':'true','allow_partial_redeem':'true','expiry_notify':'true'}
NUMDEF={'rate':'1','currency_rate':'1','rating':'5','quantity':'1','banner_lighting':'75','grid_columns':'2','commission_percent':'10','amount_per_point':'1000','point_value':'1','delivery_default_fee':'2000','coupon_expiry_days':'30','expiry_months':'12','daily_start_points':'1','daily_max_points':'7','daily_grace_days':'1','min_redeem_points':'100','referral_commission_percent':'5'}
TD={('*','status'):"'active'",('orders','payment_status'):"'unpaid'",('invoices','payment_status'):"'unpaid'",('affiliate_earnings','status'):"'pending'",('affiliate_withdrawals','status'):"'pending'",('loyalty_coupons','status'):"'available'",('*','currency'):"'YER'",('*','currency_label'):"'ر.ي'",('*','base_currency'):"'YER'",('*','discount_type'):"'percent'",('*','placement'):"'home'",('categories','kind'):"'manual'",('*','store_name'):"'إيهاب ستور'",('*','payout_method'):"'bank'",('*','group'):"'general'",('loyalty_transactions','type'):"'earn'",('*','header_layout'):"'right'",('*','fab_mode'):"'combined'",('*','card_style'):"'default'",('*','brand_text_color'):"'#000000'",('*','swatch_shape'):"'circle'",('*','swatch_size'):"'md'",('*','family'):"'other'",('*','hex_code'):"'#000000'",('*','refund_policy'):"'reverse'",('*','expiry_basis'):"'earned'",('*','daily_after_max'):"'reset'",('*','nav_position'):"'bottom'",('*','nav_style'):"'default'",('*','radius'):"'0.75rem'",('*','primary_color'):"'#000000'",('*','accent_color'):"'#000000'",('*','background_color'):"'#ffffff'",('*','foreground_color'):"'#000000'",('*','card_color'):"'#ffffff'"}
JD={'addresses':"'[]'",'nav_items':"'[]'",'items':"'[]'"}
out=[];fks=[];idx=[]
for m in re.finditer(r'\n      (\w+): \{\n        Row: \{(.*?)\n        \}\n        Insert: \{(.*?)\n        \}.*?Relationships: \[(.*?)\]\n      \}',tables,re.S):
    name,row,ins,rel=m.groups()
    if name in SKIP: continue
    opt=set(re.findall(r'(\w+)\?:',ins))
    rels=re.findall(r'columns: \["(\w+)"\].*?referencedRelation: "(\w+)".*?referencedColumns: \["(\w+)"\]',rel,re.S)
    L=[]
    for c,ty in re.findall(r'\n\s+(\w+): (.+)',row):
        nl=' | null' in ty; ty=ty.replace(' | null','')
        if c=='id':
            L.append("id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE" if name=='profiles' else "id uuid PRIMARY KEY DEFAULT gen_random_uuid()"); continue
        if 'Enums' in ty: pt='public.'+re.search(r'\["(\w+)"\]$',ty).group(1)
        elif ty=='string': pt='uuid' if c in UUIDCOLS else 'timestamptz' if (c.endswith('_at') or c=='free_delivery_until') else 'date' if c=='day' else 'text'
        elif ty=='number': pt='integer' if c in INT else 'numeric'
        elif ty=='boolean': pt='boolean'
        elif ty=='Json': pt='jsonb'
        elif ty=='string[]': pt='text[]'
        d=''
        if c in opt and not nl:
            d={'timestamptz':'now()','boolean':BOOLDEF.get(c,'false'),'integer':NUMDEF.get(c,'0'),'numeric':NUMDEF.get(c,'0'),'jsonb':JD.get(c,"'{}'")+'::jsonb','text[]':"'{}'",'date':'CURRENT_DATE','uuid':'gen_random_uuid()'}.get(pt)
            if pt=='text': d=TD.get((name,c)) or TD.get(('*',c)) or "''"
            if pt.startswith('public.'): d="'new'" if c=='status' else "'user'"
        if name=='orders' and c=='order_number': d="nextval('public.orders_order_number_seq')"
        if name=='invoices' and c=='invoice_number': d="nextval('public.invoices_invoice_number_seq')"
        if name=='orders' and c=='public_token': d="replace(gen_random_uuid()::text,'-','')"
        col='"group"' if c=='group' else c
        L.append(f"{col} {pt}"+('' if nl else ' NOT NULL')+(f' DEFAULT {d}' if d else ''))
    out.append(f"CREATE TABLE public.{name} (\n  "+",\n  ".join(L)+"\n);")
    for c,rt,rc in rels:
        od='CASCADE' if c in('order_id','product_id','account_id','option_id','influencer_id','permission_name','currency_code','coupon_id') and name not in ('affiliate_earnings','coupon_redemptions','loyalty_transactions','whatsapp_messages') else 'SET NULL'
        if name=='affiliate_earnings' and c=='influencer_id': od='CASCADE'
        if name=='coupon_redemptions' and c=='coupon_id': od='CASCADE'
        if name=='loyalty_transactions' and c=='account_id': od='CASCADE'
        fks.append(f"ALTER TABLE public.{name} ADD FOREIGN KEY ({c}) REFERENCES public.{rt}({rc}) ON DELETE {od};"); idx.append(f"CREATE INDEX ON public.{name} ({c});")
open('tables.sql','w').write("\n".join(out)+"\n")
open('fks.sql','w').write("\n".join(fks+idx)+"\n")
