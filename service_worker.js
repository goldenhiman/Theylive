// service_worker.js
// Handles background messaging if needed (not strictly required for this MVP)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // For future use: relay messages between popup and content script if needed
});
