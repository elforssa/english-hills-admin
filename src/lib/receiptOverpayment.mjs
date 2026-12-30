// A payment above what is due (walk-through finding 21, 2026-12-28). Display only: the receipt form
// warns while the amount is typed, under the same condition as its refusal on save
// (« Le paiement dépasse le solde de … MAD. »). The amounts, what is sent and the server's own
// refusal stay exactly as they are. `format` is the form's money formatter.

/** The warning when `payment` exceeds `net - paidBefore`, else null. */
export function overpaymentWarning({ net, paidBefore, payment }, format = String) {
  const due = Number(net) - Number(paidBefore);
  const paid = Number(payment);
  if (!Number.isFinite(due) || !Number.isFinite(paid) || !(paid > due)) return null;
  return `Le montant payé dépasse le solde dû de ${format(due)} MAD (${format(paid - due)} MAD de trop). Ramenez-le à ${format(due)} MAD au plus : l’enregistrement sera refusé sinon.`;
}
