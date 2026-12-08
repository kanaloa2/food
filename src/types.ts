/** A restaurant you order pickup from. */
export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  /** As typed, e.g. "(480) 555-0123". The Call button dials its digits. */
  phone: string;
  /** Extension or menu option to press after calling, e.g. "Opt 1". */
  phoneExt?: string;
  /** http(s) link to the menu, or '' */
  menuUrl: string;
  /** http(s) link to the website, or '' */
  website: string;
  address: string;
  /** Notes: favorite dishes, parking, who to ask for… */
  description: string;
  /** Resized JPEG stored as a data URL locally; a storage path on the server. */
  photo?: string;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export const ORDER_METHODS = ['Phone', 'Website', 'App', 'In person'] as const;

/** One pickup order. */
export interface Order {
  id: string;
  restaurantId: string;
  /** The order's title, e.g. "Friday dinner". What was in it goes in `description`. */
  items: string;
  /** YYYY-MM-DDTHH:mm (local time) */
  orderedAt: string;
  /** 1 to 5 stars, or null if not rated yet. */
  rating: number | null;
  /** What it cost, or null. */
  total: number | null;
  /** How it was ordered (Phone, Website, App, In person or anything typed). '' = not recorded. */
  method: string;
  /** Notes: what to change next time, wait time… */
  description: string;
  photo?: string;
  createdAt: number;
  updatedAt: number;
}

/** Suggested cuisines; anything else can be typed. */
export const CUISINES = [
  'American',
  'Burgers',
  'Pizza',
  'Italian',
  'Mexican',
  'Chinese',
  'Japanese',
  'Sushi',
  'Thai',
  'Vietnamese',
  'Indian',
  'Mediterranean',
  'BBQ',
  'Chicken',
  'Sandwiches',
  'Breakfast',
  'Coffee & bakery',
  'Dessert',
] as const;
