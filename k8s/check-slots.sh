#!/usr/bin/env bash
# Consistency check: each slot's `booked` must equal the sum of its reservations' `people`.
set -euo pipefail
# --eval "$(cat)": mongosh runs stdin as ONE program, not line by line like a typed REPL session
kubectl -n amaken exec -i mongo-0 -c mongo -- sh -c \
  'mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "$(cat)"' <<'EOF'
const r = db.getSiblingDB('amaken_reservations');
const want = {};
r.reservations.aggregate([{ $group: { _id: '$date', people: { $sum: '$people' } } }]).forEach(x => { want[x._id.toISOString()] = x.people; });
let bad = 0;
r.slots.find().forEach(s => {
  const w = want[s.start.toISOString()] || 0;
  if (w !== s.booked) { bad++; print('MISMATCH', s.start.toISOString(), 'booked:', s.booked, 'reservations:', w); }
});
print(bad ? bad + ' mismatched slot(s)' : 'all slots consistent');
EOF
