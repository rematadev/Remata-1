import { describe, expect, it } from "vitest";
import { normalizeStoreSlug, storeSlugSchema } from "./profile";

describe("store slug validation", () => {
	it("normalizes user-entered store slugs", () => {
		expect(normalizeStoreSlug("  Mi Tienda!!! Remata  ")).toBe(
			"mi-tienda-remata",
		);
	});

	it("rejects slugs that are too short after normalization", () => {
		const parsed = storeSlugSchema.safeParse(" a! ");

		expect(parsed.success).toBe(false);
	});
});
