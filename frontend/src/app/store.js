import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../features/auth/authSlice';
import cartReducer from '../features/cart/cartSlice';
import uiReducer from '../features/ui/uiSlice';
import assistantReducer from '../features/assistant/assistantSlice';

// Store global : une seule source de vérité pour la session (auth), le panier (cart)
// les préférences d'interface (ui : thème clair / sombre) et la conversation avec l'assistant.
export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    ui: uiReducer,
    assistant: assistantReducer,
  },
});
