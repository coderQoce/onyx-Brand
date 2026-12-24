ALTER TABLE public.profiles
  ADD COLUMN phone text,
  ADD COLUMN birthday date,
  ADD COLUMN avatar_url text,
  ADD COLUMN avatar_storage_path text,
  ADD COLUMN size_profile jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(size_profile) = 'object');

ALTER TABLE public.orders
  DROP CONSTRAINT orders_status_check,
  ADD CONSTRAINT orders_status_check
    CHECK (status IN ('pending', 'paid', 'shipped', 'delivered', 'cancellation_pending', 'cancelled')),
  ADD COLUMN tracking_number text;

ALTER TABLE public.reviews
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  name text NOT NULL,
  line1 text NOT NULL,
  line2 text,
  city text NOT NULL,
  state text,
  postal_code text NOT NULL,
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX customer_addresses_one_default_per_user
  ON public.customer_addresses (user_id)
  WHERE is_default;

CREATE TABLE public.wishlist_items (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items (id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (request_type IN ('return', 'exchange')),
  quantity integer NOT NULL CHECK (quantity > 0),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'approved', 'rejected', 'shipped', 'received', 'refunded', 'exchanged')),
  admin_note text NOT NULL DEFAULT '',
  customer_tracking_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX return_requests_one_active_per_item
  ON public.return_requests (order_item_id)
  WHERE status IN ('requested', 'approved', 'shipped', 'received');

CREATE INDEX return_requests_user_created_at_idx
  ON public.return_requests (user_id, created_at DESC);

CREATE TABLE public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  order_updates boolean NOT NULL DEFAULT true,
  promotions boolean NOT NULL DEFAULT false,
  newsletter boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 5000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
  admin_reply text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX support_messages_user_created_at_idx
  ON public.support_messages (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.set_default_customer_address(p_user_id uuid, p_address_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  selected_id uuid;
BEGIN
  PERFORM 1
  FROM public.customer_addresses
  WHERE user_id = p_user_id
  FOR UPDATE;

  UPDATE public.customer_addresses
  SET is_default = false, updated_at = now()
  WHERE user_id = p_user_id AND is_default;

  UPDATE public.customer_addresses
  SET is_default = true, updated_at = now()
  WHERE user_id = p_user_id AND id = p_address_id
  RETURNING id INTO selected_id;

  IF selected_id IS NULL THEN
    RAISE EXCEPTION 'Address not found';
  END IF;

  RETURN selected_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_customer_order_cancellation(p_order_id uuid, p_user_id uuid)
RETURNS TABLE(order_id uuid, previous_status text, stripe_session_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_order record;
BEGIN
  SELECT o.id, o.status, o.stripe_session_id
  INTO target_order
  FROM public.orders AS o
  WHERE o.id = p_order_id AND o.user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF target_order.status NOT IN ('pending', 'paid', 'cancellation_pending') THEN
    RETURN;
  END IF;

  UPDATE public.orders
  SET status = 'cancellation_pending'
  WHERE id = target_order.id;

  order_id := target_order.id;
  previous_status := target_order.status;
  stripe_session_id := target_order.stripe_session_id;
  RETURN NEXT;
END;
$$;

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
      SELECT oi.product_id, oi.quantity
      FROM public.order_items AS oi
      WHERE oi.order_id = p_order_id
    LOOP
      IF item.product_id IS NOT NULL THEN
        UPDATE public.products
        SET stock = stock + item.quantity
        WHERE id = item.product_id;
      END IF;
    END LOOP;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_default_customer_address(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_customer_address(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.claim_customer_order_cancellation(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_customer_order_cancellation(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.complete_customer_order_cancellation(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_customer_order_cancellation(uuid, uuid, boolean) TO service_role;

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.customer_addresses,
  public.wishlist_items,
  public.return_requests,
  public.notification_preferences,
  public.support_messages
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.customer_addresses,
  public.wishlist_items,
  public.return_requests,
  public.notification_preferences,
  public.support_messages
TO authenticated;

GRANT UPDATE (phone, birthday, size_profile)
  ON TABLE public.profiles TO authenticated;
GRANT UPDATE (rating, comment, updated_at) ON TABLE public.reviews TO authenticated;
GRANT UPDATE (status, customer_tracking_number)
  ON TABLE public.return_requests TO authenticated;
GRANT ALL PRIVILEGES ON TABLE
  public.customer_addresses,
  public.wishlist_items,
  public.return_requests,
  public.notification_preferences,
  public.support_messages
TO service_role;

CREATE POLICY customer_addresses_select_own
  ON public.customer_addresses FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY customer_addresses_insert_own
  ON public.customer_addresses FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY customer_addresses_update_own
  ON public.customer_addresses FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY customer_addresses_delete_own
  ON public.customer_addresses FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY wishlist_items_select_own
  ON public.wishlist_items FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY wishlist_items_insert_own
  ON public.wishlist_items FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY wishlist_items_delete_own
  ON public.wishlist_items FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY return_requests_select_own
  ON public.return_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY return_requests_insert_own
  ON public.return_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'requested'
    AND EXISTS (
      SELECT 1 FROM public.orders
      WHERE orders.id = return_requests.order_id
        AND orders.user_id = (SELECT auth.uid())
        AND orders.status IN ('shipped', 'delivered')
    )
    AND EXISTS (
      SELECT 1 FROM public.order_items
      WHERE order_items.id = return_requests.order_item_id
        AND order_items.order_id = return_requests.order_id
        AND return_requests.quantity <= order_items.quantity
    )
  );
CREATE POLICY return_requests_update_shipping
  ON public.return_requests FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND status = 'approved')
  WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'shipped');

CREATE POLICY notification_preferences_select_own
  ON public.notification_preferences FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY notification_preferences_insert_own
  ON public.notification_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY notification_preferences_update_own
  ON public.notification_preferences FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY support_messages_select_own
  ON public.support_messages FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY support_messages_insert_own
  ON public.support_messages FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY reviews_update_own_after_paid_order
  ON public.reviews FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.order_items
      JOIN public.orders ON orders.id = order_items.order_id
      WHERE orders.user_id = (SELECT auth.uid())
        AND orders.status IN ('paid', 'shipped', 'delivered')
        AND order_items.product_id = reviews.product_id
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.order_items
      JOIN public.orders ON orders.id = order_items.order_id
      WHERE orders.user_id = (SELECT auth.uid())
        AND orders.status IN ('paid', 'shipped', 'delivered')
        AND order_items.product_id = reviews.product_id
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-avatars', 'profile-avatars', true, 5242880, ARRAY['image/jpeg', 'image/png']::text[])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY profile_avatars_public_read
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'profile-avatars');
CREATE POLICY profile_avatars_owner_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'profile-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND lower(name) ~ '\.(jpg|jpeg|png)$'
    AND metadata ->> 'mimetype' IN ('image/jpeg', 'image/png')
    AND CASE
      WHEN COALESCE(metadata ->> 'size', '') ~ '^[0-9]{1,7}$'
        THEN (metadata ->> 'size')::bigint BETWEEN 1 AND 5242880
      ELSE false
    END
  );
CREATE POLICY profile_avatars_owner_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'profile-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'profile-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND lower(name) ~ '\.(jpg|jpeg|png)$'
    AND metadata ->> 'mimetype' IN ('image/jpeg', 'image/png')
    AND CASE
      WHEN COALESCE(metadata ->> 'size', '') ~ '^[0-9]{1,7}$'
        THEN (metadata ->> 'size')::bigint BETWEEN 1 AND 5242880
      ELSE false
    END
  );
CREATE POLICY profile_avatars_owner_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'profile-avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
