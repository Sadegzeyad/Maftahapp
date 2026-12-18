export type MetaActionEntry = { action_type: string; value: string };

export type MetaInsight = {
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  inline_link_clicks?: string;
  clicks?: string;
  cpc?: string;
  cpm?: string;
  ctr?: string;
  date_start?: string;
  date_stop?: string;
  campaign_id?: string;
  campaign_name?: string;
  actions?: MetaActionEntry[];
  action_values?: MetaActionEntry[];
  purchase_roas?: MetaActionEntry[];
};

export type ParsedMetaInsight = {
  empty: boolean;
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  linkClicks: number | null;
  allClicks: number | null;
  cpc: number | null;
  cpm: number | null;
  ctr: number | null;
  purchases: number | null;
  purchaseValue: number | null;
  roas: number | null;
  costPerPurchase: number | null;
  viewContent: number | null;
  addToCart: number | null;
  initiateCheckout: number | null;
  dateStart: string | null;
  campaignId: string | null;
  campaignName: string | null;
};

const toNum = (v?: string): number | null =>
  v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);

const pickAction = (items: MetaActionEntry[] | undefined, candidates: readonly string[]): number | null => {
  if (!items?.length) return null;
  for (const key of candidates) {
    const found = items.find((a) => a.action_type === key);
    if (found) return toNum(found.value);
  }
  return null;
};

const PURCHASE_KEYS = ["purchase", "offsite_conversion.fb_pixel_purchase", "omni_purchase"] as const;
const ATC_KEYS = ["add_to_cart", "offsite_conversion.fb_pixel_add_to_cart", "omni_add_to_cart"] as const;
const IC_KEYS = [
  "initiate_checkout",
  "offsite_conversion.fb_pixel_initiate_checkout",
  "omni_initiated_checkout",
] as const;
const VC_KEYS = [
  "view_content",
  "offsite_conversion.fb_pixel_view_content",
  "omni_view_content",
] as const;

export function parseMetaInsight(row?: MetaInsight): ParsedMetaInsight {
  const spend = toNum(row?.spend);
  const purchases = pickAction(row?.actions, PURCHASE_KEYS);
  const purchaseValue = pickAction(row?.action_values, PURCHASE_KEYS);
  const explicitRoas = pickAction(row?.purchase_roas, PURCHASE_KEYS);
  const computedRoas =
    explicitRoas !== null
      ? explicitRoas
      : spend && spend > 0 && purchaseValue !== null
        ? Number((purchaseValue / spend).toFixed(2))
        : null;
  const costPerPurchase =
    spend !== null && purchases !== null && purchases > 0
      ? Number((spend / purchases).toFixed(2))
      : null;

  return {
    empty: !row,
    spend,
    impressions: toNum(row?.impressions),
    reach: toNum(row?.reach),
    frequency: toNum(row?.frequency),
    linkClicks: toNum(row?.inline_link_clicks),
    allClicks: toNum(row?.clicks),
    cpc: toNum(row?.cpc),
    cpm: toNum(row?.cpm),
    ctr: toNum(row?.ctr),
    purchases,
    purchaseValue,
    roas: computedRoas,
    costPerPurchase,
    viewContent: pickAction(row?.actions, VC_KEYS),
    addToCart: pickAction(row?.actions, ATC_KEYS),
    initiateCheckout: pickAction(row?.actions, IC_KEYS),
    dateStart: row?.date_start ?? null,
    campaignId: row?.campaign_id ?? null,
    campaignName: row?.campaign_name ?? null,
  };
}

/** Aggregates multiple insight rows (e.g., paginated chunks) into a single summary. */
export function aggregateParsedInsights(rows: ParsedMetaInsight[]): ParsedMetaInsight {
  const valid = rows.filter((r) => !r.empty);
  if (valid.length === 0) return parseMetaInsight(undefined);
  if (valid.length === 1) return valid[0]!;

  const sum = (pick: (r: ParsedMetaInsight) => number | null): number | null => {
    let seen = false;
    let total = 0;
    for (const r of valid) {
      const val = pick(r);
      if (val !== null) {
        seen = true;
        total += val;
      }
    }
    return seen ? Number(total.toFixed(4)) : null;
  };

  const spend = sum((r) => r.spend);
  const impressions = sum((r) => r.impressions);
  const reach = sum((r) => r.reach);
  const linkClicks = sum((r) => r.linkClicks);
  const allClicks = sum((r) => r.allClicks);
  const purchases = sum((r) => r.purchases);
  const purchaseValue = sum((r) => r.purchaseValue);

  return {
    empty: false,
    spend,
    impressions,
    reach,
    frequency:
      impressions !== null && reach !== null && reach > 0
        ? Number((impressions / reach).toFixed(2))
        : null,
    linkClicks,
    allClicks,
    cpc:
      spend !== null && allClicks !== null && allClicks > 0
        ? Number((spend / allClicks).toFixed(2))
        : null,
    cpm:
      spend !== null && impressions !== null && impressions > 0
        ? Number(((spend / impressions) * 1000).toFixed(2))
        : null,
    ctr:
      allClicks !== null && impressions !== null && impressions > 0
        ? Number(((allClicks / impressions) * 100).toFixed(2))
        : null,
    purchases,
    purchaseValue,
    roas:
      spend !== null && spend > 0 && purchaseValue !== null
        ? Number((purchaseValue / spend).toFixed(2))
        : null,
    costPerPurchase:
      spend !== null && purchases !== null && purchases > 0
        ? Number((spend / purchases).toFixed(2))
        : null,
    viewContent: sum((r) => r.viewContent),
    addToCart: sum((r) => r.addToCart),
    initiateCheckout: sum((r) => r.initiateCheckout),
    dateStart: null,
    campaignId: null,
    campaignName: null,
  };
}