// Run by the docker-compose healthcheck: `mongosh --quiet --file /scripts/init-replica.js`.
// Idempotent — initiates rs0 on the first run, then only checks that this node is PRIMARY.
//
// The member host is `localhost:27017` so apps on the host machine can connect with
// `?replicaSet=rs0` (the driver connects to whatever host the replica set config advertises).

const REPLICA_SET = 'rs0';
const MEMBER_HOST = 'localhost:27017';

let status;
try {
  status = rs.status();
} catch (err) {
  if (err.codeName !== 'NotYetInitialized') throw err;
  print(`initiating replica set ${REPLICA_SET} with member ${MEMBER_HOST}`);
  rs.initiate({ _id: REPLICA_SET, members: [{ _id: 0, host: MEMBER_HOST }] });
  quit(1); // not healthy yet; the next healthcheck run confirms PRIMARY
}

const isPrimary = status.members.some((m) => m.self && m.stateStr === 'PRIMARY');
if (!isPrimary) {
  print(`replica set ${REPLICA_SET} has no PRIMARY yet`);
  quit(1);
}
quit(0);
