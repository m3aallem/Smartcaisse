const express = require('express');
const cors = require('cors');
const { notFound, errorHandler } = require('./middlewares/errorMiddleware');

const app = express();

// CORS : autorise le front-end (autre domaine, ex : Vercel) à appeler l'API.
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      // Pas d'origine = appel direct (Postman, curl) : autorisé.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`Origine non autorisée par CORS : ${origin}`));
    },
  })
);

// Lit le corps JSON des requêtes et le place dans req.body.
// Les imports de caisse ont leur propre limite (voir routes/importRoutes.js), lue avant celle-ci.
app.use('/api/import', require('./routes/importRoutes'));
app.use(express.json());

// Route de santé : utile pour vérifier que l'API est en ligne (Render).
app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok', service: 'SmartCaisse API' }));

// Montage des routes par ressource.
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/profiles', require('./routes/profileRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/reviews', require('./routes/reviewRoutes'));
app.use('/api/stats', require('./routes/statsRoutes'));
app.use('/api/assistant', require('./routes/assistantRoutes'));

// Toujours en dernier : route inconnue puis gestion centrale des erreurs.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
