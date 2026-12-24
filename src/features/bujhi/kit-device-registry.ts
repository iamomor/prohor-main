export type KitProfileId = "PN" | "QT" | "GS" | "AC" | "RD" | "EH" | "WI" | "PR";
export type KitDeviceProfile = {
  id: KitProfileId; manufacturerId: string; manufacturerStatus: "brand-only" | "manufacturer-published" | "unverified";
  model: string; format: "cassette" | "midstream" | "strip" | "digital" | "unresolved";
  instructionUrl: string | null; instructionVersion: string | null;
  readingWindow: { earliestNegativeSeconds: number | null; latestSeconds: number | null; timerStart: string } | null;
  evidenceStatus: "verified-reference-only" | "pending";
  photographicValidation: "pending"; clinicalApproval: "pending"; recognitionAvailability: "disabled";
};
const pending = { photographicValidation: "pending", clinicalApproval: "pending", recognitionAvailability: "disabled" } as const;
export const kitDeviceProfiles: readonly Readonly<KitDeviceProfile>[] = Object.freeze([
  { ...pending, id: "PN", manufacturerId: "mankind-brand-maker-unconfirmed", manufacturerStatus: "brand-only", model: "Prega News Rapid Pregnancy Detection Kit card — exact REF/market pending", format: "cassette", instructionUrl: "https://preganews.com/wp-content/uploads/2023/04/PregaNews-Insider-page_Final_All-Language-1.pdf", instructionVersion: null, readingWindow: null, evidenceStatus: "verified-reference-only" },
  { ...pending, id: "QT", manufacturerId: "smc-brand-maker-unconfirmed", manufacturerStatus: "brand-only", model: "SMC Quick Test — exact REF pending", format: "midstream", instructionUrl: null, instructionVersion: null, readingWindow: null, evidenceStatus: "pending" },
  { ...pending, id: "GS", manufacturerId: "unverified", manufacturerStatus: "unverified", model: "Get Sure — exact format/REF pending", format: "unresolved", instructionUrl: null, instructionVersion: null, readingWindow: null, evidenceStatus: "pending" },
  { ...pending, id: "AC", manufacturerId: "acon-legal-maker-unconfirmed", manufacturerStatus: "unverified", model: "ACON hCG cassette — catalogue code pending", format: "cassette", instructionUrl: null, instructionVersion: null, readingWindow: null, evidenceStatus: "pending" },
  { ...pending, id: "RD", manufacturerId: "spd", manufacturerStatus: "manufacturer-published", model: "Clearblue Rapid Detection — US blue/white foil", format: "midstream", instructionUrl: "https://www.clearblue.com/sites/default/files/wysiwyg/products/leaflets/506010_11%20CB11%20English.pdf", instructionVersion: "506010-11 10-2019", readingWindow: { earliestNegativeSeconds: 180, latestSeconds: 600, timerStart: "testing event as defined by the matched leaflet; local pack unverified" }, evidenceStatus: "verified-reference-only" },
  { ...pending, id: "EH", manufacturerId: "easy-healthcare-brand-factory-unconfirmed", manufacturerStatus: "brand-only", model: "Easy@Home hCG strip — pouch code pending", format: "strip", instructionUrl: "https://premom.com/wp-content/uploads/2024/07/Easy%40Home-Pregnancy-Test-Strips-Instructions.pdf", instructionVersion: null, readingWindow: null, evidenceStatus: "pending" },
  { ...pending, id: "WI", manufacturerId: "spd", manufacturerStatus: "manufacturer-published", model: "Clearblue Weeks Indicator — UK DIGITAL foil", format: "digital", instructionUrl: "https://uk.clearblue.com/sites/default/files/wysiwyg/products/leaflets/2300436_02%20CB9%20English.pdf", instructionVersion: "2300436_02 DIGITAL side", readingWindow: null, evidenceStatus: "verified-reference-only" },
  { ...pending, id: "PR", manufacturerId: "prima-lab-sa", manufacturerStatus: "manufacturer-published", model: "PRIMA Early Detection HGEH88000KIT02E5", format: "unresolved", instructionUrl: "https://primalabsa.ch/en/home/fertility/early-detection-pregnancy-test/", instructionVersion: null, readingWindow: null, evidenceStatus: "pending" },
].map(profile => Object.freeze(profile as KitDeviceProfile)));

export type KitRecognitionInput = {
  image?: { mimeType: string; bytes: number; localSourceId: string; transformationVersion: string };
  profileId: string; exactPackConfirmed: boolean; instructionVersion: string | null;
  consent: boolean; elapsedSeconds: number | null; timerStartConfirmed: boolean;
  quality: { readable: boolean | null; completeFraming: boolean | null };
};
export type KitRecognitionResponse = { status: "abstained"; reasons: string[]; providerVersion: string; modelVersion: null };
export interface KitRecognitionProvider { readonly version: string; recognize(input: KitRecognitionInput): Promise<KitRecognitionResponse> }
export function validateKitRecognitionContext(input: KitRecognitionInput): string[] {
  if (!input || typeof input !== "object") return ["invalid-input"];
  const reasons: string[] = [];
  const profile = kitDeviceProfiles.find(item => item.id === input.profileId);
  if (!input.consent) reasons.push("consent-required");
  if (!input.image || !/^image\/(?:jpeg|png|webp)$/.test(input.image.mimeType) || !Number.isFinite(input.image.bytes) || input.image.bytes <= 0 || input.image.bytes > 10 * 1024 * 1024 || !input.image.localSourceId || !input.image.transformationVersion) reasons.push("image-input-invalid");
  if (!profile) reasons.push("unknown-device");
  if (!input.exactPackConfirmed || !input.instructionVersion || input.instructionVersion !== profile?.instructionVersion) reasons.push("exact-instructions-unverified");
  if (!Number.isFinite(input.elapsedSeconds) || input.elapsedSeconds === null || input.elapsedSeconds < 0 || !input.timerStartConfirmed) reasons.push("reading-context-unknown");
  if (!profile?.readingWindow) reasons.push("reading-window-unverified");
  if (profile?.readingWindow?.earliestNegativeSeconds !== null && profile?.readingWindow?.earliestNegativeSeconds !== undefined && input.elapsedSeconds !== null && input.elapsedSeconds < profile.readingWindow.earliestNegativeSeconds) reasons.push("reference-negative-read-not-yet-due");
  if (profile?.readingWindow?.latestSeconds !== null && profile?.readingWindow?.latestSeconds !== undefined && input.elapsedSeconds !== null && input.elapsedSeconds > profile.readingWindow.latestSeconds) reasons.push("outside-verified-reference-window");
  if (input.quality?.readable !== true || input.quality?.completeFraming !== true) reasons.push("quality-or-framing-unconfirmed");
  return reasons;
}
// The only provider shipped in this foundation has no classification return type.
export const disabledKitRecognitionProvider: KitRecognitionProvider = Object.freeze({
  version: "disabled-1.0.0",
  async recognize(input: KitRecognitionInput): Promise<KitRecognitionResponse> {
    return { status: "abstained", reasons: [...validateKitRecognitionContext(input), "photographic-validation-and-clinical-approval-pending", "recognition-disabled"], providerVersion: "disabled-1.0.0", modelVersion: null };
  },
});
