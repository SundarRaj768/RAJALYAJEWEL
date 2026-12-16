// Single source of truth for the demonstration catalogue.
//
// Every piece is real jewellery photographed on the model in one of the
// supplied look photos (public/images/looks/). `look` names the photo and
// `box` is the piece's region in it, as fractions [x0, y0, x1, y1] of the
// photo. generate-assets.mjs crops product images from these regions and
// writes src/data/products.json and src/placement/looks.json.
//
// Names, prices, materials, sizes and stock are placeholder demo values.

export const categories = [
  { id: 'necklaces', name: 'Necklaces', tagline: 'Temple, kundan and diamond necklaces' },
  { id: 'earrings', name: 'Earrings', tagline: 'Jhumkas, chandbalis and drops' },
  { id: 'bangles', name: 'Bangles', tagline: 'Gold and kemp bangle pairs' },
  { id: 'rings', name: 'Rings', tagline: 'Cocktail rings, bands and solitaires' },
  { id: 'bracelets', name: 'Bracelets', tagline: 'Diamond tennis bracelets' },
  { id: 'bridal', name: 'Bridal Collections', tagline: 'Complete sets for the wedding day' },
  { id: 'new-arrivals', name: 'New Arrivals', tagline: 'Fresh from the atelier' },
];

/** The supplied photographs. Each one is a complete, real look. */
export const looks = [
  { id: 'ivory-temple', file: 'p6', title: 'Ivory silk · Lakshmi temple gold', saree: 'Ivory tissue silk', face: { x: 0.52, y: 0.27, w: 0.32 } },
  { id: 'emerald-temple', file: 'p1', title: 'Emerald silk · Lakshmi temple set', saree: 'Emerald Kanjivaram', face: { x: 0.52, y: 0.29, w: 0.36 } },
  { id: 'maroon-temple', file: 'p5', title: 'Maroon silk · Gajalakshmi temple set', saree: 'Maroon Banarasi', face: { x: 0.52, y: 0.24, w: 0.3 } },
  { id: 'plum-kundan', file: 'p3', title: 'Plum silk · Rani kundan set', saree: 'Plum Banarasi', face: { x: 0.5, y: 0.25, w: 0.32 } },
  { id: 'sapphire-silk', file: 'p4', title: 'Sapphire silk · Neela polki set', saree: 'Royal blue silk', face: { x: 0.52, y: 0.34, w: 0.4 } },
  { id: 'ivory-ruby', file: 'p7', title: 'Ivory silk · Malli ruby vine', saree: 'Ivory zari silk', face: { x: 0.56, y: 0.37, w: 0.47 } },
  { id: 'champagne-diamond', file: 'p9', title: 'Champagne net · Tara diamonds', saree: 'Champagne sequin net', face: { x: 0.52, y: 0.27, w: 0.31 } },
  { id: 'emerald-bridal', file: 'p8', title: 'Emerald bridal · Maharani set', saree: 'Emerald bridal Kanjivaram', fullLength: true , face: { x: 0.505, y: 0.1, w: 0.12 } },
  { id: 'ivory-showroom', file: 'p2', title: 'Ivory tissue · Sundari gold', saree: 'Ivory tissue Banarasi', fullLength: true , face: { x: 0.465, y: 0.11, w: 0.13 } },
];

const CARE = 'Store each piece separately in its soft pouch. Put jewellery on after perfume and lotions. Wipe gently with a dry cloth; keep set stones and pearls away from water and chemicals.';

