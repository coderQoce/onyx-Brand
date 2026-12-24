CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  is_admin boolean NOT NULL DEFAULT false
);

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  "group" text NOT NULL CHECK ("group" IN ('tops', 'bottoms')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  price numeric(10, 2) NOT NULL CHECK (price >= 0),
  discount numeric(5, 2) NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 100),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  category_id uuid NOT NULL REFERENCES public.categories (id) ON DELETE RESTRICT,
  colors jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(colors) = 'array'),
  sizes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sizes) = 'array'),
  description text NOT NULL DEFAULT '',
  image_urls text[] NOT NULL DEFAULT ARRAY[]::text[]
    CHECK (
      array_ndims(image_urls) = 1
      AND cardinality(image_urls) = 3
      AND array_position(image_urls, NULL) IS NULL
    ),
  is_bestseller boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'shipped', 'delivered')),
  total numeric(10, 2) NOT NULL CHECK (total >= 0),
  shipping_address jsonb NOT NULL CHECK (jsonb_typeof(shipping_address) = 'object'),
  stripe_session_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products (id) ON DELETE SET NULL,
  title text NOT NULL,
  unit_price numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  size text NOT NULL,
  color text NOT NULL
);

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);

CREATE TABLE public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = btrim(email) AND email <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX products_category_created_at_idx
  ON public.products (category_id, created_at DESC);
CREATE INDEX products_bestseller_created_at_idx
  ON public.products (created_at DESC) WHERE is_bestseller;
CREATE INDEX orders_user_created_at_idx
  ON public.orders (user_id, created_at DESC);
CREATE INDEX order_items_order_id_idx
  ON public.order_items (order_id);
CREATE INDEX reviews_product_created_at_idx
  ON public.reviews (product_id, created_at DESC);
CREATE UNIQUE INDEX newsletter_subscribers_email_unique_idx
  ON public.newsletter_subscribers (lower(email));

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND is_admin
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, name)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data ->> 'name',
      NEW.raw_user_meta_data ->> 'full_name',
      ''
    )
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.profiles,
  public.categories,
  public.products,
  public.orders,
  public.order_items,
  public.reviews,
  public.newsletter_subscribers
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE
  public.profiles,
  public.categories,
  public.products,
  public.orders,
  public.order_items,
  public.reviews,
  public.newsletter_subscribers
TO service_role;

GRANT SELECT ON TABLE public.categories, public.products, public.reviews
TO anon, authenticated;
GRANT SELECT ON TABLE public.profiles, public.orders, public.order_items
TO authenticated;
GRANT UPDATE (name) ON TABLE public.profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.categories, public.products, public.orders, public.order_items
TO authenticated;
GRANT INSERT ON TABLE public.reviews TO authenticated;
GRANT INSERT ON TABLE public.newsletter_subscribers TO anon, authenticated;

CREATE POLICY profiles_select_own
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY profiles_update_own_name
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY categories_read_all
  ON public.categories FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY categories_admin_insert
  ON public.categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY categories_admin_update
  ON public.categories FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY categories_admin_delete
  ON public.categories FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY products_read_all
  ON public.products FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY products_admin_insert
  ON public.products FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY products_admin_update
  ON public.products FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY products_admin_delete
  ON public.products FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY orders_read_own
  ON public.orders FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY orders_admin_insert
  ON public.orders FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY orders_admin_update
  ON public.orders FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY orders_admin_delete
  ON public.orders FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY order_items_read_own
  ON public.order_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders
      WHERE orders.id = order_items.order_id
        AND orders.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY order_items_admin_insert
  ON public.order_items FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY order_items_admin_update
  ON public.order_items FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY order_items_admin_delete
  ON public.order_items FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY reviews_read_all
  ON public.reviews FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY reviews_insert_after_paid_order
  ON public.reviews FOR INSERT TO authenticated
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

CREATE POLICY newsletter_insert_all
  ON public.newsletter_subscribers FOR INSERT TO anon, authenticated
  WITH CHECK (true);

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;


CREATE POLICY product_images_public_read
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'product-images');

CREATE POLICY product_images_admin_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND (SELECT public.is_admin())
    AND lower(name) ~ '\.(jpg|jpeg|png)$'
    AND metadata ->> 'mimetype' IN ('image/jpeg', 'image/png')
    AND CASE
      WHEN COALESCE(metadata ->> 'size', '') ~ '^[0-9]{1,7}$'
        THEN (metadata ->> 'size')::bigint BETWEEN 1 AND 5242880
      ELSE false
    END
  );

CREATE POLICY product_images_admin_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (SELECT public.is_admin())
  )
  WITH CHECK (
    bucket_id = 'product-images'
    AND (SELECT public.is_admin())
    AND lower(name) ~ '\.(jpg|jpeg|png)$'
    AND metadata ->> 'mimetype' IN ('image/jpeg', 'image/png')
    AND CASE
      WHEN COALESCE(metadata ->> 'size', '') ~ '^[0-9]{1,7}$'
        THEN (metadata ->> 'size')::bigint BETWEEN 1 AND 5242880
      ELSE false
    END
  );

CREATE POLICY product_images_admin_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (SELECT public.is_admin())
  );
