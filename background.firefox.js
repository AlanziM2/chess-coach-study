// Firefox: the toolbar button opens and closes the Chess Coach sidebar.
// toggle() must run directly inside the click handler (it needs the user gesture).
browser.action.onClicked.addListener(() => {
  browser.sidebarAction.toggle();
});
