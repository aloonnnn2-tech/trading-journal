// What the Quick trade form tells the guided tour, so the tour never has to
// guess from timing.
//
// It used to: when the form disappeared and no page change followed within
// 1.5s, the tour assumed the form had been cancelled and went back a step.
// Creating a trade closes the form and THEN loads the trade's page, so a slow
// first load of that page sent the user back to "Log your first trade" with
// the trade already made (reproduced 2026-09-29 with a 3s page delay).

export const TRADE_CREATED_EVENT = "trading-lens:tour-trade-created";
export const QUICK_TRADE_CLOSED_EVENT = "trading-lens:tour-quick-trade-closed";

/** A trade was created; its page (`path`) is on its way, however long it takes. */
export function signalTradeCreated(path: string) {
  window.dispatchEvent(new CustomEvent(TRADE_CREATED_EVENT, { detail: { path } }));
}

/** The form was closed without creating anything. */
export function signalQuickTradeClosed() {
  window.dispatchEvent(new CustomEvent(QUICK_TRADE_CLOSED_EVENT));
}

// And one the tour sends: it is pointing somewhere new, so the phone tab
// bar's + and More sheets close. Left open, the + sheet sat over the More
// button the very next step asked the user to tap (2026-10-15).
export const TOUR_CLOSE_SHEETS_EVENT = "trading-lens:tour-close-sheets";

export function signalCloseSheets() {
  window.dispatchEvent(new CustomEvent(TOUR_CLOSE_SHEETS_EVENT));
}

// Quick trade was opened. The tour, after the form was closed, waits for its
// fields to disappear before counting "Quick trade is open" again -- so a
// form reopened during its closing fade (it never disappears, it fades back
// in) left the tour waiting forever. Being told is better than inferring.
export const QUICK_TRADE_OPENED_EVENT = "trading-lens:tour-quick-trade-opened";

export function signalQuickTradeOpened() {
  window.dispatchEvent(new CustomEvent(QUICK_TRADE_OPENED_EVENT));
}

// First-run onboarding's "Type it in instead": open Quick trade wherever it is
// on the page. Returns whether a Quick trade button answered; when none is on
// this page the caller sends the user to the dashboard's, with #quick-trade so
// it opens there on arrival.
export const OPEN_QUICK_TRADE_EVENT = "trading-lens:open-quick-trade";
export const QUICK_TRADE_HASH = "#quick-trade";

export function requestQuickTrade(): boolean {
  const detail = { handled: false };
  window.dispatchEvent(new CustomEvent(OPEN_QUICK_TRADE_EVENT, { detail }));
  return detail.handled;
}

// The sample report (/sample-report). Its "Clear sample" button hands over to
// first run while that is under way; otherwise nobody answers, and the button
// opens the screenshot import on Trades through the hash.
export const SAMPLE_REPORT_PATH = "/sample-report";
export const LEAVE_SAMPLE_EVENT = "trading-lens:leave-sample";
export const IMPORT_SCREENSHOTS_HASH = "#import-screenshots";

export function requestLeaveSample(): boolean {
  const detail = { handled: false };
  window.dispatchEvent(new CustomEvent(LEAVE_SAMPLE_EVENT, { detail }));
  return detail.handled;
}

// Trades came in from a file or pasted rows (/trades/import). First run, if
// the user went there from its import screen, ends on it.
export const IMPORT_PATH = "/trades/import";
export const TRADES_IMPORTED_EVENT = "trading-lens:trades-imported";

export function signalTradesImported() {
  window.dispatchEvent(new CustomEvent(TRADES_IMPORTED_EVENT));
}
