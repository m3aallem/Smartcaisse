const mongoose = require('mongoose');

// Une ligne de commande : quel produit, en quelle quantité, à quel prix.
// "_id: false" : les lignes n'ont pas besoin de leur propre identifiant.
const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    // > 0 et non >= 1 : une caisse importée peut vendre au poids (0,5 kg).
    quantity: { type: Number, required: true, min: [0.001, 'Quantité invalide'] },
    unitPrice: { type: Number, required: true, min: 0 }, // prix figé au moment de la vente
  },
  { _id: false }
);

// Entité 4 : Commande.
// - Relation Many-to-Many (N:N) avec Product : une commande contient plusieurs produits,
//   et un produit apparaît dans plusieurs commandes. Le tableau "items" contient des ObjectId
//   avec ref: 'Product' (plus la quantité et le prix, d'où les sous-documents).
// - Relation 1:N avec User : un serveur crée plusieurs commandes, une commande a un seul serveur.
const orderSchema = new mongoose.Schema(
  {
    tableNumber: { type: Number, required: [true, 'Le numéro de table est obligatoire'], min: 1 },
    server: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: {
      type: [orderItemSchema],
      validate: [(items) => items.length > 0, 'La commande doit contenir au moins un produit'],
    },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['en_cours', 'payee', 'annulee'], default: 'en_cours' },
    paidAt: { type: Date },
    cancelReason: { type: String, trim: true },
    // Commandes importées depuis l'export d'une autre caisse :
    // importKey = "jour|n° de ticket", unique, pour ne jamais importer deux fois le même ticket ;
    // importBatch = identifiant de l'import, pour pouvoir l'annuler d'un clic.
    importKey: { type: String },
    importBatch: { type: String, index: true },
  },
  { timestamps: true }
);

// Index unique partiel : seules les commandes importées ont une importKey.
orderSchema.index({ importKey: 1 }, { unique: true, partialFilterExpression: { importKey: { $type: 'string' } } });

module.exports = mongoose.model('Order', orderSchema);
