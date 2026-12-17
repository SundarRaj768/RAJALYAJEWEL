-- The business is now called Rajalya Jewel. Only the old placeholder name is replaced;
-- a name the owner typed in Admin › Branding is left as it is.
alter table public.brand_settings alter column business_name set default 'Rajalya Jewel';
update public.brand_settings set business_name = 'Rajalya Jewel' where business_name = 'Aurum & Ivory';
