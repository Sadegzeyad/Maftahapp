import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAdminSearchLinks,
  filterAdminSearchLinks,
  filterVisibleNavGroups,
  getAdminRouteMeta,
  isGroupActive,
} from "../lib/admin-nav-helpers";
import type { NavGroup } from "../components/admin/AdminSidebar";

const StubIcon = () => null;

const sampleGroups: NavGroup[] = [
  {
    title: "الرئيسية والمبيعات",
    items: [
      { to: "/admin", label: "الرئيسية", icon: StubIcon, exact: true },
      { to: "/admin/orders", label: "الطلبات", icon: StubIcon, badge: 3 },
      { to: "/admin/profits", label: "الأرباح", icon: StubIcon },
    ],
  },
  {
    title: "الإعدادات والنظام",
    items: [
      { to: "/admin/site-settings", label: "إعدادات المتجر", icon: StubIcon },
      { to: "/admin/google-drive", label: "مزامنة Google Drive", icon: StubIcon },
    ],
  },
];

test("getAdminRouteMeta returns specific route metadata and safe fallback", () => {
  assert.deepEqual(getAdminRouteMeta("/admin/google-drive"), {
    title: "مزامنة Google Drive",
    section: "النظام",
  });
  assert.deepEqual(getAdminRouteMeta("/admin/unknown-route"), {
    title: "لوحة التحكم",
    section: "لوحة التحكم",
  });
});

test("filterVisibleNavGroups hides configured paths and drops empty groups", () => {
  const filtered = filterVisibleNavGroups(sampleGroups, {
    "/admin/site-settings": { hidden: true, disabled: false },
    "/admin/google-drive": { hidden: true, disabled: false },
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.items.length, 3);
});

test("buildAdminSearchLinks omits hidden or disabled routes and covers extended routes", () => {
  const links = buildAdminSearchLinks(sampleGroups, {
    "/admin/profits": { hidden: false, disabled: true },
    "/admin/change-password": { hidden: true, disabled: false },
  });
  const paths = links.map((l) => l.path);
  assert.ok(paths.includes("/admin/google-drive"));
  assert.ok(!paths.includes("/admin/profits"));
  assert.ok(!paths.includes("/admin/change-password"));
});

test("filterAdminSearchLinks matches across title and group name", () => {
  const links = buildAdminSearchLinks(sampleGroups, {});
  assert.equal(filterAdminSearchLinks(links, "Drive").length, 1);
  assert.equal(filterAdminSearchLinks(links, "المبيعات").length, 3);
});

test("isGroupActive matches exact /admin and subpaths accurately", () => {
  assert.equal(isGroupActive(sampleGroups[0]!, "/admin"), true);
  assert.equal(isGroupActive(sampleGroups[1]!, "/admin"), false);
  assert.equal(isGroupActive(sampleGroups[1]!, "/admin/google-drive"), true);
});
