# مرجع قاعدة البيانات وإدارة التحديثات (Ehab Store)

يمثل هذا المجلد **المصدر المرجعي الموحّد (Single Source of Truth)** لمخطط قاعدة البيانات (PostgreSQL / Supabase) وكافة التعديلات المطبّقة والمستقبلية، وذلك دون المساس بالمجلدات المُدارة آليًا (`supabase/migrations/` أو `drizzle/`).

## هيكل المجلد

- `schema.sql` — المخطط الكامل المحدّث لجميع الجداول (47 جدولًا)، الأنواع (Enums)، التسلسلات (Sequences)، القيود، الفهارس، الدوال (21 RPC)، مع تصنيف واضح لحالة كل جدول.
- `updates/001_p0_p1_integrity_and_security.sql` — حزمة إصلاحات **P0 + P1** الجاهزة للتنفيذ المباشر في Supabase SQL Editor (قابلة لإعادة التشغيل بأمان).
- `updates/002_batch_a_receipts_and_unique_numbers.sql` — الدفعة A: حجب إيصالات `store-images/receipts/%` وفك تكرار الطلبات والفواتير.
- `updates/003_batch_b_security_singleton_archive.sql` — الدفعة B: تضييق `site_settings`، دالة `can_modify`، توحيد صفوف الإعدادات، وأرشفة الطلبات.
- `updates/004_batch_c_d_checks_and_cleanup.sql` — الدفعتان C و D: تفعيل/تحقق جميع قيود `CHECK` الثمانية، إزالة فهرسي `invoices(order_id)` المكررين، وتنظيف رموز `meta_oauth_state_meta_*` المنتهية.
- `updates/005_phase2_b1_indexes_fks_triggers.sql` — المرحلة 2 (الدفعة 1 — `M1`, `M2`, `M3`): 10 فهارس أداء ناقصة، 3 مفاتيح أجنبية نحو `auth.users`، وربط Triggers إنشاء الملف الشخصي وتحديث `updated_at`.
- `updates/006_phase2_b2_permissions_and_audit.sql` — المرحلة 2 (الدفعة 2 — `M4`, `M5`, `M6`): حماية الفواتير بـ `ON DELETE RESTRICT`، فصل `can_insert()` وإخراج `editor_add_only` من `can_edit()`، وجعل `admin_audit_log` للإضافة فقط.
- `updates/007_phase2_b3_stock_trigger_and_atomic_loyalty.sql` — المرحلة 2 (الدفعة 3 — `M7`, `M8`): تريجر إرجاع/إعادة خصم المخزون عند تغيير حالة الطلب، ودالتا `confirm_order_points` و`cancel_order_points` الذريتان.
- `updates/008_phase2_b4_loyalty_reconcile_and_orphans.sql` — المرحلة 2 (الدفعة 4 — `D1`, `D2`): تسوية رصيدي الولاء مع لقطة تراجع في `loyalty_balance_fixes`، وأرشفة `user_id` للطلبات الـ 12 في `legacy_user_id` مع تفعيل قيد `orders_user_id_fkey`.
- `updates/009_phase2_auth_users_backup_rpcs.sql` — المرحلة 2 (الإصدار `v1.9.0`): دوال `export_auth_users_backup` و`import_auth_users_backup` المحمية بـ `service_role` لتصدير واستيراد جدول `auth.users` بالأعمدة الثمانية المطابقة واستعادة الهويات وإعادة ربط `legacy_user_id`.
- `updates/TEMPLATE_future_update.sql` — القالب القياسي المعتمد لإضافة أي تحديث مستقبلي في قاعدة البيانات.

## تصنيف حالة الجداول داخل `schema.sql`

- **`[ACTIVE]`**: جدول نشط ومستخدم مباشرة من واجهات أو دوال التطبيق.
- **`[SQL-INTERNAL]`**: جدول يُستخدم داخليًا من قِبل دوال SQL / RLS / Webhooks ولا يُستدعى مباشرة عبر `.from()` من الواجهة.
- **`[INACTIVE-OPTIONAL]`**: جدول مُبقى عليه دون حذف للحفاظ على التوافق والأرشفة، لكنه غير نشط حاليًا في الكود التشغيلي (مثل `developer_commissions`، `loyalty_checkins`، `app_settings`).

---

## دليل إضافة أي تحديث مستقبلي لقاعدة البيانات

عند الحاجة لإضافة جدول جديد أو عمود أو قيد أو دالة مستقبلاً (مثل `media_assets` لـ Cloudflare R2 أو `order_status_history`):

1. انسخ القالب `updates/TEMPLATE_future_update.sql` إلى ملف جديد بالرقم التسلسلي التالي، مثل:
   - `updates/002_cloudflare_r2_media_assets.sql`
   - `updates/003_order_status_history.sql`
2. التزم دائمًا بقواعد الأمان وقابلية إعادة التشغيل (**Idempotent**):
   - استخدم `CREATE TABLE IF NOT EXISTS` و `ADD COLUMN IF NOT EXISTS` و `CREATE INDEX IF NOT EXISTS`.
   - غلّف القيود (`FOREIGN KEY` / `CHECK` / `UNIQUE`) داخل كتل `DO $$ ... END $$;` للتحقق من عدم وجودها مسبقًا.
   - نفّذ التحديث داخل معاملة ذرية `BEGIN; ... COMMIT;`.
   - فعّل `ENABLE ROW LEVEL SECURITY` وأضف سياسات RLS صريحة لكل جدول جديد.
