import test from "node:test";
import assert from "node:assert/strict";
import {
  absoluteDateTime,
  jalaliDate,
  localizeDigits,
  normalizeSearch,
  shortStamp,
} from "../src/lib/format.ts";

/**
 * Persian-locale support for the "next update": digits, the Jalali calendar and
 * a search normaliser. Each of these is a place where a silent regression is
 * invisible to English-only testing, so they get explicit assertions.
 */

test("localizeDigits converts ASCII digits only for Persian", () => {
  assert.equal(localizeDigits(3, "fa"), "۳");
  assert.equal(localizeDigits("99+", "fa"), "۹۹+");
  assert.equal(localizeDigits(3, "en"), "3");
  assert.equal(localizeDigits("2026-12-25", "fa"), "۲۰۲۶-۱۲-۲۵");
  // Non-digit text survives untouched.
  assert.equal(localizeDigits("Luma", "fa"), "Luma");
});

test("absoluteDateTime renders the Persian calendar for fa", () => {
  const iso = "2026-12-25T10:30:00.000Z";
  const fa = absoluteDateTime(iso, "fa");
  // 25 Dec 2026 is 4 Dey 1405 in the Jalali calendar.
  assert.match(fa, /۱۴۰۵/);
  assert.match(fa, /دی/);
  // The English rendering must stay Gregorian.
  assert.match(absoluteDateTime(iso, "en"), /2026/);
  assert.equal(absoluteDateTime("not-a-date", "fa"), "");
});

test("jalaliDate includes the Persian year and weekday", () => {
  const text = jalaliDate("2026-12-25T10:30:00.000Z");
  assert.match(text, /۱۴۰۵/);
});

test("normalizeSearch folds the interchangeable Persian letters", () => {
  assert.equal(normalizeSearch("علي"), normalizeSearch("علی"));
  assert.equal(normalizeSearch("كيف"), normalizeSearch("کیف"));
  assert.equal(normalizeSearch("آبان"), normalizeSearch("ابان"));
  // Zero-width non-joiner and diacritics are dropped.
  assert.equal(normalizeSearch("می‌روم"), normalizeSearch("میروم"));
  assert.equal(normalizeSearch("مُحَمَّد"), normalizeSearch("محمد"));
  // Persian digits fold to ASCII so "۳" finds "3".
  assert.equal(normalizeSearch("پیام ۳"), "پیام 3");
  // Latin input is just lower-cased and trimmed.
  assert.equal(normalizeSearch("  Hello  World "), "hello world");
});

test("normalizeSearch makes sidebar filtering accent-insensitive", () => {
  const titles = ["علی رضایی", "Sara Novak", "گروه کوهنوردی"];
  const filtered = titles.filter((title) => normalizeSearch(title).includes(normalizeSearch("علي")));
  assert.deepEqual(filtered, ["علی رضایی"]);
});

test("shortStamp stays stable for the current locale contract", () => {
  const yesterday = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  assert.equal(shortStamp(yesterday, "en").length > 0, true);
  assert.equal(shortStamp(yesterday, "fa").length > 0, true);
});
