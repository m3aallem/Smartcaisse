const User = require('../models/User');
const Profile = require('../models/Profile');
const asyncHandler = require('../utils/asyncHandler');

// @desc   Liste du personnel avec leur profil
// @route  GET /api/users  (admin)
const getUsers = asyncHandler(async (req, res) => {
  // populate('profile') remplit le champ virtuel 1:1 avec le document Profile.
  const users = await User.find().populate('profile').sort({ createdAt: -1 });
  res.status(200).json(users);
});

// @desc   Changer le rôle d'un utilisateur
// @route  PUT /api/users/:id/role  (admin)
const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!['admin', 'serveur'].includes(role)) {
    res.status(400);
    throw new Error('Rôle invalide (admin ou serveur)');
  }
  if (req.params.id === req.user._id.toString()) {
    res.status(400);
    throw new Error('Vous ne pouvez pas modifier votre propre rôle');
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { role },
    { returnDocument: 'after', runValidators: true } // renvoie le document APRÈS modification
  );
  if (!user) {
    res.status(404);
    throw new Error('Utilisateur introuvable');
  }
  res.status(200).json(user);
});

// @desc   Supprimer un utilisateur (et son profil)
// @route  DELETE /api/users/:id  (admin)
const deleteUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) {
    res.status(400);
    throw new Error('Vous ne pouvez pas supprimer votre propre compte');
  }
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error('Utilisateur introuvable');
  }
  await Profile.deleteOne({ user: user._id });
  res.status(200).json({ message: 'Utilisateur supprimé' });
});

module.exports = { getUsers, updateUserRole, deleteUser };
