import { describe, expect, it } from "vitest";
import { PropertySpecSchema } from "@revs/shared-types";
import {
  normalizePropertySpec,
  parsePropertyListingText,
  stripInternalNotes,
} from "../src/smart-intake.ts";

describe("smart-intake", () => {
  it("parses Indonesian listing text into a valid PropertySpec", () => {
    const raw = `
# Cluster Nara Residence BSD
Lokasi: BSD City, Tangerang
Harga: Rp 2,5 M-an
Cicilan: Rp 14 jt/bln
Spesifikasi: LT 120 m2 / LB 180 m2, 4 KT, 3 KM, Carport 2 mobil, SHM
Promo: Free BPHTB & Cashback Rp 50 Juta

## Keunggulan
- Double height ceiling ruang tamu
- Smart door lock & solar water heater
- 5 menit ke Tol BSD
- 8 menit ke Stasiun KRL Cisauk

## Fasilitas
- Clubhouse & kolam renang
- One gate system 24 jam

Agent: Nadia Pratama
WA: +62 812-3456-7890
`;

    const { spec, warnings } = parsePropertyListingText(raw, "id-ID");
    expect(() => PropertySpecSchema.parse(spec)).not.toThrow();
    expect(spec.title).toBe("Cluster Nara Residence BSD");
    expect(spec.location).toBe("BSD City, Tangerang");
    expect(spec.priceNumeric).toBe(2_500_000_000);
    expect(spec.landAreaSqm).toBe(120);
    expect(spec.buildingAreaSqm).toBe(180);
    expect(spec.bedrooms).toBe(4);
    expect(spec.bathrooms).toBe(3);
    expect(spec.carports).toBe(2);
    expect(spec.certificate).toBe("SHM");
    expect(spec.accessPoints.length).toBeGreaterThanOrEqual(2);
    expect(spec.accessPoints[0].minutes).toBe(5);
    expect(spec.highlights.length).toBeGreaterThanOrEqual(2);
    expect(spec.facilities.length).toBe(2);
    expect(spec.agentName).toBe("Nadia Pratama");
    expect(spec.agentPhoneWhatsapp).toContain("812-3456-7890");
    expect(warnings).toHaveLength(0);
  });

  it("cuts off internal notes across all supported markers so private team text never leaks", () => {
    const cases = [
      `# Modern Villa Canggu\nLokasi: Canggu, Bali\nHarga: Rp 4,2 M\n\n## Internal notes\nOwner bottom price Rp 3,8 M secret commission 3%`,
      `# Townhouse Kemang\nLokasi: Kemang\nHarga: Rp 5 M\n\n## Catatan internal\nJangan sebut harga nett Rp 4,5 M ke publik, pemilik butuh cepat`,
      `# Sunset Loft\nLocation: Austin, TX\nPrice: $950K\n\n--- internal\nSeller will accept $880K if closing in 14 days`,
    ];

    for (const raw of cases) {
      const stripped = stripInternalNotes(raw);
      expect(stripped.strippedInternalNotes).toBe(true);
      expect(stripped.publicText.toLowerCase()).not.toContain("secret");
      expect(stripped.publicText.toLowerCase()).not.toContain("nett");
      expect(stripped.publicText.toLowerCase()).not.toContain("880k");

      const locale = raw.includes("$") ? "en-US" : "id-ID";
      const { spec, warnings } = parsePropertyListingText(raw, locale);
      expect(JSON.stringify(spec).toLowerCase()).not.toContain("3,8 m");
      expect(JSON.stringify(spec).toLowerCase()).not.toContain("4,5 m");
      expect(JSON.stringify(spec).toLowerCase()).not.toContain("880k");
      expect(warnings.some((w) => w.code === "PRICE_CONFLICT")).toBe(false);
    }
  });

  it("emits non-blocking PRICE_CONFLICT, VAGUE_PROMO, MISSING_PRICE, and MISSING_LOCATION warnings", () => {
    const conflictText = `
# Rumah Bintaro
Lokasi: Bintaro Jaya
Harga: Rp 2,5 M
Catatan brosur lama: Rp 2,9 M
Promo: Promo menarik terbatas!
`;
    const conflictResult = parsePropertyListingText(conflictText, "id-ID");
    expect(conflictResult.warnings.map((w) => w.code)).toContain("PRICE_CONFLICT");
    expect(conflictResult.warnings.map((w) => w.code)).toContain("VAGUE_PROMO");

    const missingResult = parsePropertyListingText("Rumah siap huni nyaman 3 KT", "id-ID");
    expect(missingResult.warnings.map((w) => w.code)).toContain("MISSING_PRICE");
    expect(missingResult.warnings.map((w) => w.code)).toContain("MISSING_LOCATION");
  });

  it("parses English listing text and normalizes PropertySpec without mutating valid fields", () => {
    const raw = `
# Cedar Park Courtyard Home
Location: Austin, TX
Price: $1.25M
Specs: 2,400 sqft, 4 beds, 3 baths, 2 car garage
Offer: 2% closing cost credit
- 10 min to Downtown Austin
- Chef kitchen with quartz island
`;
    const { spec, warnings } = parsePropertyListingText(raw, "en-US");
    expect(spec.priceNumeric).toBe(1_250_000);
    expect(spec.areaSqft).toBe(2400);
    expect(spec.bedrooms).toBe(4);
    expect(spec.bathrooms).toBe(3);
    expect(spec.carports).toBe(2);
    expect(warnings).toHaveLength(0);

    const normalized = normalizePropertySpec(
      {
        title: "Palm Villa",
        location: "San Diego, CA",
        priceNumeric: 1_500_000,
      },
      "en-US"
    );
    expect(normalized.spec.priceDisplay).toBe("$1.5M");
    expect(normalized.warnings).toHaveLength(0);
  });

  it("does not parse 3 km distance as bathrooms, fixes LT 1.200 m2 & Rp 1.500 Juta, prefers keyed Harga over DP, and refreshes priceNumeric", () => {
    const landListing = `
# Kavling Strategis Serpong
Lokasi: Serpong, Tangerang
DP Rp 50 Juta langsung akad
Harga: 2.500.000.000
LT 1.200 m2, 3 km ke Tol, 5 km ke Stasiun
**Fasilitas:** One gate, Jalan lebar
`;
    const { spec } = parsePropertyListingText(landListing, "id-ID");
    expect(spec.bathrooms).toBeUndefined();
    expect(spec.landAreaSqm).toBe(1200);
    expect(spec.priceNumeric).toBe(2_500_000_000);
    expect(spec.accessPoints.some((ap) => ap.distanceKm === 3)).toBe(true);
    expect(spec.facilities).toEqual(["One gate", "Jalan lebar"]);

    const jutaListing = parsePropertyListingText(
      "Rumah di bintaro jaya\nHarga: Rp 1.500 Juta\nLT 120 m2, 3 KT 2 KM",
      "id-ID"
    );
    expect(jutaListing.spec.priceNumeric).toBe(1_500_000_000);
    expect(jutaListing.spec.bathrooms).toBe(2);
    expect(jutaListing.spec.location.toLowerCase()).toBe("bintaro jaya");

    const refreshed = normalizePropertySpec(
      {
        title: "Villa Test",
        location: "Ubud",
        priceDisplay: "Rp 4,5 M",
        priceNumeric: 2_500_000_000, // stale value
        bedrooms: -2,
        bathrooms: Number.NaN,
        landAreaSqm: -100,
      },
      "id-ID"
    );
    expect(refreshed.spec.priceNumeric).toBe(4_500_000_000);
    expect(refreshed.spec.bedrooms).toBeUndefined();
    expect(refreshed.spec.bathrooms).toBeUndefined();
    expect(refreshed.spec.landAreaSqm).toBeUndefined();
  });
});
