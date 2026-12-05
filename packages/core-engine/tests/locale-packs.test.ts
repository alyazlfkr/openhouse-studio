import { describe, expect, it } from "vitest";
import {
  enUsLocalePack,
  getLocalePack,
  idIdLocalePack,
  listLocalePacks,
  normalizeSpokenText,
  registerLocalePack,
  stripVocalCues,
} from "../src/locale-packs/index.ts";

describe("locale-packs", () => {
  it("resolves built-in id-ID and en-US packs and supports custom registration", () => {
    expect(getLocalePack("id-ID").currencyCode).toBe("IDR");
    expect(getLocalePack("en-US").currencyCode).toBe("USD");
    expect(listLocalePacks().length).toBeGreaterThanOrEqual(2);

    // Re-registering existing pack keeps registry intact
    registerLocalePack(idIdLocalePack);
    registerLocalePack(enUsLocalePack);
    expect(getLocalePack("id-ID").currencySymbol).toBe("Rp");
    expect(getLocalePack("en-US").currencySymbol).toBe("$");
  });

  it("normalizes Indonesian real estate currency, abbreviations, and units while preserving vocal cues", () => {
    const raw =
      "[energetic] Harga mulai Rp 2,5 M-an <pause> LT 120 m2, LB 180 m², 4 KT 3 KM, SHM, free BPHTB & KPR, cicilan Rp 12 jt/bln.";
    const spoken = normalizeSpokenText(raw, "id-ID");

    expect(spoken).toContain("[energetic]");
    expect(spoken).toContain("<pause>");
    expect(spoken).toContain("dua koma lima miliaran rupiah");
    expect(spoken).toContain("luas tanah seratus dua puluh meter persegi");
    expect(spoken).toContain("luas bangunan seratus delapan puluh meter persegi");
    expect(spoken).toContain("empat kamar tidur");
    expect(spoken).toContain("tiga kamar mandi");
    expect(spoken).toContain("sertifikat hak milik");
    expect(spoken).toContain("B P H T B dan K P R");
    expect(spoken).toContain("dua belas juta rupiah per bulan");
  });

  it("normalizes full Indonesian Rupiah amounts and HGB legal terms", () => {
    const spoken = normalizeSpokenText("Rp 1.500.000.000 legalitas HGB cuma 5 menit ke MRT", "id-ID");
    expect(spoken).toContain("satu miliar lima ratus juta rupiah");
    expect(spoken).toContain("hak guna bangunan");
    expect(spoken).toContain("lima menit");
    expect(spoken).toContain("M R T");
  });

  it("normalizes English US real estate currency, sqft, beds, baths, and preserves cues", () => {
    const raw =
      "[warm] Listed at $1.25M <pause> 2,400 sqft, 4 beds, 3.5 baths, HOA $350/mo, 10 min to Downtown.";
    const spoken = normalizeSpokenText(raw, "en-US");

    expect(spoken).toContain("[warm]");
    expect(spoken).toContain("<pause>");
    expect(spoken).toContain("one point two five million dollars");
    expect(spoken).toContain("two thousand four hundred square feet");
    expect(spoken).toContain("four bedrooms");
    expect(spoken).toContain("three point five bathrooms");
    expect(spoken).toContain("H O A three hundred fifty dollars per month");
    expect(spoken).toContain("ten minutes");
  });

  it("strips vocal cues cleanly for subtitles", () => {
    expect(stripVocalCues("[warm] Bright living space <pause> ready today.")).toBe(
      "Bright living space ready today."
    );
  });

  it("distinguishes kilometer distances from KM bathrooms, handles dot thousands, triliun, dotless Rp, prefix dedupe, and spaced USD", () => {
    const idPack = getLocalePack("id-ID");
    const enPack = getLocalePack("en-US");

    expect(normalizeSpokenText("Hanya 5 km ke Stasiun, 4 KT 3 KM", "id-ID")).toContain(
      "lima kilometer ke Stasiun"
    );
    expect(normalizeSpokenText("Hanya 5 km ke Stasiun, 4 KT 3 KM", "id-ID")).toContain(
      "tiga kamar mandi"
    );
    expect(normalizeSpokenText("Jarak 2,5 km dari gerbang tol", "id-ID")).toContain(
      "dua koma lima kilometer"
    );

    expect(idPack.parsePriceToken("Rp 1.500 Juta")?.numeric).toBe(1_500_000_000);
    expect(idPack.parsePriceToken("Rp 1.250 M")?.numeric).toBe(1_250_000_000);
    expect(idPack.parsePriceToken("Rp 1,5 Triliun")?.numeric).toBe(1_500_000_000_000);
    expect(idPack.parsePriceToken("Rp 500000000")?.numeric).toBe(500_000_000);
    expect(idPack.parsePriceToken("RP 2,5 M")?.display).toBe("RP 2,5 M");
    expect(idPack.parsePriceToken("IDR 2,5 M")?.display).toBe("IDR 2,5 M");

    expect(enPack.parsePriceToken("$ 1.2M")?.numeric).toBe(1_200_000);
    expect(enPack.parsePriceToken("$ 450,000")?.numeric).toBe(450_000);
    expect(normalizeSpokenText("Listed at $ 1.2M or $ 450,000", "en-US")).toContain(
      "one point two million dollars"
    );
  });
});
