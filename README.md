# ايهاب

/skill:migrate-external-project Source: code archive. Migrate the attached project into Lovable.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://commerce-ehab.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/8a244be7-e230-4165-890c-0cb877d35de9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## متغيرات الخادم للتطوير المحلي وVercel

للتطوير المحلي خارج بيئة Lovable المُدارة، أضف القيم الحقيقية إلى `.env` محلياً ولا ترفع الملف إلى Git. في Lovable تُدار هذه القيم تلقائياً ولا تحتاج إلى نسخ أي مفتاح سري إلى المشروع.

المتغيرات المطلوبة على الخادم:

- `SUPABASE_URL`، ويمكن استخدام `VITE_SUPABASE_URL` كبديل للعنوان فقط.
- `SUPABASE_PUBLISHABLE_KEY`، وبدائله `VITE_SUPABASE_PUBLISHABLE_KEY` ثم `VITE_SUPABASE_ANON_KEY`.
- `SUPABASE_SERVICE_ROLE_KEY` للعمليات الإدارية والطلبات وتوقيع الإيصالات. يُقبل `SUPABASE_SECRET_KEY` كبديل على الخادم فقط.
- `VITE_SUPABASE_URL` و`VITE_SUPABASE_PUBLISHABLE_KEY` للواجهة الأمامية؛ هما قيمتان عامتان وليستا مفتاحاً إدارياً.

**لا تستخدم بادئة `VITE_` مع `SUPABASE_SERVICE_ROLE_KEY` نهائياً.** أي متغير بهذه البادئة قد يدخل حزمة المتصفح ويُسرّب المفتاح.

على Vercel: افتح **Project Settings → Environment Variables**، أضف `SUPABASE_URL` و`SUPABASE_PUBLISHABLE_KEY` و`SUPABASE_SERVICE_ROLE_KEY` ومتغيرات الواجهة العامة لبيئات Production وPreview وDevelopment حسب الحاجة، ثم أعد النشر. أمر البناء هو `npm run build`، ويختار إعداد المشروع حزمة Vercel تلقائياً عند وجود `VERCEL=1`. لم تُختبر عملية نشر Vercel الفعلية من هذا المستودع.
