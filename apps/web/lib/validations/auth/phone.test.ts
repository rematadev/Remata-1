import { describe, expect, it } from "vitest";
import { fromBoliviaE164, normalizeBoliviaPhone } from "./phone";

describe("normalizeBoliviaPhone", () => {
	it("strips the 591 country code Supabase stores without a plus sign", () => {
		expect(normalizeBoliviaPhone("59171111111")).toBe("71111111");
	});

	it("strips +591 and separators", () => {
		expect(normalizeBoliviaPhone("+591 711-11111")).toBe("71111111");
	});

	it("keeps a plain 8-digit local number", () => {
		expect(normalizeBoliviaPhone("71111111")).toBe("71111111");
		expect(normalizeBoliviaPhone("711 111 11")).toBe("71111111");
	});

	it("still truncates partial input while typing to 8 digits", () => {
		expect(normalizeBoliviaPhone("7111")).toBe("7111");
		expect(normalizeBoliviaPhone("711111119")).toBe("71111111");
	});
});

describe("fromBoliviaE164", () => {
	it("accepts the phone with or without the plus sign", () => {
		expect(fromBoliviaE164("+59171111111")).toBe("71111111");
		expect(fromBoliviaE164("59171111111")).toBe("71111111");
		expect(fromBoliviaE164(null)).toBe("");
	});
});
