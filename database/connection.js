const { openDatabase } = require("./open");

let connection = null;
let statements = new Map();

const closeDb = () => {
  if (connection) connection.close();
  connection = null;
  statements = new Map();
};

const connect = (file) => {
  const db = openDatabase(file);
  closeDb();
  connection = db;
  return connection;
};

const getDb = () => {
  if (!connection)
    throw new Error("The database is not open. Call connect first.");
  return connection;
};

const statement = (sql) => {
  let prepared = statements.get(sql);
  if (!prepared) {
    prepared = getDb().prepare(sql);
    statements.set(sql, prepared);
  }
  return prepared;
};

const transaction = (fn) => getDb().transaction(fn)();

module.exports = { connect, getDb, statement, transaction, closeDb };
