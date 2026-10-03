import type { CurrencyCode } from "./format";

export const PROPERTY_STATUSES = [
  ["draft", "Draft (hidden)"],
  ["opening_soon", "Opening soon"],
  ["funding", "Funding"],
  ["funded", "Funded"],
  ["closed", "Closed"],
] as const;
export const PROPERTY_TYPES = ["Residential", "Commercial", "Short-let", "Student housing", "Hospitality", "Land", "Mixed-use"] as const;
export const PROPERTY_CURRENCIES: CurrencyCode[] = ["NGN", "USD", "GBP", "EUR"];
/** Photos bundled with the site. Any https:// image URL works too once its host is allowed (NEXT_PUBLIC_MEDIA_HOST). */
export const BUNDLED_PHOTOS: [string, string][] = [
  ["/images/property-london.webp", "London skyline"],
  ["/images/property-dubai.webp", "Dubai waterfront"],
  ["/images/property-ankara.webp", "Business district"],
  ["/images/students-hotel.webp", "Student housing & hotel"],
  ["/images/uk-student.webp", "UK student living"],
  ["/images/us-student.webp", "US student living"],
  ["/images/uk-us-hotels.webp", "UK & US hotels"],
  ["/images/hotel.webp", "Hotel"],
];

export type PropertyAdminRow = {
  id: string;
  slug: string;
  name: string;
  location: string;
  type: string;
  status: string;
  featured: boolean;
  totalUnits: number;
  unitsSold: number;
  /** Major units (e.g. naira). */
  unitPrice: number;
  minimum: number;
  currency: CurrencyCode;
  periodMonths: number;
  /** Target annual return in percent, e.g. 12 = 12%. Shown to members as the target. */
  targetPct: number;
  imageUrl: string;
};
