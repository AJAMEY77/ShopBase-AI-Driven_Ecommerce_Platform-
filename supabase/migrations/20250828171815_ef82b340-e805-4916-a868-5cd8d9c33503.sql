-- First, let's add more product categories and sample data
UPDATE products SET category = 'electronics' WHERE name = 'Wireless Headphones';
UPDATE products SET category = 'electronics' WHERE name = 'Laptop Stand';
UPDATE products SET category = 'books' WHERE name = 'Coffee Mug';
UPDATE products SET category = 'fashion' WHERE name = 'Water Bottle';

-- Add address to profiles table
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS address TEXT;

-- Create saved_items table for user's saved products
CREATE TABLE IF NOT EXISTS public.saved_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, product_id)
);

-- Enable RLS on saved_items
ALTER TABLE public.saved_items ENABLE ROW LEVEL SECURITY;

-- Create policies for saved_items
CREATE POLICY "Users can view their own saved items" 
ON public.saved_items 
FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can add their own saved items" 
ON public.saved_items 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own saved items" 
ON public.saved_items 
FOR DELETE 
USING (auth.uid() = user_id);

-- Create recently_viewed table for AI recommendations
CREATE TABLE IF NOT EXISTS public.recently_viewed (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid,
  product_id uuid NOT NULL,
  viewed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  session_id TEXT -- for anonymous users
);

-- Enable RLS on recently_viewed
ALTER TABLE public.recently_viewed ENABLE ROW LEVEL SECURITY;

-- Create policies for recently_viewed
CREATE POLICY "Users can view their own recently viewed items" 
ON public.recently_viewed 
FOR SELECT 
USING (auth.uid() = user_id OR session_id = current_setting('app.session_id', true));

CREATE POLICY "Users can add their own recently viewed items" 
ON public.recently_viewed 
FOR INSERT 
WITH CHECK (auth.uid() = user_id OR session_id = current_setting('app.session_id', true));

-- Insert more diverse products
INSERT INTO public.products (name, description, price, category, image_url, stock_quantity) VALUES
-- Electronics
('iPhone 15 Pro', 'Latest smartphone with titanium design and A17 Pro chip', 999.99, 'electronics', 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=500', 25),
('MacBook Air M3', 'Ultra-thin laptop with M3 chip and all-day battery life', 1299.99, 'electronics', 'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=500', 15),
('Samsung 4K TV', '55-inch Smart TV with HDR and streaming apps', 699.99, 'electronics', 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=500', 12),
('AirPods Pro', 'Wireless earbuds with active noise cancellation', 249.99, 'electronics', 'https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?w=500', 50),
('iPad Pro', 'Professional tablet with M2 chip and Apple Pencil support', 899.99, 'electronics', 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=500', 20),

-- Fashion
('Nike Air Max', 'Comfortable running shoes with air cushioning', 129.99, 'fashion', 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500', 40),
('Levi\'s Denim Jacket', 'Classic blue denim jacket for casual wear', 89.99, 'fashion', 'https://images.unsplash.com/photo-1544966503-7cc5ac882d5f?w=500', 30),
('Ray-Ban Sunglasses', 'Aviator style sunglasses with UV protection', 159.99, 'fashion', 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=500', 35),
('Cashmere Sweater', 'Luxury wool sweater for winter comfort', 199.99, 'fashion', 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=500', 18),
('Leather Handbag', 'Genuine leather handbag with multiple compartments', 249.99, 'fashion', 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=500', 22),

-- Books
('The Great Gatsby', 'Classic American novel by F. Scott Fitzgerald', 12.99, 'books', 'https://images.unsplash.com/photo-1543002588-bfa74002ed7e?w=500', 100),
('Programming Mastery', 'Complete guide to modern software development', 49.99, 'books', 'https://images.unsplash.com/photo-1532012197267-da84d127e765?w=500', 45),
('Cooking Essentials', 'Master the art of cooking with this comprehensive guide', 29.99, 'books', 'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?w=500', 60),
('Digital Marketing', 'Modern strategies for online business growth', 39.99, 'books', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500', 35),
('Mindfulness Journey', 'A guide to meditation and mental wellness', 24.99, 'books', 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=500', 75)
ON CONFLICT (name) DO NOTHING;