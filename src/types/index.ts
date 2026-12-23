/** Categories with a place in the 2.5D showroom. */
export type ShowroomCategory = 'necklaces' | 'earrings' | 'bangles' | 'rings' | 'bracelets' | 'bridal' | 'new-arrivals';
/** Category slug. The owner can add categories, so any slug is allowed. */
export type CategoryId = string;

export interface Category {
  id: CategoryId;
  name: string;
  tagline: string;
  /** the category's own cover photo, when the owner added one */
  image?: string | null;
}

/** A banner in the shop's slider. */
export interface SiteBanner {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  link: { kind: 'product' | 'shop'; id: string } | null;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'made_to_order' | 'out_of_stock';

export interface Product {
  id: string;
  name: string;
  category: CategoryId;
  description: string;
  price: number;
  currency: 'INR';
  images: string[];
  cutout: string;
  /** small square image for tiles and lists */
  thumb: string;
  stock: StockStatus;
  featured: boolean;
  newArrival: boolean;
  modelImage?: string | null;
  model3d?: string | null;
  metal: string;
  stone: string;
  // ---- Phase 2 ----
  sku: string;
  collection: string;
  material: string;
  colour: string;
  style: DesignStyle;
  occasion: Occasion;
  originalPrice: number | null;
  stockQty: number;
  dimensions: string;
  care: string;
  /** plating / finish, weight and size, when the shop has filled them in */
  plating?: string;
  weightGrams?: number | null;
  size?: string;
  /** IDs of pieces designed to be worn with this one */
  matching: string[];
  /** model slots this piece occupies when previewed */
  slots: Slot[];
  /** photo of the look this piece is worn in (always present for real-photo pieces) */
  overlay: string | null;
  /** looks (photos) this piece can be previewed in */
  poses: PoseId[];
  /** id of the look photo the piece was photographed in */
  look: string;
  /** where the piece sits in that photo, as fractions of the photo */
  box: Box;
}

export type DesignStyle = 'temple' | 'kundan' | 'diamond' | 'traditional' | 'bridal' | 'antique' | 'contemporary';
export type Occasion = 'daily' | 'office' | 'festive' | 'party' | 'wedding';

/** Independent places on the model where a piece can be worn. */
export type Slot = 'necklace' | 'earrings' | 'bangleLeft' | 'bangleRight' | 'bracelet' | 'ring' | 'tikka';
/** Id of a look photo (see src/placement/looks.json). */
export type PoseId = string;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A piece as it appears in a look photo. Coordinates are fractions of the photo. */
export interface LookPiece extends Box {
  productId: string;
  /** show a tappable hotspot for this piece on the photo */
  hotspot: boolean;
}

/** One real photograph of the model wearing a complete look. */
export interface LookPhoto {
  title: string;
  saree: string;
  image: string;
  blur: string;
  thumb: string;
  medium: string;
  width: number;
  height: number;
  fullLength: boolean;
  /** face centre and width (fractions of the photo), used to keep her in the same place between looks */
  face?: { x: number; y: number; w: number };
  pieces: LookPiece[];
}

export interface LookConfig {
  version: number;
  order: string[];
  looks: Record<string, LookPhoto>;
}

/** A single piece in the bag (Phase 1 lines have no `kind` and are read as items). */
export interface BagItemLine {
  kind?: 'item';
  productId: string;
  quantity: number;
}

/** A complete look added to the bag as one entry. */
export interface BagLookLine {
  kind: 'look';
  id: string;
  name: string;
  productIds: string[];
  quantity: number;
}

export type BagLine = BagItemLine | BagLookLine;

export type Look = Partial<Record<Slot, string>>;

export interface SavedLook {
  id: string;
  name: string;
  look: Look;
  createdAt: number;
}
