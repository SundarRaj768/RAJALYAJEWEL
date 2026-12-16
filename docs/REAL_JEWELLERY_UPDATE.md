# Real jewellery update (after Phase 2)

## What changed

The owner asked for real jewellery instead of illustrations, natural unaltered
faces, every supplied photo used where it fits, and a studio that looks like
the supplied "Build Your Look" sample (left category rail, large model photo,
right look panel, collection strip along the bottom).

- **Nine look photographs** of the model replace the single retouched photo
  and the illustrated overlays. Faces are not edited.
- **26 products** are cut from those photos: 8 necklaces, 7 earrings,
  4 bangle sets, 3 rings, 1 bracelet, 3 bridal sets. Every product image is a
  crop of the real piece as worn. Names, prices, materials, sizes and stock
  are demo values.
- **Studio rebuilt to match the sample layout**:
  - left rail with gold line icons: Looks, Necklaces, Earrings, Bangles, Rings, Bracelets, Bridal Set
  - centre: the look photo with a GSAP camera that moves to the chosen piece
    and cross-fades to another photo when the piece was shot in a different look
  - gold hotspots on each piece in the photo (tap to add it to the look) and a
    frame around the piece in focus
  - right: "Build Your Look" panel (pieces, prices, total, Add to Bag, Save Look, Reset Look)
  - bottom: "<Category> Collection" with style filters (All / Temple / Kundan /
    Diamond / Traditional / Bridal / New), arrows, check badges, and a compact
    card for the piece in focus
  - Looks: browse the nine photos; "Wear this complete look" adds every piece in one tap
  - phone: full-width photo, swipe strip, collapsible look and details,
    fixed icon category bar and floating bag
- **Showroom**: the centre arch shows the current look photo; vitrines and
  pedestals show round cameos of the real pieces.
- **Editorial** (collections, signature, bridal, story) now uses crops of the photos.
- **Removed**: illustrated jewellery overlays, the illustrated hand pose, the
  hair mask, the procedural 3D ring in Signature (code kept for real GLB scans later).
- Dev tool `?placement` now edits each piece's box in its look photo.

## Tap-to-wear animation (from the owner's reference video)

- Tapping a piece in the collection strip lifts its picture off the card and
  flies it onto the model (`studio/fly.ts`, Web Animations API).
- A warm light line then sweeps down the stage and uncovers the look photo
  where she wears that piece, top to bottom (`ModelStage` clip-path reveal +
  scan line, Framer Motion). The camera eases onto the piece at the same time.
- In full view, portrait looks are scaled and placed by her face position, so
  she stays in the same spot while looks change.
- Reduced-motion users get an instant switch with no fly or sweep.
- This works best when every look photo uses the same pose, framing and
  background, with only the jewellery changing (as in the reference video).

## Preview model (one model, jewellery changes on her)

A second stage mode, "Preview model", next to "Real photos":

- Base: photo 9 (champagne net) with her own necklace, earring, bracelet and
  ring removed (OpenCV inpainting). Her face is not edited.
- Jewellery: each piece is cut out of its own look photo with SAM (Segment
  Anything, run locally; masks saved in `photos/masks/`), so the pixels are the
  real piece. Dark hair caught in a cut-out is dropped by brightness.
- Placement (`scripts/build-preview.py`): scaled by face size (eyes and mouth
  found with OpenCV YuNet, saved in `photos/masks/faces.json`), positioned from
  the mouth, necklaces centred on the neck by their lowest point. Hair on her
  right shoulder stays in front of necklaces. A soft contact shadow is baked in.
- Works for 6 necklaces, 7 earrings, the Tara bracelet and ring, and the Kamala
  set. Pieces from different photos can be worn together.
- Not available (labelled "Real photo only", with a "See real photo" button):
  Gajalakshmi necklace and set (half hidden under her hair in its photo, a
  mirrored completion looked wrong), Sundari choker and Maharani set (too small
  in full-length photos), all bangles and the other rings (hands differ).
- Choosing a piece: the card flies to the model, a light line sweeps over the
  piece and reveals it; the piece it replaces stays until the new one is shown.
- Labelled on screen: "Preview model · real jewellery placed digitally". It is
  a styling preview, not a photo of her wearing that piece.

## Photo → use

| Photo | Look id | Used for |
|---|---|---|
| Ivory silk, showroom background | ivory-temple | default look; Kamala pendant necklace, ruby jhumkas, Kamala set; necklaces cover |
| Emerald silk, close portrait | emerald-temple | Lakshmi emerald necklace, Lakshmi pearl drops; bridal detail |
| Maroon silk, hands visible | maroon-temple | Gajalakshmi necklace, Gopuram jhumkas, Navaratna bangles and ring, Gajalakshmi set |
| Plum silk, seated | plum-kundan | Rani kundan choker and drops, Kanaka bangles, Sona twin rings |
| Royal blue silk | sapphire-silk | Neela polki necklace and chandelier earrings |
| Ivory silk, close-up jhumkas | ivory-ruby | Malli ruby vine necklace, Mayil grand jhumkas; earrings cover |
| Champagne net, hand on chin | champagne-diamond | Tara riviera necklace, drops, ring, tennis bracelet |
| Emerald bridal, full length | emerald-bridal | Maharani bridal set and bangles; bridal hero |
| Ivory tissue, full length | ivory-showroom | Sundari choker and bead bangles |

The "ÉLORA" sample image was used only as a layout reference. Its brand name
and its composited model image are not used.

## Validation

- TypeScript, oxlint: clean. Vitest: 19 passed.
- Playwright (desktop 1440, tablet 820, Pixel 7): 64 passed, 8 skipped
  (single-device tests), 0 failed. Dev tool test: passed.
- New/updated tests: camera goes to the right photo and piece for each
  category; hotspots add pieces; "Wear this complete look"; hotspot stays on
  the piece at 1440 / 1024 / 390 px (within 1% of the photo); rapid switching
  settles with one photo and a still camera; missing photo fallback.
- Lighthouse (local preview, lab): desktop performance 91–94, mobile 61–67
  (LCP ~6 s on simulated slow 4G, mostly the illustrated room wall image).
  Accessibility, best practices, SEO: 100. Mobile target of 90 is not met.

## Limits to know

- The photos look professionally styled and may be AI-generated. If the
  jewellery in them is not your actual stock, replace them with photos of real
  stock before launch; customers will expect to buy what they see.
- Only one bracelet exists in the photos, so the Bracelets collection has one piece.
- Small pieces in full-length photos (Sundari bangles, Tara ring) are low
  resolution when zoomed. Close-up photos of those pieces would fix it.
- Pieces from different photos cannot be shown on the model together. Each
  piece is shown as it was photographed; the look panel combines them.
- Not tested on physical phones or Safari. Not deployed publicly.
