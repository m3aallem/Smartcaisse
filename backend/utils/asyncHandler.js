// Enveloppe un contrôleur async : si la promesse est rejetée (erreur dans un await),
// l'erreur est transmise à next(), donc au middleware d'erreur central.
// Cela évite d'écrire un try/catch dans chaque contrôleur.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
