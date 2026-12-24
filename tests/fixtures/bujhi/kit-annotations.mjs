/** Offline annotation validation. This module has no image uploader or classifier. */
export function validateKitAnnotations(records) {
  const errors = [];
  const ids = new Set();
  const groups = new Map();
  for (const record of records) {
    const id = record.photoId;
    if (!/^photo-[a-z0-9-]{8,}$/i.test(id ?? "") || ids.has(id)) errors.push("invalid-or-duplicate-photo-id");
    ids.add(id);
    for (const key of ["modelId", "instructionVersion", "physicalTestId", "sessionId", "contributorGroup", "sourceGroup", "sha256", "split", "consentStatus", "validationStatus"]) {
      if (!record[key]) errors.push(`${id}:missing-${key}`);
    }
    if (!/^[a-f0-9]{64}$/i.test(record.sha256 ?? "")) errors.push(`${id}:invalid-hash`);
    if (!["PN","QT","GS","AC","RD","EH","WI","PR"].includes(record.modelId)) errors.push(`${id}:unsupported-model`);
    if (!["pending","excluded","validated"].includes(record.validationStatus)) errors.push(`${id}:invalid-validation-status`);
    if (!["development", "evaluation", "quarantine"].includes(record.split)) errors.push(`${id}:invalid-split`);
    if (record.split !== "quarantine" && record.consentStatus !== "authorized") errors.push(`${id}:consent-required`);
    if (!record.quality || !record.readingContext || !Array.isArray(record.reviewers)) errors.push(`${id}:missing-annotation-context`);
    const readers = record.reviewers ?? [];
    if (new Set(readers.map(reader => reader.readerId)).size !== readers.length) errors.push(`${id}:duplicate-reviewer`);
    const disagreement = new Set(readers.map(reader => reader.pattern)).size > 1;
    if (disagreement && record.adjudication?.status !== "resolved" && record.validationStatus === "validated") errors.push(`${id}:unresolved-disagreement`);
    if (record.validationStatus === "validated") {
      if (!record.exactModel || !record.market || !record.catalogueRef) errors.push(`${id}:exact-device-required`);
      if (!record.instructionsVerified || !record.packEvidenceId || !record.instructionVersion || /^(pending|unknown|unverified)$/i.test(record.instructionVersion)) errors.push(`${id}:matched-instructions-required`);
      if (readers.length < 2 || readers.some(reader => !reader.readerId || !reader.pattern || reader.qualified !== true || reader.blinded !== true)) errors.push(`${id}:independent-review-required`);
      if (record.synthetic !== false || record.kind !== "original-photo") errors.push(`${id}:non-photographic-evidence`);
      if (!record.readingContext?.timerStartVerified || !record.readingContext?.timerStartEvent || !record.readingContext?.timerStartEvidenceId || !Number.isFinite(record.readingContext?.elapsedSeconds) || record.readingContext.elapsedSeconds < 0) errors.push(`${id}:reading-evidence-required`);
      if (disagreement && (!record.adjudication?.readerId || !record.adjudication?.pattern)) errors.push(`${id}:adjudication-record-required`);
      if (disagreement && readers.some(reader => reader.readerId === record.adjudication?.readerId)) errors.push(`${id}:independent-adjudicator-required`);
    }
    for (const key of ["sha256", "physicalTestId", "sessionId", "contributorGroup", "sourceGroup"]) {
      const value = record[key];
      if (!value) continue;
      const group = `${key}:${value}`;
      const previous = groups.get(group);
      if (previous && previous !== record.split) errors.push(`${id}:cross-split-${key}`);
      groups.set(group, record.split);
    }
  }
  const byId = new Map(records.map(record => [record.photoId,record]));
  for (const record of records) {
    if (record.kind === "derived-photo" && !record.parentPhotoId) errors.push(`${record.photoId}:missing-parent`);
    if (record.parentPhotoId) {
      const parent = byId.get(record.parentPhotoId);
      if (!parent || parent.photoId === record.photoId || parent.parentPhotoId) errors.push(`${record.photoId}:invalid-parent`);
      else if (parent.split !== record.split || parent.physicalTestId !== record.physicalTestId || parent.sessionId !== record.sessionId || parent.contributorGroup !== record.contributorGroup || parent.sourceGroup !== record.sourceGroup) errors.push(`${record.photoId}:related-variant-mismatch`);
    }
  }
  return [...new Set(errors)];
}

export function kitAnnotationSummary(records) {
  const errors = validateKitAnnotations(records);
  return { records: records.length, errors, eligible: errors.length === 0 ? records.filter(record => record.validationStatus === "validated" && !record.synthetic && record.kind === "original-photo").length : 0 };
}
