import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  category: string;
  stock_quantity: number;
}

export const useRecommendations = () => {
  const { user } = useAuth();
  const { cartItems } = useCart();
  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRecommendations();
  }, [user, cartItems]);

  const fetchRecommendations = async () => {
    try {
      const sessionId = !user ? (
        sessionStorage.getItem('session_id') || 
        (() => {
          const id = Math.random().toString(36).substring(2, 15);
          sessionStorage.setItem('session_id', id);
          return id;
        })()
      ) : null;

      // Get cart data for category analysis
      const cartData = cartItems.map(item => ({
        productId: item.product_id,
        quantity: item.quantity,
        category: null // Will be fetched in edge function
      }));

      // Call AI recommendations edge function
      const { data, error } = await supabase.functions.invoke('ai-recommendations', {
        body: {
          userId: user?.id || null,
          sessionId: sessionId,
          productId: null, // Just fetching recommendations, not tracking a view
          cartData: cartData
        }
      });

      if (error) {
        console.error('AI recommendations error:', error);
        // Fallback to basic recommendations
        return await fetchFallbackRecommendations();
      }

      setRecommendations(data?.recommendations || []);
    } catch (error) {
      console.error('Error fetching AI recommendations:', error);
      await fetchFallbackRecommendations();
    } finally {
      setLoading(false);
    }
  };

  const fetchFallbackRecommendations = async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('stock_quantity', { ascending: false })
        .limit(8);

      if (error) throw error;
      setRecommendations(data || []);
    } catch (error) {
      console.error('Fallback recommendations error:', error);
      setRecommendations([]);
    }
  };

  const trackProductView = async (productId: string) => {
    try {
      const sessionId = !user ? (
        sessionStorage.getItem('session_id') || 
        (() => {
          const id = Math.random().toString(36).substring(2, 15);
          sessionStorage.setItem('session_id', id);
          return id;
        })()
      ) : null;

      // Get cart data for category analysis
      const cartData = cartItems.map(item => ({
        productId: item.product_id,
        quantity: item.quantity,
        category: null // Will be fetched in edge function
      }));

      // Call AI recommendations to track the view and get updated recommendations
      const { data, error } = await supabase.functions.invoke('ai-recommendations', {
        body: {
          userId: user?.id || null,
          sessionId: sessionId,
          productId: productId,
          cartData: cartData
        }
      });

      if (error) {
        console.error('Error tracking product view:', error);
        return;
      }

      // Update recommendations based on this new view
      if (data?.recommendations) {
        setRecommendations(data.recommendations);
      }
    } catch (error) {
      console.error('Error in trackProductView:', error);
    }
  };

  return {
    recommendations: recommendations.slice(0, 4), // Show 4 on homepage
    loading,
    trackProductView,
    refreshRecommendations: fetchRecommendations
  };
};