// style: temple | kundan | diamond | traditional | bridal
// occasion: daily | office | festive | party | wedding
export const products = [
  // ---- Necklaces ----
  { id: 'nk-kamala-pendant', name: 'Kamala Lakshmi Pendant Necklace', category: 'necklaces', price: 148500, stock: 'in_stock', featured: true, isNew: false,
    look: 'ivory-temple', box: [0.315, 0.41, 0.59, 0.65], style: 'temple', occasion: 'festive', collection: 'Temple Heritage',
    material: '22K gold with kemp stones and pearls', colour: 'Yellow gold · Red & green', dimensions: 'Length 42 cm · pendant 48 mm',
    description: 'A row of pearl-fringed gold links with a round Lakshmi medallion pendant, framed in kemp stones and pearl drops.' },
  { id: 'nk-lakshmi-emerald', name: 'Lakshmi Emerald Temple Necklace', category: 'necklaces', price: 124900, stock: 'in_stock', featured: true, isNew: false,
    look: 'emerald-temple', box: [0.24, 0.45, 0.585, 0.655], style: 'temple', occasion: 'festive', collection: 'Temple Heritage',
    material: '22K gold with emerald-green and ruby stones, pearls', colour: 'Yellow gold · Green', dimensions: 'Length 38 cm · centre 52 mm',
    description: 'Floral gold motifs set with green and red stones, a pearl fringe and a Lakshmi centrepiece. Sits just below the collarbone.' },
  { id: 'nk-gajalakshmi', name: 'Gajalakshmi Temple Necklace', category: 'necklaces', price: 215000, stock: 'low_stock', featured: false, isNew: false,
    look: 'maroon-temple', box: [0.32, 0.36, 0.585, 0.565], style: 'temple', occasion: 'wedding', collection: 'Temple Heritage',
    material: '22K antique gold with kemp stones and pearls', colour: 'Antique gold · Red & green', dimensions: 'Length 44 cm · centre 60 mm',
    description: 'Antique-finish temple necklace with a Gajalakshmi centre panel, kemp-set links and a heavy pearl fringe.' },
  { id: 'nk-rani-kundan', name: 'Rani Kundan Choker', category: 'necklaces', price: 186000, stock: 'in_stock', featured: true, isNew: false,
    look: 'plum-kundan', box: [0.27, 0.37, 0.545, 0.535], style: 'kundan', occasion: 'party', collection: 'Kundan Edit',
    material: 'Gold with kundan, a ruby centre and pearl drops', colour: 'Yellow gold · White & ruby', dimensions: 'Length 34 cm + 6 cm cord',
    description: 'A wide kundan collar with an oval ruby at the centre and pearl drops all along the edge.' },
  { id: 'nk-neela-sapphire', name: 'Neela Polki Sapphire Necklace', category: 'necklaces', price: 168000, stock: 'in_stock', featured: false, isNew: true,
    look: 'sapphire-silk', box: [0.255, 0.54, 0.6, 0.77], style: 'kundan', occasion: 'party', collection: 'Kundan Edit',
    material: 'Gold with polki flowers and blue sapphires', colour: 'Yellow gold · Blue', dimensions: 'Length 40 cm · drop 30 mm',
    description: 'Polki flowers with small sapphire centres, finished with a pear-shaped blue drop framed in uncut stones.' },
  { id: 'nk-malli-ruby', name: 'Malli Ruby Vine Necklace', category: 'necklaces', price: 58500, stock: 'in_stock', featured: false, isNew: true,
    look: 'ivory-ruby', box: [0.23, 0.6, 0.63, 0.84], style: 'traditional', occasion: 'daily', collection: 'Everyday Gold',
    material: '22K gold with rubies, white stones and a pearl', colour: 'Yellow gold · Red', dimensions: 'Length 45 cm · flower 14 mm',
    description: 'A light vine of gold leaves and small rubies with a jasmine-flower centre and a single pearl drop.' },
  { id: 'nk-tara-riviera', name: 'Tara Diamond Riviera Necklace', category: 'necklaces', price: 345000, stock: 'made_to_order', featured: true, isNew: false,
    look: 'champagne-diamond', box: [0.29, 0.405, 0.53, 0.57], style: 'diamond', occasion: 'party', collection: 'Diamond Atelier',
    material: '18K white gold with pear and marquise diamonds', colour: 'White gold · White', dimensions: 'Length 41 cm',
    description: 'Pear and marquise diamonds set in clusters along a graduated line, with a larger pear at the centre.' },
  { id: 'nk-sundari-choker', name: 'Sundari Gold Choker', category: 'necklaces', price: 96000, stock: 'in_stock', featured: false, isNew: false,
    look: 'ivory-showroom', box: [0.355, 0.155, 0.505, 0.25], style: 'traditional', occasion: 'festive', collection: 'Everyday Gold',
    material: '22K gold with an emerald drop', colour: 'Yellow gold · Green', dimensions: 'Length 36 cm',
    description: 'A close-fitting gold choker of filigree flowers with a small emerald-green drop at the centre.' },

  // ---- Earrings ----
  { id: 'er-kamala-jhumka', name: 'Kamala Ruby Jhumkas', category: 'earrings', price: 46500, stock: 'in_stock', featured: false, isNew: false,
    look: 'ivory-temple', box: [0.30, 0.27, 0.37, 0.385], style: 'temple', occasion: 'festive', collection: 'Temple Heritage',
    material: '22K gold with rubies and pearls', colour: 'Yellow gold · Red', dimensions: 'Drop 52 mm · bell 20 mm',
    description: 'Ruby-topped temple jhumkas with an engraved bell and a fringe of pearls.' },
  { id: 'er-lakshmi-pearl', name: 'Lakshmi Pearl Drop Earrings', category: 'earrings', price: 42500, stock: 'in_stock', featured: false, isNew: false,
    look: 'emerald-temple', box: [0.255, 0.285, 0.345, 0.415], style: 'temple', occasion: 'festive', collection: 'Temple Heritage',
    material: '22K gold with rubies and pearls', colour: 'Yellow gold · Red', dimensions: 'Drop 58 mm',
    description: 'A Lakshmi figure in a pointed gold frame with a ruby top and pearl drops below.' },
  { id: 'er-gopuram-jhumka', name: 'Gopuram Temple Jhumkas', category: 'earrings', price: 54000, stock: 'in_stock', featured: false, isNew: false,
    look: 'maroon-temple', box: [0.29, 0.23, 0.37, 0.335], style: 'temple', occasion: 'wedding', collection: 'Temple Heritage',
    material: '22K antique gold with kemp stones and pearls', colour: 'Antique gold · Red', dimensions: 'Drop 50 mm · bell 24 mm',
    description: 'Antique-gold jhumkas with a kemp stud, a domed bell shaped like a temple tower, and pearl drops.' },
  { id: 'er-rani-kundan', name: 'Rani Kundan Drops', category: 'earrings', price: 38500, stock: 'low_stock', featured: false, isNew: false,
    look: 'plum-kundan', box: [0.285, 0.235, 0.345, 0.345], style: 'kundan', occasion: 'party', collection: 'Kundan Edit',
    material: 'Gold with kundan and pearls', colour: 'Yellow gold · White', dimensions: 'Drop 48 mm',
    description: 'Long kundan drops with a pale green centre stone and seed pearls along the base.' },
  { id: 'er-neela-chandelier', name: 'Neela Kundan Chandelier Earrings', category: 'earrings', price: 61000, stock: 'in_stock', featured: false, isNew: true,
    look: 'sapphire-silk', box: [0.225, 0.335, 0.31, 0.48], style: 'kundan', occasion: 'party', collection: 'Kundan Edit',
    material: 'Gold with kundan flowers and blue sapphires', colour: 'Yellow gold · Blue', dimensions: 'Drop 62 mm',
    description: 'Three tiers of kundan flowers with sapphire centres, matched to the Neela necklace.' },
  { id: 'er-mayil-jhumka', name: 'Mayil Grand Jhumkas', category: 'earrings', price: 72500, stock: 'in_stock', featured: true, isNew: true,
    look: 'ivory-ruby', box: [0.19, 0.36, 0.32, 0.54], style: 'traditional', occasion: 'wedding', collection: 'Temple Heritage',
    material: '22K gold with rubies, emeralds and pearls', colour: 'Yellow gold · Red & green', dimensions: 'Drop 64 mm · bell 32 mm',
    description: 'Statement jhumkas with a flower stud, a stone-set bell and a full fringe of pearls.' },
  { id: 'er-tara-drops', name: 'Tara Diamond Drops', category: 'earrings', price: 118000, stock: 'in_stock', featured: false, isNew: false,
    look: 'champagne-diamond', box: [0.30, 0.275, 0.335, 0.335], style: 'diamond', occasion: 'party', collection: 'Diamond Atelier',
    material: '18K white gold with diamonds', colour: 'White gold · White', dimensions: 'Drop 30 mm',
    description: 'Small diamond drops ending in a pear-shaped cluster, made to pair with the Tara necklace.' },

  // ---- Bangles ----
  { id: 'bg-navaratna', name: 'Navaratna Kemp Bangles', category: 'bangles', price: 132000, stock: 'in_stock', featured: true, isNew: false,
    look: 'maroon-temple', box: [0.345, 0.845, 0.455, 0.97], style: 'temple', occasion: 'wedding', collection: 'Temple Heritage',
    material: '22K gold with kemp stones', colour: 'Yellow gold · Red & green', dimensions: 'Size 2.6 · set of 6',
    description: 'A stack of slim gold bangles set with red and green kemp stones, worn together as a set.' },
  { id: 'bg-kanaka-stack', name: 'Kanaka Gold Bangle Stack', category: 'bangles', price: 98000, stock: 'in_stock', featured: false, isNew: false,
    look: 'plum-kundan', box: [0.555, 0.67, 0.645, 0.79], style: 'traditional', occasion: 'daily', collection: 'Everyday Gold',
    material: '22K gold', colour: 'Yellow gold', dimensions: 'Size 2.6 · set of 4',
    description: 'Four engraved gold bangles, two broad and two slim, for every day and every saree.' },
  { id: 'bg-sundari-beads', name: 'Sundari Bead Bangles', category: 'bangles', price: 76000, stock: 'low_stock', featured: false, isNew: false,
    look: 'ivory-showroom', box: [0.38, 0.39, 0.44, 0.455], style: 'traditional', occasion: 'festive', collection: 'Everyday Gold',
    material: '22K gold', colour: 'Yellow gold', dimensions: 'Size 2.6 · set of 3',
    description: 'Bead-textured gold bangles stacked three deep.' },
  { id: 'bg-maharani', name: 'Maharani Bridal Bangles', category: 'bangles', price: 154000, stock: 'made_to_order', featured: false, isNew: false,
    look: 'emerald-bridal', box: [0.415, 0.35, 0.47, 0.41], style: 'bridal', occasion: 'wedding', collection: 'Bridal Heirloom',
    material: '22K gold', colour: 'Yellow gold', dimensions: 'Size 2.6 · set of 6',
    description: 'A full stack of textured gold bridal bangles to go with the Maharani set.' },

  // ---- Rings ----
  { id: 'rg-navaratna', name: 'Navaratna Cocktail Ring', category: 'rings', price: 38500, stock: 'in_stock', featured: false, isNew: false,
    look: 'maroon-temple', box: [0.495, 0.79, 0.58, 0.875], style: 'temple', occasion: 'festive', collection: 'Temple Heritage',
    material: '22K gold with rubies and emeralds', colour: 'Yellow gold · Red & green', dimensions: 'Face 18 × 14 mm',
    description: 'A flower-shaped cocktail ring set with a ruby centre and green petals.' },
  { id: 'rg-sona-twin', name: 'Sona Twin Band Rings', category: 'rings', price: 21500, stock: 'in_stock', featured: false, isNew: true,
    look: 'plum-kundan', box: [0.84, 0.69, 0.92, 0.76], style: 'traditional', occasion: 'daily', collection: 'Everyday Gold',
    material: '22K gold with small white stones', colour: 'Yellow gold', dimensions: 'Bands 1.6 mm',
    description: 'Two fine gold bands, one with a tiny stone, made to be worn on neighbouring fingers.' },
  { id: 'rg-tara-solitaire', name: 'Tara Diamond Ring', category: 'rings', price: 92000, stock: 'in_stock', featured: false, isNew: false,
    look: 'champagne-diamond', box: [0.565, 0.37, 0.605, 0.405], style: 'diamond', occasion: 'party', collection: 'Diamond Atelier',
    material: '18K white gold with diamonds', colour: 'White gold · White', dimensions: 'Face 8 mm',
    description: 'A slim white gold band with a small diamond cluster, part of the Tara set.' },

  // ---- Bracelets ----
  { id: 'bc-tara-tennis', name: 'Tara Diamond Tennis Bracelet', category: 'bracelets', price: 136000, stock: 'in_stock', featured: true, isNew: false,
    look: 'champagne-diamond', box: [0.66, 0.58, 0.81, 0.66], style: 'diamond', occasion: 'party', collection: 'Diamond Atelier',
    material: '18K white gold with pear diamonds', colour: 'White gold · White', dimensions: 'Length 17.5 cm',
    description: 'Pear-shaped diamonds set end to end in a flexible white gold line.' },

  // ---- Bridal sets (fill necklace + earrings) ----
  { id: 'bd-maharani-emerald', name: 'Maharani Emerald Bridal Set', category: 'bridal', price: 685000, stock: 'made_to_order', featured: true, isNew: false,
    look: 'emerald-bridal', box: [0.39, 0.07, 0.57, 0.31], style: 'bridal', occasion: 'wedding', collection: 'Bridal Heirloom', set: true,
    material: '22K gold with emeralds', colour: 'Yellow gold · Green', dimensions: 'Choker 36 cm · haram 76 cm · jhumkas 45 mm',
    description: 'An emerald choker, a long layered haram with an emerald pendant, and matching jhumkas.' },
  { id: 'bd-gajalakshmi', name: 'Gajalakshmi Bridal Set', category: 'bridal', price: 268000, stock: 'low_stock', featured: false, isNew: false,
    look: 'maroon-temple', box: [0.27, 0.2, 0.6, 0.57], style: 'bridal', occasion: 'wedding', collection: 'Bridal Heirloom', set: true,
    material: '22K antique gold with kemp stones and pearls', colour: 'Antique gold · Red & green', dimensions: 'Necklace 44 cm · jhumkas 50 mm',
    description: 'The Gajalakshmi necklace with the Gopuram jhumkas, priced together as a set.' },
  { id: 'bd-kamala', name: 'Kamala Temple Set', category: 'bridal', price: 189000, stock: 'in_stock', featured: false, isNew: true,
    look: 'ivory-temple', box: [0.28, 0.25, 0.6, 0.65], style: 'bridal', occasion: 'wedding', collection: 'Bridal Heirloom', set: true,
    material: '22K gold with kemp stones and pearls', colour: 'Yellow gold · Red & green', dimensions: 'Necklace 42 cm · jhumkas 52 mm',
    description: 'The Kamala pendant necklace with its ruby jhumkas, priced together as a set.' },
];

