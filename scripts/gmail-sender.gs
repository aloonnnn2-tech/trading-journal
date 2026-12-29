/**
 * Trading Lenz email sender -- paste this into the Google Apps Script project
 * owned by tradinglenz@gmail.com (script.google.com). The site posts to it and
 * it sends from the account's own Gmail, named "Trading Lenz".
 *
 * The secret lives in Project Settings -> Script properties as SECRET, not in
 * this code, so the code can be shared safely.
 *
 * UPDATING IT:
 *   1. Replace all the code with this file and save.
 *   2. Services (+ on the left) -> Gmail API -> Add. This is what lets the
 *      mail app show its own Unsubscribe button.
 *   3. Choose testSend in the toolbar, Run, and approve if Google asks.
 *   4. Deploy -> Manage deployments -> pencil -> Version: New version -> Deploy.
 *      (Not "New deployment": that would change the URL.)
 *
 * It uses only the Gmail and email-address permissions the first version had,
 * so updating it needs no new approval. Keep it that way: counting what is left
 * of the daily limit would need another one, and the site has its own cap.
 *
 * Requests, all with { secret }:
 *   { to, subject, text, html?, headers? }   send one email
 *   { action: "status" }                     which account it sends from
 *   { action: "check", to }                  did this address already get the
 *                                            manual win-back email, or bounce?
 */
var SENDER = "tradinglenz@gmail.com";
var SENDER_NAME = "Trading Lenz";
var WINBACK_SUBJECT = "quick question from the guy who built Trading Lenz";
var ADDRESS = /^[^\s@"<>(){},;:\\]+@[^\s@"<>(){},;:\\]+\.[^\s@"<>(){},;:\\]+$/;

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    var body = JSON.parse(e.postData.contents);
    if (!secret || body.secret !== secret) return reply({ ok: false, error: "unauthorized" });
    if (body.action === "status") return reply(status());
    if (!ADDRESS.test(body.to || "")) return reply({ ok: false, error: "bad address" });
    if (body.action === "check") return reply(checkAddress(body.to));
    if (body.action) return reply({ ok: false, error: "unknown action" });
    if (!body.subject || !body.text) return reply({ ok: false, error: "missing fields" });
    return reply(sendMail(body));
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function account() {
  return Session.getEffectiveUser().getEmail().toLowerCase();
}

/** The Gmail API service was added (step 2 above). */
function hasGmailApi() {
  return typeof Gmail !== "undefined";
}

function status() {
  return { ok: true, from: account(), oneClick: hasGmailApi() };
}

function checkAddress(to) {
  var found = function (query) {
    return GmailApp.search(query, 0, 1).length > 0;
  };
  return {
    ok: true,
    winback: found('in:sent to:"' + to + '" subject:"' + WINBACK_SUBJECT + '"'),
    bounced: found('from:mailer-daemon subject:Failure "' + to + '"'),
  };
}

function sendMail(m) {
  if (account() !== SENDER) return { ok: false, error: "this script is not owned by " + SENDER };

  if (!hasGmailApi() || !m.html) {
    // Can't set headers this way: the link in the email still works.
    var options = { name: SENDER_NAME };
    if (m.html) options.htmlBody = m.html;
    GmailApp.sendEmail(m.to, m.subject, m.text, options);
    return { ok: true };
  }
  var raw = Utilities.base64EncodeWebSafe(buildMessage(m));
  try {
    Gmail.Users.Messages.send({ raw: raw }, "me");
  } catch (err) {
    // Gmail may have taken it before failing: say so, so it isn't sent again.
    return { ok: false, unsure: true, error: String(err) };
  }
  return { ok: true };
}

/** The whole email, in plain ASCII: anything else is base64 inside it. */
function buildMessage(m) {
  var boundary = "tl_" + Utilities.getUuid().replace(/-/g, "");
  var lines = [
    'From: "' + SENDER_NAME + '" <' + SENDER + ">",
    "To: " + m.to,
    "Subject: " + encodeSubject(m.subject),
    "MIME-Version: 1.0",
  ];
  ["List-Unsubscribe", "List-Unsubscribe-Post"].forEach(function (name) {
    var value = m.headers && m.headers[name];
    // One line only, so a value can never add a header of its own.
    if (value) lines.push(name + ": " + String(value).replace(/[\r\n]+/g, " "));
  });
  lines.push('Content-Type: multipart/alternative; boundary="' + boundary + '"', "");
  [["text/plain", m.text], ["text/html", m.html]].forEach(function (part) {
    lines.push(
      "--" + boundary,
      "Content-Type: " + part[0] + "; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      base64(part[1]).replace(/(.{76})/g, "$1\r\n"),
    );
  });
  lines.push("--" + boundary + "--", "");
  return lines.join("\r\n");
}

function base64(s) {
  return Utilities.base64Encode(String(s), Utilities.Charset.UTF_8);
}

/** Encoded in short pieces, each a whole number of characters (RFC 2047). */
function encodeSubject(s) {
  var chars = Array.from(String(s).replace(/[\r\n]+/g, " "));
  var words = [];
  for (var i = 0; i < chars.length; i += 10) {
    words.push("=?UTF-8?B?" + base64(chars.slice(i, i + 10).join("")) + "?=");
  }
  return words.join("\r\n ");
}

/** Run this once from the editor to approve access and send yourself a test. */
function testSend() {
  var result = sendMail({
    to: SENDER,
    subject: "Trading Lenz sender works",
    text: "If you can read this, the email sender is set up.",
    html: "<p>If you can read this, the email sender is set up.</p>",
  });
  Logger.log(JSON.stringify({ result: result, status: status(), check: checkAddress(SENDER) }));
}
