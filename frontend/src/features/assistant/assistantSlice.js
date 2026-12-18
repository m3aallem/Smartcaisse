import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api, { getErrorMessage } from '../../api/axios';

// Conversation avec l'assistant du gérant, gardée dans le store : elle reste affichée
// quand le gérant change de page puis revient.
export const askAssistant = createAsyncThunk('assistant/ask', async ({ question, intent, lang }, { rejectWithValue }) => {
  try {
    const { data } = await api.post('/assistant/ask', { question, intent, lang });
    return data;
  } catch (error) {
    return rejectWithValue(getErrorMessage(error));
  }
});

let nextId = 1;

const assistantSlice = createSlice({
  name: 'assistant',
  initialState: { messages: [], loading: false },
  reducers: {
    clearConversation(state) {
      state.messages = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(askAssistant.pending, (state, action) => {
        state.loading = true;
        const { question, intent } = action.meta.arg;
        // Une correction d'intention ne répète pas la question à l'écran.
        if (!intent) state.messages.push({ id: nextId++, role: 'user', text: question });
      })
      .addCase(askAssistant.fulfilled, (state, action) => {
        state.loading = false;
        state.messages.push({ id: nextId++, role: 'assistant', ...action.payload });
      })
      .addCase(askAssistant.rejected, (state, action) => {
        state.loading = false;
        state.messages.push({ id: nextId++, role: 'assistant', error: true, answer: action.payload });
      });
  },
});

export const { clearConversation } = assistantSlice.actions;
export default assistantSlice.reducer;
