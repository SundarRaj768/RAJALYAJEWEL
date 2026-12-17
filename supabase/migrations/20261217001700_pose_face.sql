-- Model photo face box (centre and size, 0–1), found in the owner's browser when a pose photo is chosen.
-- Only plain numbers in range are accepted: the website uses them to frame the photo.
alter table public.model_poses add constraint model_poses_face_box check (
  face is null or (
    jsonb_typeof(face) = 'object'
    and jsonb_typeof(face -> 'x') = 'number' and (face ->> 'x')::numeric between 0 and 1
    and jsonb_typeof(face -> 'y') = 'number' and (face ->> 'y')::numeric between 0 and 1
    and jsonb_typeof(face -> 'w') = 'number' and (face ->> 'w')::numeric between 0 and 1
    and (not face ? 'h' or (jsonb_typeof(face -> 'h') = 'number' and (face ->> 'h')::numeric between 0 and 1))
    and face - 'x' - 'y' - 'w' - 'h' = '{}'::jsonb
  )
);
