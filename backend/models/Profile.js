const mongoose = require('mongoose');

// Entité 2 : Profil (relation 1:1 avec User).
// "unique: true" sur le champ user garantit qu'un utilisateur n'a qu'un seul profil.
const profileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    phone: { type: String, trim: true },
    position: {
      type: String,
      enum: ['Gérant', 'Serveur', 'Barista', 'Cuisinier', 'Caissier'],
      default: 'Serveur',
    },
    bio: { type: String, maxlength: 300 },
    hireDate: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Profile', profileSchema);
