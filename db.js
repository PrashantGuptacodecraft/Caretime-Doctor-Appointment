const bcrypt = require("bcryptjs"),
  { doctors } = require("./booking");
let db, initPromise;
const mysql = !!process.env.MYSQL_URL;
async function query(sql, ...args) {
  if (mysql) return (await db.execute(sql, args))[0];
  const s = db.prepare(sql);
  if (/^select/i.test(sql)) return s.all(...args);
  const r = s.run(...args);
  return { insertId: Number(r.lastInsertRowid), affectedRows: r.changes };
}
async function one(...args) {
  return (await query(...args))[0];
}
async function init() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const dbFile =
      process.env.DB_FILE ||
      (process.env.VERCEL ? "/tmp/clinic.sqlite" : "clinic.sqlite");
    db = mysql
      ? require("mysql2/promise").createPool(process.env.MYSQL_URL)
      : new (require("node:sqlite").DatabaseSync)(dbFile);
  const id = mysql ? "INT PRIMARY KEY AUTO_INCREMENT" : "INTEGER PRIMARY KEY";
  for (const sql of [
    "users(id " +
      id +
      ",name VARCHAR(90),email VARCHAR(120) UNIQUE,pw VARCHAR(100),role VARCHAR(20),active INT DEFAULT 1,ver INT DEFAULT 0,field VARCHAR(60),city VARCHAR(70),fee INT,years INT,degree VARCHAR(80),resetHash VARCHAR(70),expires BIGINT)",
    "visits(id " +
      id +
      ",patient INT,doctor INT,daystr VARCHAR(10),tm VARCHAR(5),status VARCHAR(16),livekey VARCHAR(70) UNIQUE,reminded INT DEFAULT 0, FOREIGN KEY(patient) REFERENCES users(id), FOREIGN KEY(doctor) REFERENCES users(id))",
    "blocks(doctor INT,daystr VARCHAR(10),tm VARCHAR(5),PRIMARY KEY(doctor,daystr,tm))",
    "messages(id " +
      id +
      ",uid INT,body VARCHAR(400),sent VARCHAR(20),stamp VARCHAR(40))",
    "settings(id INT PRIMARY KEY,cutoff INT,reminder INT)",
  ])
    await query("CREATE TABLE IF NOT EXISTS " + sql);
  if (!(await one("SELECT id FROM settings")))
    await query("INSERT INTO settings VALUES(1,120,24)");
  if (!(await one("SELECT id FROM users"))) {
    const password = await bcrypt.hash(
      process.env.SEED_PASSWORD || "Demo@123",
      10,
    );
    for (const [name, mail, role] of [
      ["Clinic Admin", "admin", "admin"],
      ["Asha Sharma", "patient", "patient"],
    ])
      await query(
        "INSERT INTO users(name,email,role,pw) VALUES(?,?,?,?)",
        name,
        mail + "@demo.test",
        role,
        password,
      );
    for (const [i, d] of doctors.entries())
      await query(
        "INSERT INTO users(name,email,role,pw,field,city,fee,years,degree) VALUES(?,?,?,?,?,?,?,?,?)",
        d.name,
        "doctor" + (i || "") + "@demo.test",
        "doctor",
        password,
        d.field,
        ["Ghaziabad", "Noida", "Ghaziabad"][i],
        d.fee,
        [9, 14, 8][i],
        ["MBBS, MD", "MD, DM", "MBBS, MD"][i],
      );
  }
  })();
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}
module.exports = { query, one, init };
