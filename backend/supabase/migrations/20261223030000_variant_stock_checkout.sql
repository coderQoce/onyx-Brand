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
  variant_key text;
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
    variant_key := COALESCE(item->>'size', '') || '::' || COALESCE(item->>'color', '');

    UPDATE public.products
      SET stock = stock - item_count,
          variant_stock = CASE
            WHEN jsonb_typeof(variant_stock) = 'object' AND variant_stock <> '{}'::jsonb
              THEN jsonb_set(
                variant_stock,
                ARRAY[variant_key],
                to_jsonb((variant_stock->>variant_key)::integer - item_count),
                false
              )
            ELSE COALESCE(variant_stock, '{}'::jsonb)
          END
      WHERE id = (item->>'product_id')::uuid
        AND stock >= item_count
        AND (
          COALESCE(variant_stock, '{}'::jsonb) = '{}'::jsonb
          OR (
            jsonb_typeof(variant_stock) = 'object'
            AND variant_stock ? variant_key
            AND COALESCE(variant_stock->>variant_key, '') ~ '^[0-9]+$'
            AND (variant_stock->>variant_key)::integer >= item_count
          )
        );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Insufficient stock for product % and variant %', item->>'product_id', variant_key;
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

CREATE OR REPLACE FUNCTION public.complete_customer_order_cancellation(
  p_order_id uuid,
  p_user_id uuid,
  p_restock_stock boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_status text;
  item record;
  variant_key text;
BEGIN
  SELECT o.status INTO current_status
  FROM public.orders AS o
  WHERE o.id = p_order_id AND o.user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF current_status = 'cancelled' THEN
    RETURN true;
  END IF;
  IF current_status <> 'cancellation_pending' THEN
    RETURN false;
  END IF;

  UPDATE public.orders
  SET status = 'cancelled'
  WHERE id = p_order_id;

  IF p_restock_stock THEN
    FOR item IN
      SELECT oi.product_id, oi.quantity, oi.size, oi.color
      FROM public.order_items AS oi
      WHERE oi.order_id = p_order_id
    LOOP
      IF item.product_id IS NOT NULL THEN
        variant_key := COALESCE(item.size, '') || '::' || COALESCE(item.color, '');
        UPDATE public.products
        SET stock = stock + item.quantity,
            variant_stock = CASE
              WHEN jsonb_typeof(variant_stock) = 'object' AND variant_stock <> '{}'::jsonb
                THEN jsonb_set(
                  variant_stock,
                  ARRAY[variant_key],
                  to_jsonb(COALESCE(NULLIF(variant_stock->>variant_key, '')::integer, 0) + item.quantity),
                  true
                )
              ELSE variant_stock
            END
        WHERE id = item.product_id;
      END IF;
    END LOOP;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_customer_order_cancellation(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_customer_order_cancellation(uuid, uuid, boolean) TO service_role;
