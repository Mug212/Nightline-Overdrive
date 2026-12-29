import { BufferAttribute } from 'three';

export interface Part { name: string; size: number; data: readonly number[] }

/**
 * Merges corners that are equal in every way, so the graphics card works each one out once instead
 * of once per triangle.
 */
export const weld = (parts: readonly Part[]): { attributes: Map<string, BufferAttribute>; index: BufferAttribute } => {
  const count = parts[0]!.data.length / parts[0]!.size;
  const stride = parts.reduce((sum, p) => sum + p.size, 0);
  // One corner after the other in a single list, which is what makes comparing them fast.
  const all = new Float32Array(count * stride);
  let off = 0;
  for (const { size, data } of parts) {
    // Adding zero turns -0 into 0, so both have the same bits.
    for (let i = 0, from = 0, to = off; i < count; i++, to += stride - size) for (let k = 0; k < size; k++) all[to++] = data[from++]! + 0;
    off += size;
  }
  const bits = new Uint32Array(all.buffer);
  const cap = 2 ** Math.ceil(Math.log2(Math.max(2, count * 2)));
  const table = new Int32Array(cap).fill(-1);
  const index = new Uint32Array(count);
  const first = new Uint32Array(count);
  let unique = 0;
  for (let i = 0; i < count; i++) {
    const at = i * stride;
    let h = 0x811c9dc5;
    for (let k = 0; k < stride; k++) {
      h = Math.imul(h ^ bits[at + k]!, 0x85ebca6b);
      h ^= h >>> 15;
    }
    let slot = (h >>> 0) & (cap - 1);
    for (let n = table[slot]!; n >= 0; n = table[slot]!) {
      const other = first[n]! * stride;
      let k = 0;
      while (k < stride && bits[at + k] === bits[other + k]) k++;
      if (k === stride) break;
      slot = (slot + 1) & (cap - 1);
    }
    if (table[slot]! < 0) {
      table[slot] = unique;
      first[unique++] = i;
    }
    index[i] = table[slot]!;
  }
  const attributes = new Map<string, BufferAttribute>();
  off = 0;
  for (const { name, size } of parts) {
    const out = new Float32Array(unique * size);
    for (let i = 0, to = 0; i < unique; i++) {
      const from = first[i]! * stride + off;
      for (let k = 0; k < size; k++) out[to++] = all[from + k]!;
    }
    attributes.set(name, new BufferAttribute(out, size));
    off += size;
  }
  return { attributes, index: new BufferAttribute(unique < 65535 ? Uint16Array.from(index) : index, 1) };
};
