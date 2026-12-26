import { ValueTransformer } from 'typeorm';

/** Kolom numeric/float Postgres dikembalikan sebagai string oleh driver `pg`. */
export const floatTransformer: ValueTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? null : parseFloat(v)),
};
