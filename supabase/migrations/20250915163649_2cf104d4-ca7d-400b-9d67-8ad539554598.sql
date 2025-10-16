-- Fix function search path security issue
DROP FUNCTION IF EXISTS public.insert_saved_item(uuid, uuid);

CREATE OR REPLACE FUNCTION public.insert_saved_item(p_user_id uuid, p_product_id uuid)
RETURNS void AS $$
BEGIN
  INSERT INTO public.saved_items (user_id, product_id)
  VALUES (p_user_id, p_product_id)
  ON CONFLICT (user_id, product_id) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;