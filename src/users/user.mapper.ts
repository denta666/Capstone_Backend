import { User } from '../entities';

/** Bentuk sama dengan UserAccount di Flutter. Tidak pernah memuat hash/token. */
export function toUserDto(u: User) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone, address: u.address };
}
