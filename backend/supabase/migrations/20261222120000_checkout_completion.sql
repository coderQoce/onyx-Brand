CREATE OR REPLACE FUNCTION public.complete_paid_order(
  p_session_id text,
  p_user_id uuid,
  p_total numeric,
  p_shipping_address jsonb,
  p_items jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing_order_id uuid;
  new_order_id uuid;
  item jsonb;
  item_count integer;
BEGIN
  SELECT id INTO existing_order_id
  FROM public.orders
  WHERE stripe_session_id = p_session_id;
  IF existing_order_id IS NOT NULL THEN
    RETURN existing_order_id;
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order items are required';
  END IF;

  INSERT INTO public.orders (user_id, status, total, shipping_address, stripe_session_id)
  VALUES (p_user_id, 'paid', p_total, p_shipping_address, p_session_id)
  ON CONFLICT (stripe_session_id) DO NOTHING
  RETURNING id INTO new_order_id;

  IF new_order_id IS NULL THEN
    SELECT id INTO existing_order_id FROM public.orders WHERE stripe_session_id = p_session_id;
    RETURN existing_order_id;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    item_count := (item->>'quantity')::integer;
    UPDATE public.products
      SET stock = stock - item_count
      WHERE id = (item->>'product_id')::uuid AND stock >= item_count;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Insufficient stock for product %', item->>'product_id';
    END IF;

    INSERT INTO public.order_items (order_id, product_id, title, unit_price, quantity, size, color)
    VALUES (new_order_id, (item->>'product_id')::uuid, item->>'title', (item->>'unit_price')::numeric,
      item_count, item->>'size', item->>'color');
  END LOOP;

  RETURN new_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_paid_order(text, uuid, numeric, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paid_order(text, uuid, numeric, jsonb, jsonb) TO service_role;
