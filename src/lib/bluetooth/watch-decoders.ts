export type PulseReading =
  | { kind: "sample"; bpm: number }
  | { kind: "poor-contact" | "malformed" };

export function decodePulse(value: DataView | undefined): PulseReading {
  if (!value?.byteLength) return { kind: "malformed" };

  const flags = value.getUint8(0);
  const wide = Boolean(flags & 0x01);
  const fixedLength = 1 + (wide ? 2 : 1) + (flags & 0x08 ? 2 : 0);
  const trailing = value.byteLength - fixedLength;
  const validLength = flags & 0x10 ? trailing >= 2 && trailing % 2 === 0 : trailing === 0;
  if (!validLength || flags & 0xe0) return { kind: "malformed" };

  if ((flags & 0x06) === 0x04) return { kind: "poor-contact" };
  return { kind: "sample", bpm: wide ? value.getUint16(1, true) : value.getUint8(1) };
}

export function decodeBattery(value: DataView): number | null {
  if (value.byteLength !== 1) return null;
  const level = value.getUint8(0);
  return level <= 100 ? level : null;
}
