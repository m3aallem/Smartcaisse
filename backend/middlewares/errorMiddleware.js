// Route inconnue : crée une erreur 404 et la passe au gestionnaire d'erreurs.
const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Route introuvable : ${req.method} ${req.originalUrl}`));
};

// Gestionnaire d'erreurs central. Express le reconnaît grâce à ses 4 paramètres (err, req, res, next).
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Si aucun code d'erreur n'a été fixé avant, c'est une erreur serveur (500).
  let statusCode = res.statusCode >= 400 ? res.statusCode : 500;
  let message = err.message;

  // Identifiant MongoDB mal formé (ex : /api/products/123)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Identifiant invalide : ${err.value}`;
  }
  // Données qui ne respectent pas le schéma Mongoose
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  }
  // Valeur déjà existante sur un champ unique (email, nom de produit...)
  if (err.code === 11000) {
    statusCode = 409;
    message = `Valeur déjà utilisée : ${Object.keys(err.keyValue).join(', ')}`;
  }
  // Jeton JWT invalide ou expiré
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Non autorisé : jeton invalide ou expiré';
  }

  res.status(statusCode).json({
    message,
    // La pile d'appels n'est montrée qu'en développement
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });
};

module.exports = { notFound, errorHandler };
