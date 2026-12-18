import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildOrderActivityLog,
  buildOrderTrackingUrl,
  canEditDeliveryNote,
  filterCustomerOrders,
  formatRelativeArabicTime,
  getOrderHistoryBucket,
  getTrackingTimelineState,
  mapEventsToStepTimestamps,
  upsertRecentTrackedOrder,
} from "../lib/order-tracking-helpers";
import { fillTemplate } from "../lib/wa-templates";

describe("getTrackingTimelineState", () => {
  it("maps each active status to the accurate 5-step index and progress", () => {
    const newOrder = getTrackingTimelineState("new");
    assert.equal(newOrder.activeIndex, 0);
    assert.equal(newOrder.progressPct, 0);
    assert.equal(newOrder.steps[0]?.state, "current");
    assert.equal(newOrder.steps[2]?.state, "upcoming");
    assert.equal(newOrder.isLiveActive, true);

    const confirmed = getTrackingTimelineState("confirmed");
    assert.equal(confirmed.activeIndex, 1);
    assert.equal(confirmed.progressPct, 25);
    assert.equal(confirmed.steps[0]?.state, "done");
    assert.equal(confirmed.steps[1]?.state, "current");

    const processing = getTrackingTimelineState("processing");
    assert.equal(processing.activeIndex, 2);
    assert.equal(processing.progressPct, 50);

    const shipped = getTrackingTimelineState("shipped");
    assert.equal(shipped.activeIndex, 3);
    assert.equal(shipped.progressPct, 75);
    assert.equal(shipped.steps[3]?.state, "current");

    const delivered = getTrackingTimelineState("delivered");
    assert.equal(delivered.progressPct, 100);
    assert.equal(delivered.isDelivered, true);
    assert.equal(delivered.isLiveActive, false);
    assert.ok(delivered.steps.every((s) => s.state === "done"));
  });

  it("flags exception states (cancelled, returned, on_hold, no_contact) clearly", () => {
    const cancelled = getTrackingTimelineState("cancelled");
    assert.equal(cancelled.isCancelled, true);
    assert.equal(cancelled.isLiveActive, false);
    assert.equal(cancelled.progressPct, 0);

    const returned = getTrackingTimelineState("returned");
    assert.equal(returned.isReturned, true);
    assert.equal(returned.isLiveActive, false);

    const noContact = getTrackingTimelineState("no_contact");
    assert.equal(noContact.isAttentionNeeded, true);
    assert.equal(noContact.isLiveActive, true);

    const onHold = getTrackingTimelineState("on_hold");
    assert.equal(onHold.isAttentionNeeded, true);
  });
});

describe("filterCustomerOrders", () => {
  const sample = [
    { order_number: 1050, status: "shipped", city: "صنعاء", items: [{ product_name: "سيروم فيتامين سي" }] },
    { order_number: 1042, status: "delivered", city: "عدن", items: [{ product_name: "عطر ديور" }] },
    { order_number: 1031, status: "cancelled", city: "تعز", items: [{ product_name: "غسول بشرة" }] },
  ];

  it("buckets orders by active, delivered, and cancelled", () => {
    assert.equal(getOrderHistoryBucket("shipped"), "active");
    assert.equal(getOrderHistoryBucket("completed"), "delivered");
    assert.equal(getOrderHistoryBucket("returned"), "cancelled");

    assert.deepEqual(
      filterCustomerOrders(sample, { tab: "active" }).map((o) => o.order_number),
      [1050],
    );
    assert.deepEqual(
      filterCustomerOrders(sample, { tab: "delivered" }).map((o) => o.order_number),
      [1042],
    );
    assert.deepEqual(
      filterCustomerOrders(sample, { tab: "cancelled" }).map((o) => o.order_number),
      [1031],
    );
  });

  it("searches by order number, city, and Arabic normalized product name", () => {
    assert.deepEqual(
      filterCustomerOrders(sample, { query: "#1042" }).map((o) => o.order_number),
      [1042],
    );
    assert.deepEqual(
      filterCustomerOrders(sample, { query: "سيروم" }).map((o) => o.order_number),
      [1050],
    );
    assert.deepEqual(
      filterCustomerOrders(sample, { query: "بشره" }).map((o) => o.order_number),
      [1031],
    );
  });
});

