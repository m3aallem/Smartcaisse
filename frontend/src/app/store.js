import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../features/auth/authSlice';
import cartReducer from '../features/cart/cartSlice';

// Store global : une seule source de vérité pour la session (auth) et le panier (cart).
export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
  },
});
