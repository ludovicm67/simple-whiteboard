import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// The translations, read as files: `src/lib/locales.ts` loads them through
// Vite, which node does not have.
const dir = new URL("../locales/", import.meta.url);
const locales: Record<string, Record<string, string>> = Object.fromEntries(
  readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => [
      file.slice(0, -".json".length),
      JSON.parse(readFileSync(new URL(file, dir), "utf8")),
    ])
);
const en = locales.en;

/** Keys a language may leave to English, when it says them the same way. */
const SAME_AS_ENGLISH = new Set(["key-ctrl", "key-del", "key-shift"]);

const placeholders = (text: string) =>
  [...text.matchAll(/{{(\w+)}}/g)].map((match) => match[1]).sort();

for (const [locale, strings] of Object.entries(locales)) {
  // A regional file (pt-PT, es-AR, es-419) only holds what differs from its
  // language; i18next takes the rest from there.
  const base = locale.includes("-") ? locales[locale.split("-")[0]] : null;

  test(`${locale}: every key is a known one, with the same placeholders`, () => {
    for (const [key, text] of Object.entries(strings)) {
      assert.ok(key in en, `unknown key ${key}`);
      assert.deepEqual(placeholders(text), placeholders(en[key]), key);
      assert.equal(text, text.trim(), `${key} has stray spaces`);
    }
  });

  if (locale === "en") {
    continue;
  }
  if (base) {
    test(`${locale}: only holds what reads differently from its language`, () => {
      assert.ok(base, `no base language for ${locale}`);
      for (const [key, text] of Object.entries(strings)) {
        assert.notEqual(
          text,
          base[key],
          `${key} is the same as in its language`
        );
      }
    });
  } else {
    test(`${locale}: translates every key`, () => {
      const missing = Object.keys(en).filter(
        (key) => !(key in strings) && !SAME_AS_ENGLISH.has(key)
      );
      assert.deepEqual(missing, []);
    });
  }
}

test("Latin American Spanish says Enter, as its keyboards do", () => {
  for (const locale of ["es-419", "es-AR"]) {
    assert.doesNotMatch(Object.values(locales[locale]).join(" "), /Intro\b/);
    assert.match(locales[locale]["whiteboard-hint"], /Enter/);
  }
});

test("Argentinian Spanish keeps to vos", () => {
  // Tú imperatives ("Pulsa", "Ingresa", "Presiona") next to vos ones
  // ("Hacé", "Arrastrá") read as a mistake.
  const text = Object.values(locales["es-AR"]).join(" ");
  assert.doesNotMatch(text, /\b(Pulsa|Ingresa|Presiona|Haz|Arrastra|Mantén)\b/);
});
