const jwt = require('jsonwebtoken');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');

// Middleware sentinelle "protect" : vérifie le jeton JWT envoyé dans l'en-tête
// Authorization: Bearer <token>. S'il est valide, l'utilisateur est attaché à req.user.
const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    res.status(401);
    throw new Error('Non autorisé : jeton manquant');
  }

  const token = header.split(' ')[1];
  // jwt.verify lance une erreur si la signature est fausse ou si le jeton a expiré
  // (gérée par le middleware d'erreur).
  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  const user = await User.findById(decoded.id); // le mot de passe est exclu (select: false)
  if (!user) {
    res.status(401);
    throw new Error('Non autorisé : utilisateur introuvable');
  }

  req.user = user;
  next(); // on passe au middleware ou au contrôleur suivant
});

// Middleware de rôle : à placer APRÈS protect. Exemple : authorize('admin').
const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    res.status(403);
    return next(new Error('Accès refusé : rôle insuffisant'));
  }
  next();
};

module.exports = { protect, authorize };
