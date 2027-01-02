import { Product } from '../entities';

/** Bentuk sama dengan model Product di Flutter. `ownerEmail` hanya ada kalau relasi `owner` dimuat. */
export function toProductDto(p: Product) {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    price: p.price,
    unit: p.unit,
    rating: p.rating,
    reviews: p.reviews,
    stock: p.stock,
    seller: p.seller,
    location: p.location,
    description: p.description,
    imageUrl: p.imageUrl,
    ownerEmail: p.owner?.email ?? null,
    isActive: p.isActive,
    reviewStatus: p.reviewStatus,
    isListed: p.isActive && p.stock > 0 && p.reviewStatus === 'approved',
  };
}
