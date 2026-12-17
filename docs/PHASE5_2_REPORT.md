# Phase 5.2 — Necklaces, rings and bracelets; several pieces at once

Done 17 December 2026.

- **Necklaces** follow the neck: with shoulders in view the pose model gives the neck hollow and shoulder line
  (tilts with the shoulders); without them it falls back to the face. Sized from the face height.
- **Rings** sit between the knuckle and middle joint of the finger the shopper chooses (index, middle, ring, little),
  sized from the knuckle span and turned with the finger. **Bracelets** sit at the wrist, turned with the forearm.
  Up to two hands are tracked. Bangle slots are ready for when bangle cut-outs are added.
- **Several pieces at once**: one of each kind (earrings, necklace, ring, bracelet); choosing another of the same kind
  replaces it; sets with more than one cut-out (bridal set) wear all their parts. Tabs show a dot for kinds being worn.
- Models load only when needed: the pose model when a necklace is chosen, the hand model when a ring or bracelet is
  chosen — in photo mode the same photo is looked at again; in camera mode they join the running loop.
- Hints: "Face the camera in good light", "Hold up the back of your hand, fingers apart", and "We could not find a hand
  in this photo".
- Brand model mode places her necklaces, rings and bracelets exactly where the Placement Studio put them.
- Smoothing now covers the neck, wrists and fingers too.

Known limits (visual preview): hair or a hand in front of a necklace is not cut around; rings on a curled or side-on
hand are approximate; everything can be adjusted by hand.

Tests: unit 11 for the engine (exact brand placements for all kinds, finger choice and centring). Browser: four kinds
worn together and replacement within a kind; a real photo where the neck and a hand are found after adding a
necklace and a ring.
