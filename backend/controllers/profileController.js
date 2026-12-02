const Profile = require('../models/Profile');
const asyncHandler = require('../utils/asyncHandler');

// @desc   Mon profil
// @route  GET /api/profiles/me  (privée)
const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({ user: req.user._id }).populate('user', 'name email role');
  if (!profile) {
    res.status(404);
    throw new Error("Profil non encore créé");
  }
  res.status(200).json(profile);
});

// @desc   Créer ou mettre à jour mon profil
// @route  PUT /api/profiles/me  (privée)
const upsertMyProfile = asyncHandler(async (req, res) => {
  // On ne garde que les champs autorisés (le client ne peut pas changer "user").
  const { phone, position, bio, hireDate } = req.body;

  // upsert: true -> crée le profil s'il n'existe pas encore, sinon le met à jour.
  const profile = await Profile.findOneAndUpdate(
    { user: req.user._id },
    { phone, position, bio, hireDate },
    { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).populate('user', 'name email role');

  res.status(200).json(profile);
});

module.exports = { getMyProfile, upsertMyProfile };
