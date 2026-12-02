const mongoose = require('mongoose');

// Entité 5 : Avis client (interaction).
// Le client note sa commande de 1 à 5 après le repas (via un lien ou un QR code).
// unique: true sur "order" : un seul avis par commande.
const reviewSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 500 },
    customerName: { type: String, trim: true, maxlength: 60 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Review', reviewSchema);