describe("formatRelativeArabicTime", () => {
  const now = new Date("2026-12-08T12:00:00Z").getTime();

  it("formats recent timestamps in natural Arabic", () => {
    assert.equal(formatRelativeArabicTime("2026-12-08T11:59:35Z", now), "الآن");
    assert.equal(formatRelativeArabicTime("2026-12-08T11:55:00Z", now), "قبل 5 دقيقة");
    assert.equal(formatRelativeArabicTime("2026-12-08T10:00:00Z", now), "قبل ساعتين");
    assert.equal(formatRelativeArabicTime("2026-12-07T10:00:00Z", now), "أمس");
  });
});

describe("upsertRecentTrackedOrder", () => {
  it("deduplicates by order_number, prepends newest, and respects cap", () => {
    let list = upsertRecentTrackedOrder([], {
      order_number: 101,
      phone: "770000001",
      status: "new",
      updated_at: "2026-12-08T10:00:00Z",
    }, 2);
    list = upsertRecentTrackedOrder(list, {
      order_number: 102,
      phone: "770000001",
      status: "shipped",
      updated_at: "2026-12-08T11:00:00Z",
    }, 2);
    list = upsertRecentTrackedOrder(list, {
      order_number: 101,
      phone: "770000001",
      status: "delivered",
      updated_at: "2026-12-08T12:00:00Z",
    }, 2);
    assert.deepEqual(
      list.map((x) => `${x.order_number}:${x.status}`),
      ["101:delivered", "102:shipped"],
    );
  });
});

describe("buildOrderTrackingUrl & fillTemplate", () => {
  it("constructs safe HTTPS tracking links and rejects unsafe schemes", () => {
    const url = buildOrderTrackingUrl({
      origin: "https://store.example.com",
      orderNumber: 2048,
      phone: "770000111",
      token: "abcdef1234567890",
    });
    assert.equal(
      url,
      "https://store.example.com/orders?order=2048&phone=770000111&t=abcdef1234567890",
    );

    assert.equal(
      buildOrderTrackingUrl({
        origin: "javascript:alert(1)",
        orderNumber: 2048,
      }),
      "",
    );
  });

  it("appends direct tracking link to WhatsApp templates automatically when not inline", () => {
    const msg = fillTemplate("مرحباً {name}، تم شحن طلبك #{order}", {
      name: "سارة",
      order: 2048,
      total: "12000 ر.ي",
      city: "صنعاء",
      store: "مفتاح الجمال",
      delivery: "1000 ر.ي",
      trackingUrl: "https://store.example.com/orders?order=2048&t=abcdef1234567890",
    });
    assert.ok(msg.includes("https://store.example.com/orders?order=2048&t=abcdef1234567890"));
    assert.ok(msg.includes("تابع حالة طلبك مباشرة"));
  });
});

describe("buildOrderActivityLog & mapEventsToStepTimestamps", () => {
  it("merges creation, audit changes, and WhatsApp alerts chronologically without duplicates", () => {
    const events = buildOrderActivityLog({
      createdAt: "2026-12-08T08:00:00Z",
      updatedAt: "2026-12-08T12:30:00Z",
      currentStatus: "shipped",
      auditEvents: [
        { status: "confirmed", timestamp: "2026-12-08T09:00:00Z" },
        { status: "shipped", timestamp: "2026-12-08T12:30:00Z" },
      ],
      waEvents: [
        { template: "auto_confirm", timestamp: "2026-12-08T09:00:05Z" },
        { template: "auto_processing", timestamp: "2026-12-08T10:15:00Z" },
      ],
    });

    assert.deepEqual(
      events.map((e) => e.status),
      ["new", "confirmed", "processing", "shipped"],
    );
    assert.equal(events[1]?.source, "status_change");
    assert.equal(events[2]?.source, "notification");

    const stepTimes = mapEventsToStepTimestamps(events);
    assert.equal(stepTimes.received, "2026-12-08T08:00:00Z");
    assert.equal(stepTimes.confirmed, "2026-12-08T09:00:00Z");
    assert.equal(stepTimes.preparing, "2026-12-08T10:15:00Z");
    assert.equal(stepTimes.shipped, "2026-12-08T12:30:00Z");
    assert.equal(stepTimes.delivered, undefined);
  });
});

describe("canEditDeliveryNote", () => {
  it("allows editing notes only before shipment", () => {
    assert.equal(canEditDeliveryNote("new"), true);
    assert.equal(canEditDeliveryNote("confirmed"), true);
    assert.equal(canEditDeliveryNote("ready"), true);
    assert.equal(canEditDeliveryNote("shipped"), false);
    assert.equal(canEditDeliveryNote("delivered"), false);
    assert.equal(canEditDeliveryNote("cancelled"), false);
  });
});

