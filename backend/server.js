// Charge les variables du fichier .env dans process.env (en local).
// Sur Render, elles sont définies dans le tableau de bord du service.
require('dotenv').config({ quiet: true });

const connectDB = require('./config/db');
const app = require('./app');
const { warmUpAiService } = require('./services/aiForecast');

const PORT = process.env.PORT || 5000;

// On démarre le serveur HTTP seulement une fois la base de données connectée.
connectDB().then(() => {
  app.listen(PORT, () => console.log(`API SmartCaisse démarrée sur le port ${PORT}`));
  warmUpAiService(); // réveille le service IA pour que le premier tableau de bord soit rapide
});
