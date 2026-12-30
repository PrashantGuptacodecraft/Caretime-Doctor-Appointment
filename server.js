if (!process.env.VERCEL) process.chdir(__dirname);
if (require("fs").existsSync(".env")) process.loadEnvFile(".env");
process.env.TZ = "Asia/Kolkata";
const express = require("express"),
  crypto = require("crypto"),
  bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken");
const { init, one, query: q } = require("./db");
const {
  slots,
  dayKey,
  checkAvailability,
  bookAppointment,
} = require("./booking");
const app = express(),
  env = process.env,
  secret = env.JWT_SECRET || crypto.randomBytes(40).toString("hex");
if (env.VERCEL && !env.JWT_SECRET)
  console.warn(
    "Caretime: JWT_SECRET is not set. Sessions will reset on serverless cold starts. Set JWT_SECRET in Vercel Environment Variables.",
  );
let lastReminderRun = 0;
const smtp = env.SMTP_URL
  ? require("nodemailer").createTransport(env.SMTP_URL)
  : null;
const clean = (x) => String(x ?? "").trim(),
  hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
function need(ok, msg = "Access denied", status = 400) {
  if (!ok) throw Object.assign(new Error(msg), { status });
}
const days = () =>
  Array.from({ length: 7 }, (_, i) => {
    let d = new Date();
    d.setDate(d.getDate() + i);
    return dayKey(d);
  });
const start = (a) => new Date(a.daystr + "T" + a.tm + ":00");
const fields = "id,name,email,role,active,field,city,fee,years,degree";
const join =
  "SELECT v.*,p.name AS patientName,d.name AS doctorName FROM visits v JOIN users p ON p.id=v.patient JOIN users d ON d.id=v.doctor ";
let tail = Promise.resolve();
function serial(job) {
  const run = tail.then(job);
  tail = run.catch(() => {});
  return run;
}
async function notify(uid, body) {
  const row = await q(
    "INSERT INTO messages(uid,body,sent,stamp) VALUES(?,?,?,?)",
    uid,
    body,
    "In app",
    new Date().toISOString(),
  );
  if (!smtp) return;
  const { email } = await one("SELECT email FROM users WHERE id=?", uid);
  if (email.includes("@"))
    smtp
      .sendMail({
        from: env.MAIL_FROM,
        to: email,
        subject: "Caretime update",
        text: body,
      })
      .then(
        () => "Emailed",
        () => "Mail failed",
      )
      .then((s) =>
        serial(() =>
          q("UPDATE messages SET sent=? WHERE id=?", s, row.insertId),
        ),
      )
      .catch(console.error);
}
async function alertVisit(id, label) {
  const a = await one(join + "WHERE v.id=?", id);
  const text = label + " • " + a.daystr + " at " + a.tm + " IST";
  await notify(a.patient, a.doctorName + " — " + text);
  await notify(a.doctor, a.patientName + " — " + text);
}
async function reminders() {
  const { reminder } = await one("SELECT * FROM settings");
  for (const a of await q(
    "SELECT * FROM visits WHERE status='Booked' AND reminded=0",
  )) {
    const left = start(a) - Date.now();
    if (left > 0 && left <= reminder * 3600000) {
      await alertVisit(a.id, "Appointment reminder");
      await q("UPDATE visits SET reminded=1 WHERE id=?", a.id);
    }
  }
}
app.use(express.json({ limit: "16kb" }));
app.use(express.static("public"));
for (const file of [
  "booking.js",
  "tests.js",
  "node_modules/react/umd/react.production.min.js",
  "node_modules/react-dom/umd/react-dom.production.min.js",
  "node_modules/htm/dist/htm.umd.js",
  "node_modules/bootstrap/dist/css/bootstrap.min.css",
])
  app.get("/" + file.split("/").pop(), (req, res) =>
    res.sendFile(__dirname + "/" + file),
  );
function token(u) {
  return jwt.sign({ id: u.id, ver: u.ver }, secret, { expiresIn: "6h" });
}
const validContact = (x) =>
  x.length <= 120 && /^(?:[^\s@]+@[^\s@]+\.[^\s@]+|\d{10})$/.test(x);
