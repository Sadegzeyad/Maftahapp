import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { inspectDriveMedia, previewDriveImage, listDriveOperations, startDriveOperation, stepDriveOperation, testIsolatedDriveImage } from '@/lib/drive-media.functions';
import { Button } from '@/components/ui/button';
import { RefreshCw, Play, Pause, Image, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { repairTargets, type RepairScope } from '@/lib/drive-media-rules';

const labels = { drive: 'قابل للاستعادة من Drive', private: 'أصل محفوظ في الخاص', public: 'أصل محفوظ في العام', thumbnail: 'المصغر فقط؛ الأصل غير متاح', none: 'بلا مصدر', healthy: 'سليم' };
const AUTO_RESUME_KEY = 'ehab_drive_auto_resume';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function DriveMediaPanel() {
  const testImage = useServerFn(testIsolatedDriveImage);
  const [testResult, setTestResult] = useState<Awaited<ReturnType<typeof testIsolatedDriveImage>> | null>(null);
  const inspect = useServerFn(inspectDriveMedia), preview = useServerFn(previewDriveImage), logs = useServerFn(listDriveOperations), start = useServerFn(startDriveOperation), step = useServerFn(stepDriveOperation);
  const qc = useQueryClient();
  const stop = useRef(false);
  const autoResumedRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('missing');
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [images, setImages] = useState<Record<string, string>>({});
  const [autoResume, setAutoResume] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(AUTO_RESUME_KEY);
    return saved !== '0';
  });

  const inv = useQuery({ queryKey: ['drive-media-inventory'], queryFn: () => inspect(), enabled: false, staleTime: 30000, refetchOnWindowFocus: false, retry: false });
  const history = useQuery({ queryKey: ['drive-media-operations'], queryFn: () => logs(), staleTime: 30000, refetchOnWindowFocus: false, retry: false });
  const refresh = async () => { const r = await inv.refetch(); if (r.error) toast.error(r.error.message); };

  async function run(kind: 'repair' | 'sync', id?: string, retry = false, scope?: RepairScope) {
    setBusy(true); stop.current = false;
    try {
      const operation = id ?? await start({ data: { kind, scope, paths: scope === 'selected' ? selected : undefined } });
      let first = true;
      let consecutiveErrors = 0;
      while (!stop.current) {
        try {
          const r = await step({ data: { id: operation, retry: first && retry } });
          first = false;
          consecutiveErrors = 0;
          await history.refetch();
          if (r.status !== 'paused') {
            toast(r.status === 'completed' ? 'اكتملت العملية بنجاح' : `نتيجة جزئية — فشل ${r.failed}`);
            break;
          }
        } catch (stepErr) {
          consecutiveErrors += 1;
          if (consecutiveErrors >= 3 || stop.current) {
            throw stepErr;
          }
          toast(`انقطاع مؤقت؛ جاري إعادة المحاولة تلقائياً (${consecutiveErrors}/3)…`);
          await sleep(1500 * consecutiveErrors);
        }
      }
      if (stop.current) toast('تم الإيقاف المؤقت — التقدم محفوظ ويمكن الاستئناف في أي وقت');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'فشلت العملية'); }
    finally { setBusy(false); await qc.invalidateQueries({ queryKey: ['drive-media-operations'] }); if (inv.data) await refresh(); }
  }

  const resumableSync = history.data?.find((op) => {
    if (op.kind !== 'sync' || op.status !== 'paused') return false;
    const st = op.state as { remaining?: number; rows?: unknown[] } | null;
    return Boolean(st && Array.isArray(st.rows) && Number(st.remaining ?? 0) > 0);
  });

  useEffect(() => {
    if (!autoResume || busy || autoResumedRef.current || !resumableSync) return;
    autoResumedRef.current = true;
    void run('sync', resumableSync.id, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoResume, busy, resumableSync?.id]);

  const toggleAutoResume = (checked: boolean) => {
    setAutoResume(checked);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTO_RESUME_KEY, checked ? '1' : '0');
    }
  };

  const data = inv.data; const rows = (data?.rows ?? []).filter(r => r.path.toLowerCase().includes(search.toLowerCase()) && r.required && (filter === 'all' || r.issue === filter)); const eligible = repairTargets(data?.rows ?? [], 'selected', selected); const pages = Math.max(1, Math.ceil(rows.length / 20)); const current = Math.min(page, pages - 1);
  return <section className="space-y-4 border-b border-border pb-6" dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">جرد صور Google Drive وإصلاح النسخ</h2><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><input type="checkbox" checked={autoResume} onChange={(e) => toggleAutoResume(e.target.checked)} className="h-3.5 w-3.5" />استئناف تلقائي عند فتح الصفحة</label><Button variant="outline" disabled={busy || inv.isFetching} onClick={refresh}><RefreshCw className={inv.isFetching ? 'animate-spin' : ''}/>إعادة فحص</Button></div></div>
    {resumableSync && !busy && (() => {
      const st = resumableSync.state as { expected?: number; checked?: number; remaining?: number };
      return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
        <div>
          <p className="font-bold text-foreground">توجد عملية مزامنة صور متوقفة ومحفوظة على الخادم</p>
          <p className="text-muted-foreground">تم فحص {st.checked ?? 0} من {st.expected ?? 0} — المتبقي {st.remaining ?? 0} صورة. عند ربط رابط الجدولة في تبويب «الجدولة التلقائية» تُستكمل هذه العملية في الخلفية حتى عند إغلاق المتصفح.</p>
        </div>
        <Button size="sm" onClick={() => run('sync', resumableSync.id, false)}><Play className="h-3.5 w-3.5" />استئناف من حيث توقفت</Button>
      </div>;
    })()}
    <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { setTestResult(await testImage()); toast.success('استُعيدت صورة اختبار وطابقت نسختها العامة الأصل'); } catch (e) { toast.error(e instanceof Error ? e.message : 'فشل الاختبار'); } finally { setBusy(false); } }}>اختبار صورة معزولة من Drive</Button>
    {testResult && <output data-testid="isolated-drive-result" className="block break-all text-xs" data-path={testResult.path} data-product={testResult.productRef} data-product-id={testResult.productId}>نسخة اختبار منفصلة: {testResult.bytes} بايت — الخاص والعام متطابقان — لم يتغير المنتج</output>}
    {inv.error && <p role="alert" className="text-destructive">فشل الجرد؛ لا يمكن تأكيد غياب أي ملف: {inv.error.message}</p>}
    {data && <><div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4"><div>صور Drive: <b>{data.images}</b></div><div>ملفات أخرى: <b>{data.other}</b></div><div>حجم الملفات: <b>{(data.bytes / 1048576).toFixed(2)} MB</b></div><div>المتاح: <b>{data.availableBytes === null ? 'غير معروف' : `${(data.availableBytes / 1073741824).toFixed(2)} GB`}</b></div><div>الخاص: {data.privateCount}</div><div>العام: {data.publicCount}</div><div>المطلوبة: <b>{data.summary.total}</b></div><div>سليمة: <b>{data.summary.healthy}</b></div><div>ناقصة الأصل: <b>{data.summary.missing}</b></div><div>بدائل قديمة: <b>{data.summary.alternative}</b></div><div>ناقصة العام: <b>{data.summary.public}</b></div><div>بلا أصل للاستعادة: <b>{data.summary.unavailable}</b></div></div><p className="text-xs text-muted-foreground">آخر فحص: {new Date(data.checkedAt).toLocaleString('ar')} — {data.folder ? 'المجلد موجود' : 'المجلد غير موجود'}</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setShow(!show)}><Image/>صور المتجر المطلوبة ({data.summary.total})</Button>{(['missing', 'alternative', 'public'] as const).map(scope => <Button key={scope} variant="outline" disabled={busy || !repairTargets(data.rows, scope).length} onClick={() => run('repair', undefined, false, scope)}><Copy/>{scope === 'missing' ? 'استعادة النواقص' : scope === 'alternative' ? 'استعادة أصول البدائل' : 'إكمال العام'} ({repairTargets(data.rows, scope).length})</Button>)}<Button disabled={busy || !repairTargets(data.rows, 'all').length} onClick={() => run('repair', undefined, false, 'all')}><Copy/>استعادة كل صور Drive ({repairTargets(data.rows, 'all').length})</Button><Button disabled={busy || !eligible.length} onClick={() => run('repair', undefined, false, 'selected')}><Copy/>استعادة المحدد ({eligible.length})</Button><Button variant="outline" disabled={busy} onClick={() => run('sync')}><Play/>مزامنة الجديد والمحدث</Button>{busy && <Button variant="destructive" onClick={() => { stop.current = true; }}><Pause/>إيقاف بين الدفعات</Button>}</div>
    {show && <><div className="flex flex-wrap gap-2"><input aria-label="بحث الصور" placeholder="بحث بالمسار أو الاسم" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} className="min-w-0 flex-1 rounded border border-border bg-background p-2"/><select aria-label="حالة المصدر" className="rounded border border-border bg-background p-2" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}><option value="all">كل الحالات</option><option value="missing">ناقصة الأصل</option><option value="alternative">بدائل قديمة</option><option value="public">ناقصة العام</option><option value="healthy">سليمة</option></select></div><div className="overflow-x-auto"><table className="w-full text-right text-xs"><thead><tr className="border-b border-border"><th className="p-2">تحديد</th><th className="p-2">الصورة / المسار</th><th>التاريخ</th><th>المصدر</th><th>الخاص / العام</th></tr></thead><tbody>{rows.slice(current * 20, current * 20 + 20).map(row => { const f = data.files.find(f => f.id === row.fileId); return <tr key={row.path} className="border-b border-border"><td className="p-2"><input type="checkbox" aria-label={`تحديد ${row.path}`} disabled={busy || !repairTargets([row], 'selected', [row.path]).length} checked={selected.includes(row.path)} onChange={e => setSelected(v => e.target.checked ? [...v, row.path] : v.filter(p => p !== row.path))}/></td><td className="p-2"><div className="flex items-center gap-2">{images[row.path] ? <img src={images[row.path]} alt={f?.name ?? row.path} className="h-12 w-12 object-contain"/> : row.fileId ? <Button size="icon" variant="ghost" aria-label={`معاينة ${row.path}`} onClick={async () => { try { const url = await preview({ data: { id: row.fileId ?? '' } }); setImages(v => ({ ...v, [row.path]: url })); } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر العرض'); } }}><Image/></Button> : null}<span className="max-w-64 break-all" dir="ltr">{f?.name}<br/>{row.path}</span></div></td><td>{f?.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('ar') : '—'}</td><td>{labels[row.source]}{row.error && <p className="text-destructive">{row.error}</p>}</td><td>{row.privateOK ? '✓' : '—'} / {row.publicOK ? '✓' : '—'}</td></tr>; })}</tbody></table></div><div className="flex items-center justify-between"><Button variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>السابق</Button><span>{current + 1} / {pages}</span><Button variant="outline" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>التالي</Button></div></>}
    <div className="border-t border-border pt-3"><Button variant="outline" disabled onClick={() => {}}>إعادة بناء نسخة صور Drive</Button><p className="mt-2 text-xs text-muted-foreground">غير متاحة حتى التحقق من نسخة بديلة لكل ملف واختبار مجلد تجريبي؛ لم تُنقل أي صور إلى السلة.</p></div></>}
    <h3 className="font-bold">سجل العمليات</h3>{history.error && <p className="text-destructive">تعذر قراءة السجل</p>}{history.data?.map(op => { const state = op.state as any; const names: Record<string,string> = { completed: 'مكتمل', partial: 'جزئي', failed: 'فاشل', paused: 'متوقف', running: 'جارٍ' }; return <div key={op.id} className="border-b border-border py-3 text-xs"><div className="flex flex-wrap justify-between gap-2"><span>{op.kind === 'repair' ? 'إصلاح الصور' : 'مزامنة الصور'} — {names[op.status] ?? op.status} — {new Date(op.created_at).toLocaleString('ar')}</span>{['paused','partial','failed'].includes(op.status) && Array.isArray(state.rows) && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(op.kind === 'repair' ? 'repair' : 'sync', op.id, true)}>إكمال / إعادة محاولة</Button>}</div><p>المتوقع {state.expected ?? '—'} · المفحوص {state.checked ?? 0} · الناجح {state.success ?? 0} · المتخطى {state.skipped ?? 0} · الفاشل {state.failed ?? 0} · المتبقي {state.remaining ?? '—'}</p>{state.error && <p className="text-destructive">{state.error}</p>}{state.rows?.filter((r: any) => r.error).map((r: any) => <p key={r.path} className="break-all text-destructive">{r.path}: {r.error} — الخاص {r.privateOK ? 'محفوظ' : 'غير محفوظ'} / العام {r.publicOK ? 'محفوظ' : 'غير محفوظ'}</p>)}</div>; })}
  </section>;
}