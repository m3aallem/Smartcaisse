const jwt = require('jsonwebtoken');

// Crée un jeton JWT signé avec la clé secrète du serveur.
// Le "payload" contient seulement l'identifiant de l'utilisateur (jamais le mot de passe).
const generateToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

module.exports = generateToken;
