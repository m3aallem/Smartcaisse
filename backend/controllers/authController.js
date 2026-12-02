const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const generateToken = require('../utils/generateToken');

// Réponse commune après inscription ou connexion : infos publiques + jeton.
const sendAuthResponse = (res, statusCode, user) => {
  res.status(statusCode).json({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    token: generateToken(user._id),
  });
};

// @desc   Inscription
// @route  POST /api/auth/register  (publique)
const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    res.status(400);
    throw new Error('Nom, email et mot de passe sont obligatoires');
  }

  const exists = await User.findOne({ email: email.toLowerCase() });
  if (exists) {
    res.status(409);
    throw new Error('Un compte existe déjà avec cet email');
  }

  // Le rôle n'est jamais pris dans req.body (sinon n'importe qui pourrait se déclarer admin).
  // Exception pratique : le tout premier compte créé devient admin (le gérant).
  const isFirstUser = (await User.countDocuments()) === 0;

  // User.create déclenche le middleware pre('save') qui hache le mot de passe.
  const user = await User.create({
    name,
    email,
    password,
    role: isFirstUser ? 'admin' : 'serveur',
  });

  sendAuthResponse(res, 201, user);
});

// @desc   Connexion
// @route  POST /api/auth/login  (publique)
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400);
    throw new Error('Email et mot de passe sont obligatoires');
  }

  // +password : on demande explicitement le hash, exclu par défaut (select: false).
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

  // Même message dans les deux cas pour ne pas révéler si l'email existe.
  if (!user || !(await user.matchPassword(password))) {
    res.status(401);
    throw new Error('Email ou mot de passe incorrect');
  }

  sendAuthResponse(res, 200, user);
});

// @desc   Utilisateur connecté (vérifie que le jeton est toujours valide)
// @route  GET /api/auth/me  (privée)
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('profile');
  res.status(200).json(user);
});

module.exports = { register, login, getMe };
