// Caretime Set 5. Run with node tests.js or use the Set 5 page.
function runTests() {
  const api = typeof module === "undefined" ? { checkAvailability, bookAppointment } : require("./booking");
  const now = new Date("2030-01-01T08:00:00");
  const date = "2030-01-02";
  const asha = { patient: "Asha", doctor: 0, date, time: "10:00" };
  const ravi = { ...asha, patient: "Ravi" };
  const check = (db, time = "10:00") =>
    api.checkAvailability(db, 0, date, time, now);
  const book = (db, request) =>
    api.bookAppointment(db, request, api.checkAvailability, now);

  const rows = [];
  function test(id, fn, input, expected, action) {
    const db = []; // Each test gets a new calendar.
    let actual, pass = false;
    try {
      actual = String(action(db));
      pass = actual === expected;
    } catch (error) {
      actual = "Error: " + error.message;
    }
    rows.push([id, fn, input, expected, actual, pass ? "Pass" : "Fail"]);
  }

  // Unit tests. A stub returns true in TC04 and TC05.
  const available = () => true;
  const slot = "Meera, 02 Jan 2030, 10:00";
  test("TC01", "checkAvailability", slot + ", free", "true",
    db => check(db));
  test("TC02", "checkAvailability", slot + ", taken", "false",
    () => check([asha]));
  test("TC03", "checkAvailability", "Invalid time 25:00", "false",
    db => check(db, "25:00"));
  test("TC04", "bookAppointment", "Asha, free stub", "Booked / 1 record",
    db => api.bookAppointment(db, asha, available, now) + " / " +
      db.length + " record");
  test("TC05", "bookAppointment", "One space, free stub", "Invalid patient name",
    db => api.bookAppointment(db, { ...asha, patient: " " }, available, now));

  // Integration tests. Both functions use the same calendar in each case.
  test("TC06", "Check then book", "Asha, free slot", "true then Booked",
    db => check(db) + " then " + book(db, asha));
  test("TC07", "Book twice", "Asha then Ravi, same slot",
    "Booked then Slot unavailable / 1 record",
    db => book(db, asha) + " then " + book(db, ravi) +
      " / " + db.length + " record");
  test("TC08", "Book then check", "Asha, same slot", "Booked then false",
    db => book(db, asha) + " then " + check(db));
  return rows;
}

const headers = ["Test ID", "Function", "Input", "Expected Output",
  "Actual Output", "Status"];
function csv(rows) {
  return [headers, ...rows].map(row =>
    row.map(value => '"' + value.replaceAll('"', '""') + '"').join(",")
  ).join("\r\n");
}

if (typeof module !== "undefined") {
  module.exports = { runTests, csv };
  if (require.main === module) {
    const rows = runTests();
    console.log("Caretime Set 5 | Node " + process.version);
    for (const [id, fn, , , actual, result] of rows)
      console.log(id, result.toUpperCase(), fn.padEnd(18), actual);
    const passed = rows.filter(row => row[5] === "Pass").length;
    console.log(passed + "/" + rows.length + " passed");
    if (passed !== 8 || rows.length !== 8) process.exitCode = 1;
  }
}
