// Fails if a UI text exists in one language but not the other, so English and Turkish cannot
// drift apart.

import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import tr from "../messages/tr.json";

// Turns { Home: { title: "..." } } into ["Home.title"].
function keysOf(messages: object, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(messages)) {
    const fullKey = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "object" && value !== null) {
      keys.push(...keysOf(value, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys.sort();
}

describe("translations", () => {
  it("English and Turkish have exactly the same keys", () => {
    expect(keysOf(tr)).toEqual(keysOf(en));
  });
});