async function api(req) {
  const b = req.body || {},
    op = req.params.op,
    mail = clean(b.email).toLowerCase(),
    pw = clean(b.password),
    name = clean(b.name);
  const validate = () =>
    need(
      pw.length >= 8 && pw.length <= 64,
      "Use 8 to 64 characters for the password",
    );
  if (op === "register" || op === "login") {
    need(validContact(mail), "Enter a valid email or 10-digit phone");
    let u = await one("SELECT * FROM users WHERE email=?", mail);
    if (op === "register") {
      validate();
      need(
        name && name.length <= 60 && b.accept,
        "Enter your name and accept the demo terms",
      );
      need(!u, "This contact is registered");
      await q(
        "INSERT INTO users(name,email,pw,role) VALUES(?,?,?,'patient')",
        name,
        mail,
        await bcrypt.hash(pw, 10),
      );
      u = await one("SELECT * FROM users WHERE email=?", mail);
      await notify(u.id, "Your patient account is ready.");
    } else need(u?.active && (await bcrypt.compare(pw, u.pw)), "Invalid login");
    return { token: token(u) };
  }
  if (op === "forgot") {
    need(
      smtp,
      "Email reset requires SMTP. For the local demo use a demo login.",
    );
    const u = await one("SELECT * FROM users WHERE email=?", mail);
    if (u && mail.includes("@")) {
      const key = crypto.randomBytes(32).toString("hex");
      await q(
        "UPDATE users SET resetHash=?,expires=? WHERE id=?",
        hash(key),
        Date.now() + 900000,
        u.id,
      );
      smtp
        .sendMail({
          from: env.MAIL_FROM,
          to: mail,
          subject: "Reset password",
          text:
            (env.BASE_URL ||
              (req.headers["x-forwarded-proto"] || req.protocol || "http") +
                "://" +
                req.get("host")) +
            "/#reset=" +
            key,
        })
        .catch(console.error);
    }
    return {};
  }
  if (op === "reset") {
    validate();
    need(
      (
        await q(
          "UPDATE users SET pw=?,ver=ver+1,resetHash=NULL WHERE resetHash=? AND expires>?",
          await bcrypt.hash(pw, 10),
          hash(clean(b.key)),
          Date.now(),
        )
      ).affectedRows,
      "Invalid or expired link",
    );
    return {};
  }
  let auth;
  try {
    auth = jwt.verify((req.headers.authorization || "").slice(7), secret);
  } catch {
    need(false, "Please sign in", 401);
  }
  const u = await one(
    "SELECT * FROM users WHERE id=? AND active=1 AND ver=?",
    auth.id,
    auth.ver,
  );
  need(u, "Session expired", 401);
  const admin = u.role === "admin",
    doctor = u.role === "doctor",
    patient = u.role === "patient",
    id = Number(b.id) || 0;
  const config = await one("SELECT * FROM settings");
  if (op === "logout") {
    await q("UPDATE users SET ver=ver+1 WHERE id=?", u.id);
    return {};
  }
  if (op === "state") {
    if (env.VERCEL && Date.now() - lastReminderRun > 60000) {
      lastReminderRun = Date.now();
      await reminders().catch(console.error);
    }
    const ds = days(),
      docs = await q(
        "SELECT id,name,field,city,degree,years,fee FROM users WHERE role='doctor' AND active=1",
      );
    const calendar = await q(
      "SELECT doctor,daystr AS date,tm AS time FROM visits WHERE status='Booked' AND daystr>=?",
      ds[0],
    );
    const blocks = await q("SELECT * FROM blocks WHERE daystr>=?", ds[0]);
    return {
      me: await one("SELECT " + fields + " FROM users WHERE id=?", u.id),
      days: ds,
      docs,
      calendar,
      blocks,
      config,
      now: Date.now(),
      users: admin ? await q("SELECT " + fields + " FROM users") : [],
      visits: await q(
        join +
          (admin ? "" : doctor ? "WHERE v.doctor=? " : "WHERE v.patient=? ") +
          "ORDER BY v.daystr,v.tm",
        ...(admin ? [] : [u.id]),
      ),
      messages: await q(
        "SELECT * FROM messages WHERE uid=? ORDER BY id DESC LIMIT 100",
        u.id,
      ),
    };
  }
  if (op === "profile") {
    need(name && name.length <= 60, "Enter a name");
    await q("UPDATE users SET name=? WHERE id=?", name, u.id);
    return {};
  }
  if (op === "block") {
    need(
      doctor && days().includes(b.date) && slots.includes(b.time),
      "Select a valid slot",
    );
    const args = [u.id, b.date, b.time];
    need(
      !(await one("SELECT id FROM visits WHERE livekey=?", args.join("/"))),
      "Already booked",
    );
    if (b.closed) await q("INSERT INTO blocks VALUES(?,?,?)", ...args);
    else
      await q(
        "DELETE FROM blocks WHERE doctor=? AND daystr=? AND tm=?",
        ...args,
      );
    return {};
  }
  if (["book", "move", "cancel", "complete"].includes(op)) {
    const a =
      op === "book" ? null : await one("SELECT * FROM visits WHERE id=?", id);
    if (op !== "book")
      need(a?.status === "Booked", "Appointment is no longer active");
    if (op === "complete") {
      need(
        doctor && a.doctor === u.id && start(a) <= new Date(),
        "Only the assigned doctor can complete a started visit",
      );
      await q("UPDATE visits SET status='Completed' WHERE id=?", id);
      await alertVisit(id, "Completed");
      return {};
    }
    need(a ? admin || (patient && a.patient === u.id) : patient);
    if (op === "cancel") {
      need(
        admin || start(a) - Date.now() >= config.cutoff * 60000,
        "Too late to cancel online. Contact the administrator.",
      );
      await q(
        "UPDATE visits SET status='Cancelled',livekey=NULL WHERE id=?",
        id,
      );
      await alertVisit(id, "Cancelled");
      return {};
    }
    const d = a ? a.doctor : Number(b.doctor) || 0;
    need(
      await one(
        "SELECT id FROM users WHERE role='doctor' AND active=1 AND id=?",
        d,
      ),
      "Doctor unavailable",
    );
    const cal = await q(
      "SELECT doctor,daystr AS date,tm AS time FROM visits WHERE doctor=? AND status='Booked' UNION ALL SELECT doctor,daystr,tm FROM blocks WHERE doctor=?",
      d,
      d,
    );
    const available = (db, x, date, time, now) =>
      checkAvailability(db, x, date, time, now, (n) => n === d);
    const result = bookAppointment(
      cal,
      { patient: u.name, doctor: d, date: b.date, time: b.time },
      available,
    );
    need(result === "Booked", result);
    const key = [d, b.date, b.time].join("/");
    let visit = id;
    if (a)
      await q(
        "UPDATE visits SET daystr=?,tm=?,livekey=?,reminded=0 WHERE id=?",
        b.date,
        b.time,
        key,
        id,
      );
    else
      visit = (
        await q(
          "INSERT INTO visits(patient,doctor,daystr,tm,status,livekey) VALUES(?,?,?,?,'Booked',?)",
          u.id,
          d,
          b.date,
          b.time,
          key,
        )
      ).insertId;
    await alertVisit(visit, a ? "Rescheduled" : "Booked");
    return { id: visit };
  }
  need(admin);
  if (op === "settings") {
    need(
      [b.cutoff, b.reminder].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 10080,
      ),
      "Invalid setting",
    );
    await q("UPDATE settings SET cutoff=?,reminder=?", b.cutoff, b.reminder);
    return {};
  }
  if (op === "user") {
    const old = await one("SELECT * FROM users WHERE id=?", id);
    need(!id || (old && old.id !== u.id), "Cannot change own role");
    need(
      name &&
        name.length <= 60 &&
        validContact(mail) &&
        ["doctor", "admin", "patient"].includes(b.role),
      "Check user details",
    );
    if (old && (old.role !== b.role || !b.active))
      need(
        !(await one(
          "SELECT id FROM visits WHERE status='Booked' AND (patient=? OR doctor=?)",
          id,
          id,
        )),
        "Resolve active bookings first",
      );
    const vals = [
      name,
      mail,
      b.role,
      Number(!!b.active),
      clean(b.field),
      clean(b.city),
      Number(b.fee) || 0,
      Number(b.years) || 0,
      clean(b.degree),
    ];
    need(
      vals[6] >= 0 &&
        vals[7] >= 0 &&
        (b.role !== "doctor" || (vals[4] && vals[5])),
      "Check doctor details",
    );
    if (id)
      await q(
        "UPDATE users SET name=?,email=?,role=?,active=?,field=?,city=?,fee=?,years=?,degree=?,ver=ver+1 WHERE id=?",
        ...vals,
        id,
      );
    else {
      validate();
      await q(
        "INSERT INTO users(name,email,role,active,field,city,fee,years,degree,pw) VALUES(?,?,?,?,?,?,?,?,?,?)",
        ...vals,
        await bcrypt.hash(pw, 10),
      );
    }
    return {};
  }
  need(false, "Unknown request");
}
app.get("/api/health", async (req, res) => {
  try {
    await init();
    res.json({
      ok: true,
      db: env.MYSQL_URL ? "mysql" : "sqlite",
      vercel: !!env.VERCEL,
      time: new Date().toISOString(),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "Database initialization failed" });
  }
});
app.post("/api/:op", async (req, res) => {
  try {
    await init();
    res.json(await serial(() => api(req)));
  } catch (e) {
    const duplicate = /unique constraint|duplicate entry/i.test(e.message);
    if (!e.status && !duplicate) console.error(e);
    res
      .status(e.status || 409)
      .json({
        error: e.status
          ? e.message
          : duplicate
            ? "Already taken. Refresh and retry."
            : "Could not save change.",
      });
  }
});
if (require.main === module) {
  init()
    .then(() => {
      app.listen(env.PORT || 3000, "127.0.0.1", () =>
        console.log("Caretime ready at http://localhost:" + (env.PORT || 3000)),
      );
      setInterval(() => serial(reminders).catch(console.error), 60000).unref();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
module.exports = app;
