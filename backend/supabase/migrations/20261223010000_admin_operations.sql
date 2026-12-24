ALTER TABLE public.profiles
  ADD COLUMN is_blocked boolean NOT NULL DEFAULT false;

UPDATE public.profiles AS p
SET created_at = u.created_at
FROM auth.users AS u
WHERE u.id = p.id;

ALTER TABLE public.products
  ADD COLUMN is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN variant_stock jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(variant_stock) = 'object');

ALTER TABLE public.orders
  ADD COLUMN internal_note text NOT NULL DEFAULT '',
  ADD COLUMN refund_status text NOT NULL DEFAULT 'none'
    CHECK (refund_status IN ('none', 'manual_required', 'manual_complete'));

ALTER TABLE public.reviews
  ADD COLUMN moderation_status text NOT NULL DEFAULT 'approved'
    CHECK (moderation_status IN ('pending', 'approved', 'hidden')),
  ADD COLUMN admin_reply text NOT NULL DEFAULT '',
  ADD COLUMN moderated_at timestamptz,
  ADD COLUMN moderated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.reviews
  ALTER COLUMN moderation_status SET DEFAULT 'pending';

ALTER TABLE public.return_requests
  ADD COLUMN restocked_at timestamptz;

CREATE TABLE public.discount_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code = upper(btrim(code)) AND length(code) BETWEEN 1 AND 64),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed', 'free_shipping')),
  amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  minimum_spend numeric(10, 2) NOT NULL DEFAULT 0 CHECK (minimum_spend >= 0),
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit >= 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code)
);

CREATE TABLE public.homepage_content (
  section text PRIMARY KEY CHECK (section IN ('hero', 'split', 'promo')),
  content jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(content) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL
);

CREATE INDEX profiles_created_at_idx ON public.profiles (created_at DESC);
CREATE INDEX orders_created_status_idx ON public.orders (created_at DESC, status);
CREATE INDEX products_low_stock_idx ON public.products (stock) WHERE is_published;
CREATE INDEX reviews_moderation_created_idx ON public.reviews (moderation_status, created_at DESC);
CREATE INDEX discount_codes_active_idx ON public.discount_codes (active, expires_at);

ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homepage_content ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.discount_codes, public.homepage_content
  FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.discount_codes, public.homepage_content TO service_role;
GRANT ALL PRIVILEGES ON TABLE
  public.profiles, public.products, public.orders, public.reviews, public.return_requests
  TO service_role;

DROP POLICY products_read_all ON public.products;
CREATE POLICY products_read_published
  ON public.products FOR SELECT TO anon, authenticated
  USING (is_published);

DROP POLICY reviews_read_all ON public.reviews;
CREATE POLICY reviews_read_approved
  ON public.reviews FOR SELECT TO anon, authenticated
  USING (moderation_status = 'approved');

CREATE OR REPLACE FUNCTION public.admin_cancel_order(
  p_order_id uuid,
  p_restock_stock boolean,
  p_manual_refund_recorded boolean
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_order public.orders;
  item record;
  variant_key text;
BEGIN
  SELECT * INTO target_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF target_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Order is already cancelled';
  END IF;
  IF target_order.status = 'cancellation_pending' THEN
    RAISE EXCEPTION 'Customer cancellation is still in progress';
  END IF;

  UPDATE public.orders
  SET status = 'cancelled',
      refund_status = CASE
        WHEN target_order.status IN ('paid', 'shipped', 'delivered')
          THEN CASE WHEN p_manual_refund_recorded
            THEN 'manual_complete' ELSE 'manual_required' END
        ELSE 'none'
      END
  WHERE id = p_order_id
  RETURNING * INTO target_order;

  IF p_restock_stock THEN
    FOR item IN
      SELECT product_id, quantity, size, color
      FROM public.order_items
      WHERE order_id = p_order_id
    LOOP
      IF item.product_id IS NOT NULL THEN
        variant_key := item.size || '::' || item.color;
        UPDATE public.products
        SET stock = stock + item.quantity,
            variant_stock = CASE
              WHEN jsonb_typeof(variant_stock) = 'object' AND variant_stock <> '{}'::jsonb
                THEN jsonb_set(
                  variant_stock,
                  ARRAY[variant_key],
                  to_jsonb(COALESCE(NULLIF(variant_stock ->> variant_key, '')::integer, 0) + item.quantity),
                  true
                )
              ELSE variant_stock
            END
        WHERE id = item.product_id;
      END IF;
    END LOOP;
  END IF;

  RETURN target_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_receive_return(
  p_return_id uuid,
  p_restock_stock boolean
)
RETURNS public.return_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_return public.return_requests;
  item record;
  variant_key text;
BEGIN
  SELECT * INTO target_return
  FROM public.return_requests
  WHERE id = p_return_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF target_return.status NOT IN ('approved', 'shipped', 'received') THEN
    RAISE EXCEPTION 'Return is not ready to be received';
  END IF;

  IF p_restock_stock AND target_return.restocked_at IS NULL THEN
    SELECT product_id, quantity, size, color INTO item
    FROM public.order_items
    WHERE id = target_return.order_item_id
      AND order_id = target_return.order_id;

    IF FOUND AND item.product_id IS NOT NULL THEN
      variant_key := item.size || '::' || item.color;
      UPDATE public.products
      SET stock = stock + target_return.quantity,
          variant_stock = CASE
            WHEN jsonb_typeof(variant_stock) = 'object' AND variant_stock <> '{}'::jsonb
              THEN jsonb_set(
                variant_stock,
                ARRAY[variant_key],
                to_jsonb(COALESCE(NULLIF(variant_stock ->> variant_key, '')::integer, 0) + target_return.quantity),
                true
              )
            ELSE variant_stock
          END
      WHERE id = item.product_id;
    END IF;
  END IF;

  UPDATE public.return_requests
  SET status = 'received',
      restocked_at = CASE
        WHEN p_restock_stock THEN COALESCE(restocked_at, now())
        ELSE restocked_at
      END,
      updated_at = now()
  WHERE id = p_return_id
  RETURNING * INTO target_return;

  RETURN target_return;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancel_order(uuid, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_receive_return(uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_order(uuid, boolean, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_receive_return(uuid, boolean) TO service_role;
