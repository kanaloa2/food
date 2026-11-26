-- Extension or menu option to press after calling (e.g. "Opt 1"), imported from Dataverse or typed.
alter table public.food_restaurants add column if not exists phone_ext text not null default '';
