import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    );

    const { userId, sessionId, productId, cartData } = await req.json();
    
    console.log('AI Recommendations called:', { userId, sessionId, productId, cartData });

    // Step 1: Track the current product view
    if (productId) {
      await trackProductView(supabaseClient, userId, sessionId, productId);
    }

    // Step 2: Get AI-powered recommendations
    const recommendations = await getSmartRecommendations(supabaseClient, userId, sessionId, cartData);

    return new Response(JSON.stringify({ recommendations }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
    
  } catch (error) {
    console.error('Error in AI recommendations:', error);
    return new Response(JSON.stringify({ 
      error: error.message,
      recommendations: [] 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

async function trackProductView(supabaseClient: any, userId: string | null, sessionId: string | null, productId: string) {
  try {
    const viewData: any = {
      product_id: productId,
      viewed_at: new Date().toISOString()
    };

    if (userId) {
      viewData.user_id = userId;
    } else if (sessionId) {
      viewData.session_id = sessionId;
    }

    const { error } = await supabaseClient
      .from('recently_viewed')
      .insert(viewData);

    if (error) {
      console.error('Error tracking product view:', error);
    }
  } catch (error) {
    console.error('Error in trackProductView:', error);
  }
}

async function getSmartRecommendations(supabaseClient: any, userId: string | null, sessionId: string | null, cartData: any[] = []) {
  try {
    // Step 1: Get user's viewing history to understand preferences
    let recentViews = [];
    
    if (userId) {
      const { data } = await supabaseClient
        .from('recently_viewed')
        .select(`
          product_id,
          viewed_at,
          products (
            id, category, price, name
          )
        `)
        .eq('user_id', userId)
        .order('viewed_at', { ascending: false })
        .limit(20);
      
      recentViews = data || [];
    } else if (sessionId) {
      const { data } = await supabaseClient
        .from('recently_viewed')
        .select(`
          product_id,
          viewed_at,
          products (
            id, category, price, name
          )
        `)
        .eq('session_id', sessionId)
        .order('viewed_at', { ascending: false })
        .limit(10);
      
      recentViews = data || [];
    }

    // Step 2: Analyze cart contents for category preferences
    const cartAnalysis = await analyzeCartContents(supabaseClient, cartData);
    
    // Step 3: AI-based analysis of user preferences
    const userProfile = analyzeUserBehavior(recentViews, cartAnalysis);
    
    // Step 4: Get all available products for filtering
    const { data: allProducts } = await supabaseClient
      .from('products')
      .select('*')
      .gt('stock_quantity', 0);

    if (!allProducts?.length) return [];

    // Step 5: Apply AI scoring algorithm
    const scoredProducts = allProducts
      .map(product => ({
        ...product,
        aiScore: calculateAIScore(product, userProfile, recentViews, cartAnalysis)
      }))
      .filter(product => {
        // Don't recommend recently viewed products or products already in cart
        const recentlyViewed = recentViews.some(view => 
          view.products?.id === product.id
        );
        const inCart = cartData.some(cartItem => cartItem.productId === product.id);
        
        // If cart has items, strongly prefer products from cart categories
        if (cartAnalysis.totalCartItems > 0 && Object.keys(cartAnalysis.cartCategories).length > 0) {
          const isInCartCategory = product.category && cartAnalysis.cartCategories[product.category];
          // Only recommend products from categories in cart when cart has items
          return !recentlyViewed && !inCart && isInCartCategory && product.aiScore > 0;
        }
        
        return !recentlyViewed && !inCart && product.aiScore > 0;
      })
      .sort((a, b) => b.aiScore - a.aiScore)
      .slice(0, 8); // Return top 8 recommendations

    console.log('Generated AI recommendations:', scoredProducts.length);
    return scoredProducts;

  } catch (error) {
    console.error('Error in getSmartRecommendations:', error);
    
    // Fallback: Return popular products if AI fails
    const { data: fallbackProducts } = await supabaseClient
      .from('products')
      .select('*')
      .gt('stock_quantity', 0)
      .order('stock_quantity', { ascending: false })
      .limit(8);

    return fallbackProducts || [];
  }
}

async function analyzeCartContents(supabaseClient: any, cartData: any[]) {
  if (!cartData || cartData.length === 0) {
    return { cartCategories: {}, totalCartItems: 0 };
  }

  try {
    // Get product details for cart items
    const productIds = cartData.map(item => item.productId);
    const { data: cartProducts } = await supabaseClient
      .from('products')
      .select('id, category')
      .in('id', productIds);

    const cartCategories: { [key: string]: number } = {};
    let totalCartItems = 0;

    cartData.forEach(cartItem => {
      const product = cartProducts?.find((p: any) => p.id === cartItem.productId);
      if (product?.category) {
        cartCategories[product.category] = (cartCategories[product.category] || 0) + cartItem.quantity;
        totalCartItems += cartItem.quantity;
      }
    });

    return { cartCategories, totalCartItems };
  } catch (error) {
    console.error('Error analyzing cart contents:', error);
    return { cartCategories: {}, totalCartItems: 0 };
  }
}

function analyzeUserBehavior(recentViews: any[], cartAnalysis: any = {}): any {
  if (!recentViews.length && !cartAnalysis.totalCartItems) {
    return {
      preferredCategories: {},
      priceRange: { min: 0, max: Infinity },
      viewingPatterns: {},
      confidence: 0,
      cartWeight: 0
    };
  }

  // Analyze category preferences with recency weighting
  const categoryPreferences: { [key: string]: number } = {};
  const pricePoints: number[] = [];
  const viewingTimes: number[] = [];

  recentViews.forEach((view, index) => {
    if (!view.products) return;
    
    const recencyWeight = Math.exp(-index * 0.1); // Exponential decay for older views
    const category = view.products.category;
    const price = view.products.price;
    
    categoryPreferences[category] = (categoryPreferences[category] || 0) + recencyWeight;
    pricePoints.push(price);
    
    // Analyze viewing patterns (time-based)
    const viewTime = new Date(view.viewed_at);
    viewingTimes.push(viewTime.getHours());
  });

  // Calculate price range preferences (handle empty pricePoints)
  const avgPrice = pricePoints.length > 0 ? pricePoints.reduce((a, b) => a + b, 0) / pricePoints.length : 0;
  const priceStdDev = pricePoints.length > 0 ? Math.sqrt(
    pricePoints.reduce((sq, price) => sq + Math.pow(price - avgPrice, 2), 0) / pricePoints.length
  ) : 0;

  // Merge category preferences from viewing history and cart
  const combinedCategories: { [key: string]: number } = { ...categoryPreferences };
  
  // Give extra weight to cart categories (they represent intent to buy)
  if (cartAnalysis.cartCategories) {
    Object.entries(cartAnalysis.cartCategories).forEach(([category, count]) => {
      combinedCategories[category] = (combinedCategories[category] || 0) + (count as number) * 2; // Double weight for cart items
    });
  }

  return {
    preferredCategories: combinedCategories,
    priceRange: {
      min: Math.max(0, avgPrice - priceStdDev),
      max: avgPrice + priceStdDev
    },
    averagePrice: avgPrice,
    viewingPatterns: analyzeViewingPatterns(viewingTimes),
    confidence: Math.min((recentViews.length + (cartAnalysis.totalCartItems || 0)) / 10, 1), // Cart items increase confidence
    cartWeight: cartAnalysis.totalCartItems || 0
  };
}

function analyzeViewingPatterns(viewingTimes: number[]): any {
  const hourCounts: { [key: number]: number } = {};
  viewingTimes.forEach(hour => {
    hourCounts[hour] = (hourCounts[hour] || 0) + 1;
  });
  
  return {
    peakHours: Object.entries(hourCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .map(([hour]) => parseInt(hour)),
    totalSessions: viewingTimes.length
  };
}

function calculateAIScore(product: any, userProfile: any, recentViews: any[], cartAnalysis: any): number {
  let score = 0;
  
  // Base score
  score += 10;
  
  // CRITICAL: Cart category matching - highest priority
  const isInCartCategory = product.category && cartAnalysis.cartCategories && cartAnalysis.cartCategories[product.category];
  if (isInCartCategory) {
    // Give massive boost for products in cart categories
    const cartCategoryWeight = cartAnalysis.cartCategories[product.category];
    score += cartCategoryWeight * 100; // Very high weight for cart categories
  }
  
  // Category preference scoring from viewing history (lower priority than cart)
  const categoryPreference = userProfile.preferredCategories[product.category] || 0;
  score += categoryPreference * 20; // Reduced weight compared to cart categories
  
  // Price preference scoring
  if (userProfile.averagePrice && product.price) {
    const priceDistance = Math.abs(product.price - userProfile.averagePrice);
    const maxDistance = userProfile.averagePrice;
    const priceScore = Math.max(0, 15 - (priceDistance / maxDistance) * 15);
    score += priceScore;
  }
  
  // Stock quantity boost (availability)
  score += Math.min(product.stock_quantity / 10, 5);
  
  // Popular products get slight boost
  score += Math.min(product.stock_quantity / 50, 3);
  
  // Only apply diversity boost if cart is empty or has very few items
  if (!cartAnalysis.totalCartItems || cartAnalysis.totalCartItems < 2) {
    const dominantCategory = Object.entries(userProfile.preferredCategories)
      .sort(([,a], [,b]) => (b as number) - (a as number))[0];
    
    if (dominantCategory && dominantCategory[1] as number > 5) {
      if (product.category !== dominantCategory[0]) {
        score += 5; // Diversity bonus only when cart is empty
      }
    }
  }
  
  // Confidence weighting - reduce score if we don't have enough data
  score *= (0.3 + 0.7 * userProfile.confidence);
  
  // Add small random factor to prevent identical recommendations
  score += Math.random() * 2;
  
  return Math.max(0, score);
}