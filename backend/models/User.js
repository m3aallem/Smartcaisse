const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Entité 1 : Utilisateur (le personnel du restaurant).
// Deux rôles : "admin" (gérant) et "serveur" (utilisateur standard).
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Le nom est obligatoire'], trim: true },
    email: {
      type: String,
      required: [true, "L'email est obligatoire"],
      unique: true, // index unique dans MongoDB : deux comptes ne peuvent pas avoir le même email
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Email invalide'],
    },
    password: {
      type: String,
      required: [true, 'Le mot de passe est obligatoire'],
      minlength: [6, 'Le mot de passe doit contenir au moins 6 caractères'],
      select: false, // jamais renvoyé par défaut dans les requêtes find()
    },
    role: { type: String, enum: ['admin', 'serveur'], default: 'serveur' },
  },
  {
    timestamps: true, // ajoute createdAt et updatedAt automatiquement
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Relation 1:1 avec Profile, déclarée comme "champ virtuel" :
// rien n'est stocké dans User, Mongoose cherche le Profile dont le champ "user" vaut _id.
userSchema.virtual('profile', {
  ref: 'Profile',
  localField: '_id',
  foreignField: 'user',
  justOne: true,
});

// Middleware Mongoose "pre save" : s'exécute avant chaque enregistrement.
// On hache le mot de passe seulement s'il a été créé ou modifié.
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(10); // 10 = coût du hachage (2^10 itérations)
  this.password = await bcrypt.hash(this.password, salt);
});

// Méthode d'instance : compare un mot de passe en clair avec le hash stocké.
userSchema.methods.matchPassword = function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
