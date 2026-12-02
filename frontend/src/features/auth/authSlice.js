import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api, { getErrorMessage } from '../../api/axios';

const STORAGE_KEY = 'smartcaisse_user';

// Session : on relit l'utilisateur sauvegardé pour rester connecté après un rafraîchissement.
const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
};

// Actions asynchrones (thunks) : appel API, puis Redux génère 3 actions automatiquement :
// pending (en cours), fulfilled (succès) et rejected (échec).
export const login = createAsyncThunk('auth/login', async (credentials, { rejectWithValue }) => {
  try {
    const { data } = await api.post('/auth/login', credentials);
    return data;
  } catch (error) {
    return rejectWithValue(getErrorMessage(error));
  }
});

export const register = createAsyncThunk('auth/register', async (form, { rejectWithValue }) => {
  try {
    const { data } = await api.post('/auth/register', form);
    return data;
  } catch (error) {
    return rejectWithValue(getErrorMessage(error));
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState: { user: readStoredUser(), loading: false, error: null },
  reducers: {
    logout(state) {
      state.user = null;
      localStorage.removeItem(STORAGE_KEY);
    },
    clearError(state) {
      state.error = null;
    },
  },
  // Réactions aux actions des thunks. Redux Toolkit utilise Immer :
  // on peut "modifier" state directement, une copie immuable est créée en coulisse.
  extraReducers: (builder) => {
    const pending = (state) => {
      state.loading = true;
      state.error = null;
    };
    const fulfilled = (state, action) => {
      state.loading = false;
      state.user = action.payload; // { _id, name, email, role, token }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(action.payload));
    };
    const rejected = (state, action) => {
      state.loading = false;
      state.error = action.payload;
    };
    builder
      .addCase(login.pending, pending)
      .addCase(login.fulfilled, fulfilled)
      .addCase(login.rejected, rejected)
      .addCase(register.pending, pending)
      .addCase(register.fulfilled, fulfilled)
      .addCase(register.rejected, rejected);
  },
});

export const { logout, clearError } = authSlice.actions;
export default authSlice.reducer;
