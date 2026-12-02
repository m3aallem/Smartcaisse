const mongoose = require('mongoose');

const CATEGORIES = ['Boissons chaudes', 'Boissons froides', 'Plats', 'Desserts', 'Snacks'];

// Entité 3 : Produit du menu (café, jus, plat...).
// Le coût (cost) permet de calculer la marge dans le tableau de bord.
const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Le nom est obligatoire'], trim: true, unique: true },
    category: {
      type: String,
      enum: { values: CATEGORIES, message: 'Catégorie invalide : {VALUE}' },
      required: [true, 'La catégorie est obligatoire'],
    },
    price: { type: Number, required: true, min: [0, 'Le prix doit être positif'] }, // prix de vente en DT
    cost: { type: Number, default: 0, min: 0 }, // coût de revient en DT
    available: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model('Product', productSchema);