3. انسخ محتوى ملف التحديث الجديد ونفّذه في **Supabase SQL Editor**.
4. عكس التغيير نفسه في `schema.sql` ليبقى المخطط المرجعي مطابقًا 100% للقاعدة الحية.
5. أضف سطرًا جديدًا في جدول **سجل التغييرات (CHANGELOG)** أدناه.
6. إذا كان الجدول الجديد يحتوي على بيانات تجارية مهمة، أضفه إلى `BACKUP_TABLES` و `IMPORT_TIER_LEVELS` في طبقة النسخ الاحتياطي.

---

## سجل التغييرات (Database Changelog)

| الإصدار | التاريخ | الملف | الملخص | الحالة في القاعدة |
| :--- | :--- | :--- | :--- | :--- |
| `v1.0.0` | 2026-12-10 | `schema.sql` | توثيق خط الأساس الكامل (47 جدولًا، 2 Enum، 2 Sequence، 19 RPC) وتصنيف الجداول غير النشطة. | مرجع معتمد |
| `v1.1.0` | 2026-12-10 | `updates/001_p0_p1_integrity_and_security.sql` | إصلاحات P0 + P1: إصلاح FK حذف الأقسام (`product_categories`)، حماية السجلات المالية (`order_items`, `affiliate_earnings`, `coupon_redemptions`)، إصلاح `guard_category_commission()`، تحصين RLS، إنشاء دالة `dashboard_stats(p_days)`، إضافة FKs وقيود CHECK وفهرس `invoices(order_id)` الفريد. | جاهز للتنفيذ في SQL Editor |
| `v1.2.0` | 2026-12-11 | `updates/002_batch_a_receipts_and_unique_numbers.sql` | الدفعة A (`[1]`, `[2]`): حجب القراءة العامة عن `store-images/receipts/%`، إضافة `legacy_order_number` و`legacy_invoice_number`، فك تكرار الطلبات (10) والفواتير (10) بأرقام مستقلة مع مزامنة الجداول التابعة، وإنشاء فهارس `UNIQUE` على `order_number` و`invoice_number`. | مُطبَّق ومُتحقَّق منه |
| `v1.3.0` | 2026-12-11 | `updates/003_batch_b_security_singleton_archive.sql` | الدفعة B (`[3]`, `[5]`, `[6]`): تضييق سياسات `site_settings`، إنشاء دالة `can_modify` وفصل صلاحية `editor_add_only` عن `UPDATE`، توحيد `store_settings` و`loyalty_settings` بصف واحد وفهرس Singleton بعد أرشفة الصفين القديمين، وإضافة أرشفة الطلبات (`archived_at`, `archived_by`) وتحديث `dashboard_stats`. | مُطبَّق ومُتحقَّق منه |
| `v1.4.0` | 2026-12-11 | `updates/004_batch_c_d_checks_and_cleanup.sql` | الدفعتان C و D (`[9]`, `[10]`): التحقق من وتفعيل جميع قيود `CHECK` السبعة القائمة وإضافة قيد `products_discount_price_valid_chk`، إسقاط فهرسي `invoices(order_id)` المكررين مع الإبقاء على `invoices_order_id_key`، وتنظيف 69 صفًا منتهيًا من `meta_oauth_state_meta_*` مع التوثيق في `admin_audit_log`. | مُطبَّق ومُتحقَّق منه |
| `v1.5.0` | 2026-12-11 | `updates/005_phase2_b1_indexes_fks_triggers.sql` | المرحلة 2 — الدفعة 1 (`M1`, `M2`, `M3`): إضافة 10 فهارس ناقصة، 3 مفاتيح أجنبية لـ `user_id` (`product_reviews`, `abandoned_carts`, `influencers NOT VALID`)، وربط `on_auth_user_created` و`set_updated_at` على `app_settings` و`drive_media_operations`. | جاهز للتنفيذ في SQL Editor |
| `v1.6.0` | 2026-12-11 | `updates/006_phase2_b2_permissions_and_audit.sql` | المرحلة 2 — الدفعة 2 (`M4`, `M5`, `M6`): تحويل `invoices_order_id_fkey` إلى `ON DELETE RESTRICT`، إنشاء `can_insert()` وإخراج `editor_add_only` من `can_edit()`، وتحصين `admin_audit_log` للإضافة فقط (إسقاط سياسات `UPDATE`/`DELETE` + `REVOKE`). | جاهز للتنفيذ في SQL Editor |
| `v1.7.0` | 2026-12-11 | `updates/007_phase2_b3_stock_trigger_and_atomic_loyalty.sql` | المرحلة 2 — الدفعة 3 (`M7`, `M8`): تريجر `trg_orders_stock_sync` لإرجاع وإعادة خصم المخزون مطابقًا لـ `place_order_tx`، ودالتا `confirm_order_points` و`cancel_order_points` الذريتان للولاء. | جاهز للتنفيذ في SQL Editor |
| `v1.8.0` | 2026-12-11 | `updates/008_phase2_b4_loyalty_reconcile_and_orphans.sql` | المرحلة 2 — الدفعة 4 (`D1`, `D2`): تسوية رصيدي الولاء (`967772270097` و`967779771624`) مع حفظ لقطة التراجع في `loyalty_balance_fixes`، وحفظ معرّفات الطلبات الـ 12 اليتيمة في `legacy_user_id` ثم تفعيل `VALIDATE CONSTRAINT orders_user_id_fkey`. | جاهز للتنفيذ في SQL Editor |
| `v1.9.0` | 2026-12-12 | `updates/009_phase2_auth_users_backup_rpcs.sql` | المرحلة 2 — النسخ الاحتياطي للحسابات: دالتا `export_auth_users_backup()` و`import_auth_users_backup(...)` للأعمدة الثمانية المطابقة لـ `auth.users` مع استعادة الهويات والملفات وإعادة ربط `legacy_user_id`. | جاهز للتنفيذ في SQL Editor |
