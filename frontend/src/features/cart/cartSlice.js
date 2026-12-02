import { createSlice } from '@reduxjs/toolkit';

// Panier de la caisse : la commande en cours de saisie, avant envoi à l'API.
const cartSlice = createSlice({
  name: 'cart',
  initialState: { tableNumber: '', items: [] }, // items : [{ product: {_id, name, price}, quantity }]
  reducers: {
    setTable(state, action) {
      state.tableNumber = action.payload;
    },
    addItem(state, action) {
      const product = action.payload;
      const line = state.items.find((i) => i.product._id === product._id);
      if (line) line.quantity += 1;
      else state.items.push({ product: { _id: product._id, name: product.name, price: product.price }, quantity: 1 });
    },
    decrementItem(state, action) {
      const line = state.items.find((i) => i.product._id === action.payload);
      if (!line) return;
      line.quantity -= 1;
      if (line.quantity <= 0) state.items = state.items.filter((i) => i.product._id !== action.payload);
    },
    removeItem(state, action) {
      state.items = state.items.filter((i) => i.product._id !== action.payload);
    },
    clearCart(state) {
      state.items = [];
      state.tableNumber = '';
    },
  },
});

// Sélecteur : valeur calculée à partir du state (le total n'est pas stocké, il est dérivé).
export const selectCartTotal = (state) =>
  state.cart.items.reduce((sum, i) => sum + i.quantity * i.product.price, 0);

export const { setTable, addItem, decrementItem, removeItem, clearCart } = cartSlice.actions;
export default cartSlice.reducer;
