const mongoose = require('mongoose');

// Ouvre la connexion à MongoDB (Atlas en ligne, ou local en développement).
// mongoose.connect() renvoie une promesse : on l'attend avec await.
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB connecté : ${conn.connection.host}`);
  } catch (error) {
    console.error(`Erreur de connexion MongoDB : ${error.message}`);
    process.exit(1); // Sans base de données, l'API ne peut pas fonctionner : on arrête le processus.
  }
};

module.exports = connectDB;