const PREFIX = { necklaces: 'NK', earrings: 'ER', bangles: 'BG', rings: 'RG', bracelets: 'BR', bridal: 'BD' };

/** slots a piece fills in "Build Your Look" */
export function slotsFor(p) {
  if (p.set) return ['necklace', 'earrings'];
  return { necklaces: ['necklace'], earrings: ['earrings'], bangles: ['bangleLeft', 'bangleRight'], rings: ['ring'], bracelets: ['bracelet'] }[p.category] ?? [];
}

export function metaFor(p, index) {
  // pieces photographed together are designed to be worn together
  const sameLook = products.filter((q) => q.look === p.look && q.id !== p.id).map((q) => q.id);
  const sameCollection = products.filter((q) => q.collection === p.collection && q.id !== p.id && !sameLook.includes(q.id)).slice(0, 3).map((q) => q.id);
  const stockQty = { in_stock: 6 + (index % 5), low_stock: 2, made_to_order: 0, out_of_stock: 0 }[p.stock];
  return {
    sku: `AI-${PREFIX[p.category]}-${String(201 + index).padStart(4, '0')}`,
    collection: p.collection,
    material: p.material,
    colour: p.colour,
    style: p.style,
    occasion: p.occasion,
    originalPrice: index % 5 === 2 ? Math.round((p.price * 1.1) / 500) * 500 : null,
    stockQty,
    dimensions: p.dimensions,
    care: CARE,
    matching: [...sameLook, ...sameCollection],
    slots: slotsFor(p),
  };
}
