import candidateRegistry from "./evidence-registry.v1.json";

export type EvidenceCategory =
  | "laboratory-reference-interval"
  | "screening-threshold"
  | "treatment-target"
  | "urgent-escalation"
  | "fetal-growth-standard"
  | "educational-development"
  | "manufacturer-instructions";

export interface ApplicableEvidenceContext {
  observationCode: string;
  subject: "mother" | "fetus" | "unknown";
  gestationalAgeDays: number | null;
  datingProvenance: string | null;
  specimen: string | null;
  testMethod: string | null;
  unit: string | null;
  locale: string;
}

export type EvidenceSelection =
  | { status: "available"; referenceId: string; registryVersion: string }
  | { status: "insufficient-information"; reason: string };

// Deliberate fail-closed boundary. A later release needs a separately reviewed,
// signed catalog and exact population/method/GA matching before returning a rule.
export function selectApprovedEvidence(context: ApplicableEvidenceContext): EvidenceSelection {
  void context;
  if (!candidateRegistry.clinicalUseEnabled) {
    return { status: "insufficient-information", reason: "Clinical references are awaiting approval." };
  }
  return { status: "insufficient-information", reason: "No approved, applicable reference is available." };
}

export const evidenceRegistryVersion = candidateRegistry.registryVersion;
